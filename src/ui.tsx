import { Fragment, type ReactNode } from 'react'
import { model } from './view.ts'
import { SpaceRoutes, type Route } from './routes.ts'
import type { Quality } from './performance.ts'

const regions = new Map<string, ReturnType<typeof model<{ content: ReactNode }>>>()

function region (id: string) {
  let slot = regions.get(id)
  if (!slot) {
    slot = model<{ content: ReactNode }>({ content: null })
    regions.set(id, slot)
  }
  return slot
}

export function Slot ({ name }: { name: string }) {
  return region(name).use().content
}

export function render (target: string | HTMLElement, content: ReactNode) {
  region(typeof target === 'string' ? target : target.id).update({ content })
}

export function renderTrail (slot: HTMLElement, route: Route) {
  render(slot, SpaceRoutes.trail(route).slice(1).map(item =>
    <a key={item.href} href={item.href} aria-current={route === item ? 'page' : undefined}>{item.name}</a>))
}

export function renderDirectory (slot: HTMLElement, destinations: Route[]) {
  render(slot, destinations.map(item => <div key={item.href}>
    <a className="destination" href={item.href}>{item.name}</a>
    {item.children.length > 0 && <div className="destinations">
      {item.children.map(child => <a key={child.href} href={child.href}>{child.name}</a>)}
    </div>}
  </div>))
}

export interface PositionReport {
  method: string
  rows: [string, string][]
  notes: string[]
  sources: [string, string][]
}

export function renderPosition (slot: HTMLElement, record: PositionReport) {
  render(slot, <Position record={record} />)
}

export function Position ({ record }: { record: PositionReport }) {
  return (<details className="placement" key={location.hash}>
    <summary>Position &amp; sources<span>{record.method}</span></summary>
    <dl>{record.rows.map(([name, value]) => <Fragment key={name}><dt>{name}</dt><dd>{value}</dd></Fragment>)}</dl>
    {record.notes.map(text => <p key={text}>{text}</p>)}
    {record.sources.map(([title, href]) =>
      <a key={href} href={href} target="_blank" rel="noopener">{title} ↗</a>)}
  </details>)
}

export function renderQuality (slot: HTMLElement, initial: Quality, choose: (quality: Quality) => void) {
  render(slot, <div className="scale-control">
    <label htmlFor="renderQuality">Graphics</label>
    <select id="renderQuality" defaultValue={initial} onChange={event => choose(event.target.value as Quality)}>
      <option value="auto">Automatic</option>
      <option value="economy">Battery saver</option>
      <option value="high">High detail</option>
    </select>
  </div>)
}
