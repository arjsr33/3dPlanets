import { spinPeriod } from './playback.ts'
import { Fragment, useState, type CSSProperties } from 'react'
import type { SolarBody } from './bodies.ts'
import { focus, toolbar } from './view.ts'
import { Position, render, type PositionReport } from './ui.tsx'

interface RowProps {
  planet: SolarBody
  index: number
  href: string
  satellites?: string
  preview: string
}

function Speed ({ planet, index }: Pick<RowProps, 'planet' | 'index'>) {
  const [speed, setSpeed] = useState(planet.speedMultiplier)
  return <div className="speed-controls">
    <input type="range" className="speed-slider" id={'speed-' + index}
      aria-label={planet.data.name + ' orbit speed'} min="0" max="5" step="0.1" defaultValue={speed}
      onInput={event => {
        planet.speedMultiplier = event.currentTarget.valueAsNumber
        setSpeed(planet.speedMultiplier)
      }} />
    <div className="speed-value" id={'display-' + index}>{speed.toFixed(1)}x</div>
  </div>
}

function ObjectRow ({ planet, index, href, satellites, preview }: RowProps) {
  const { data, moons } = planet
  const { name, type, parent } = data
  const selected = focus.useKey('name') === name
  const style: CSSProperties = { backgroundColor: '#' + data.color.toString(16).padStart(6, '0') }
  if (name === 'Titan') style.backgroundImage = 'linear-gradient(#98715b, #f1b45d 50%, #d98d4b 88%, #7daccb)'
  else if (type !== 'Star' && !data.procedural) {
    style.backgroundImage = 'url(' + preview + ')'
    if (data.look.levels) style.backgroundBlendMode = 'luminosity'
  }
  const title = satellites && name + ' · ' + moons.length + (moons.length === 1 ? ' known moon' : ' known moons')
  return <div className="planet-control">
    <a className="planet-info" data-planet={index} title={'Zoom in on ' + name}
      href={href} aria-current={selected ? 'page' : undefined}>
      <span className={type === 'Star' ? 'planet-color sun-icon' : 'planet-color'} style={style} />
      <span className="planet-name">{name}</span>
    </a>
    {satellites && <a className="moon-btn" href={satellites} title={title} aria-label={title}>Moons</a>}
    {type && <span className="object-kind">{parent || type}</span>}
    {(!type || parent) && <Speed index={index} planet={planet} />}
  </div>
}

export function objectRow (props: RowProps, revision: number) {
  return <ObjectRow key={props.href + ':' + revision} {...props} />
}

export function renderLabels (bodies: SolarBody[], inspect: (planet: SolarBody) => void, wheel: (planet: SolarBody, delta: number) => void) {
  render('planetLabels', bodies.map(planet => <button key={planet.data.name}
    ref={label => { if (label) planet.label = label }}
    className={!planet.data.type || planet.data.type === 'Star' ? undefined : planet.minor ? 'small-name' : 'world-name'}
    title={'Zoom in on ' + planet.data.name} onClick={() => inspect(planet)}
    onWheel={event => wheel(planet, event.deltaY)}>{planet.data.name}</button>))
}

interface Facts {
  planet: SolarBody
  moons: string
  placement: PositionReport
  solar?: string
  details: string
  sources: string[][]
}

function PlanetFacts ({ planet, solar, moons }: Facts) {
  const { data, orbit } = planet
  const { info } = data
  if (solar) return <>
    <div className="planet-facts">
      <div>Diameter · {info.diameter}<br />Photosphere · ≈ 5,500 °C</div>
      <div>Equatorial rotation · ≈ 25 days<br />Polar rotation · ≈ 36 days</div>
    </div>
    <p>{solar}</p>
    <p>The front shows October 3, 2024. To make a rotating globe, the sides blend in images from September 24 and October 12. Features change between observations. The globe approximates the depth of atmospheric structures.</p>
  </>
  if (data.elements) {
    const distance = (value: number) => data.parent
      ? Math.round(value).toLocaleString('en-US') + ' km'
      : value.toFixed(3) + ' AU'
    return <>
      <div className="planet-facts">
        <div>
          <strong>{data.type} · orbits {data.parent || 'Sun'}</strong><br />
          {data.look.dimensions ? 'Approx. dimensions · ' + data.look.dimensions + ' km'
            : data.diameter ? 'Mean diameter · ' + info.diameter : 'Diameter unavailable'}<br />
          {data.type === 'Dwarf planet' && <>{moons}<br /></>}
          Orbital period · {orbit.period.toLocaleString('en-US', { maximumFractionDigits: 5 })} days<br />
          Semimajor axis · {distance(orbit.a)}<br />
          {data.spinHours ? 'Rotation · ' + data.spinHours.toFixed(2) + ' hours'
            : spinPeriod(data) ? 'Rotation · assumed synchronous' : 'Rotation · no fixed period modeled'}
        </div>
        <div>
          Nearest · {distance(orbit.a * (1 - orbit.e))}<br />
          Farthest · {distance(orbit.a * (1 + orbit.e))}<br />
          Eccentricity · {orbit.e.toFixed(5)}<br />
          Inclination · {orbit.tilt.toFixed(2)}° ({data.plane || 'ecliptic'})
        </div>
      </div>
      <p>{info.facts}</p>
    </>
  }
  return <>
    <div className="planet-facts">
      <div>
        <strong>Diameter</strong> · {info.diameter}<br />
        <strong>Rotation period</strong> · {info.day}<br />
        <strong>Axial tilt</strong> · {data.obliquity}°<br />
        <strong>{moons}</strong>
      </div>
      <div>
        <strong>Orbital period</strong> · {info.year}<br />
        <strong>Semimajor axis</strong> · {orbit.a.toFixed(4)} AU<br />
        <strong>Eccentricity</strong> · {orbit.e.toFixed(5)}<br />
        <strong>Inclination</strong> · {Math.abs(orbit.tilt).toFixed(3)}°
      </div>
    </div>
    <p><strong>Mean distance</strong> · {info.distance}<br />{info.facts}</p>
    {data.name === 'Jupiter' && <p>Cloud bands move east and west relative to Jupiter’s rotation. The model blends measured jet speeds between latitudes. The Great Red Spot spins counterclockwise, with a faster rim and slower core. At 1× the rim turns once in about 4.5 Earth days. Choose 8 h/s under Clouds to see a turn in 13.5 seconds. The colors and motion are simulated using historical observations.</p>}
  </>
}

export function renderFacts (facts: Facts) {
  const { name, info } = facts.planet.data
  toolbar.update({ info: <><strong>{name}</strong><br />{info.facts}</> })
  render('modalTitle', name)
  render('modalBody', <>
    <PlanetFacts {...facts} />
    <Position record={facts.placement} />
    <small>{facts.details}
      {facts.sources.map(([label, href]) => <Fragment key={href + label}> · <a href={href} target="_blank" rel="noopener">{label}</a></Fragment>)}
    </small>
  </>)
}
