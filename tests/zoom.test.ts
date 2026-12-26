import test from 'node:test'
import assert from 'node:assert/strict'
import { WheelZoom } from '../src/performance.ts'
import { SolarLabels } from '../src/solar-labels.ts'

const wheel = { deltaMode: 0, deltaY: -5, clientX: 16, clientY: 42, ctrlKey: false }

test('many fractional inputs produce one pick with the full distance at the latest pointer', () => {
  const zoom = new WheelZoom()
  for (let i = 0; i < 20; i++) zoom.push({ ...wheel, clientX: i }, 'solar')
  const step = zoom.sample('solar')!
  assert.deepEqual(step.point, { clientX: 19, clientY: 42 })
  assert.ok(Math.abs(step.factor - 1.13) < 1e-12)
  assert.equal(zoom.sample('solar'), undefined)
})

test('reversed input, blur and route changes discard stale wheel movement', () => {
  const zoom = new WheelZoom()
  zoom.push(wheel, 'solar')
  zoom.push({ ...wheel, deltaY: 5 }, 'solar')
  assert.equal(zoom.sample('solar'), undefined)
  zoom.push(wheel, 'solar')
  zoom.clear()
  assert.equal(zoom.sample('solar'), undefined)
  zoom.push(wheel, 'solar')
  assert.equal(zoom.sample('saturn'), undefined)
  zoom.push(wheel, 'solar')
  zoom.push({ ...wheel, deltaY: 3, deltaMode: 1 }, 'saturn')
  assert.equal(zoom.sample('saturn')!.factor, 1 / 1.13)
})

function button () {
  const changes: string[] = []
  const label = {
    hidden: true, textContent: 'Moon',
    style: {
      set transform (value: string) { changes.push(value) },
      setProperty (key: string, value: string) { changes.push(key + ' ' + value) }
    },
    classList: { toggle (name: string, enabled: boolean) { changes.push(name + ' ' + enabled) } }
  }
  return { label: label as unknown as HTMLButtonElement, changes }
}

test('stable labels cause no style writes and a moving label changes only its transform', () => {
  const layout = new SolarLabels()
  const { label, changes } = button()
  for (const x of [60, 60, 64]) {
    layout.begin()
    layout.add(label, x, 80, 10)
    layout.draw(160, 160)
  }
  assert.equal(label.hidden, false)
  assert.deepEqual(changes, [
    'translate3d(60px, 55px, 0) translate(-50%, -50%)', '--leader 0', 'below false',
    'translate3d(64px, 55px, 0) translate(-50%, -50%)'
  ])
})

test('labels avoid reserved space, prioritize named bodies and recover after clipping', () => {
  const layout = new SolarLabels()
  const moon = button()
  const planet = button()
  layout.begin()
  layout.reserve(50, 30, 30, 8)
  layout.add(moon.label, 50, 50, 10, true)
  layout.add(planet.label, 50, 50, 10)
  layout.draw(100, 100)
  assert.ok(planet.changes.includes('below true'))
  assert.ok(planet.changes[0].includes('50px, 75px'))
  assert.notEqual(moon.changes[0], planet.changes[0])
  for (const blocked of [true, false]) {
    layout.begin()
    if (blocked) layout.reserve(50, 50, 60, 60)
    layout.add(moon.label, 50, 50, 10)
    layout.draw(100, 100)
    assert.equal(moon.label.hidden, blocked)
  }
})
