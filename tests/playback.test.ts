import test from 'node:test'
import assert from 'node:assert/strict'
import { Catalog } from '../src/catalog.ts'
import { Orbits } from '../src/orbits.ts'
import { planetData } from '../src/planets.ts'
import { Solar } from '../src/solar.ts'
import { elapsedDays, elapsedLabel, rateLabel, spinAngle, spinPeriod, timeDescription, timeRates } from '../src/playback.ts'
import { toolbar, weather } from '../src/view.ts'

const close = (value: number, expected: number) => assert.ok(Math.abs(value - expected) < 1e-10)
const moon = (name: string) => Catalog.find(body => body.name === name)!

test('the default solar, moon and weather clocks run at one second per second', () => {
  const { global, moonSpeed, moonSpin } = toolbar.read()
  assert.deepEqual([global, moonSpeed, moonSpin, weather.read().rate], [1, 1, 1, 1])
  for (const fps of [15, 30, 60, 120]) {
    let days = 0
    for (let i = 0; i < 60 * fps; i++) days += elapsedDays(1 / fps, global)
    close(days * 86400, 60)
  }
  assert.equal(elapsedDays(60, 0), 0)
  assert.equal(elapsedLabel(elapsedDays(3661)), '01:01:01')
  assert.equal(elapsedLabel(elapsedDays(86400)), '1 d')
})

test('fast playback is opt-in and the time control states its physical units', () => {
  assert.equal(timeDescription(timeRates[1]), 'Real time')
  assert.equal(rateLabel(timeRates[1]), '1×')
  for (const rate of [60, 3600, 28800, 86400]) assert.ok(timeRates.includes(rate))
  assert.equal(rateLabel(28800), '8 h/s')
  assert.equal(timeDescription(86400), '1 day per second')
  assert.equal(elapsedDays(1, 86400), 1)
})

test('entering a moon system keeps the orbital clock in days for every satellite', () => {
  for (const data of Catalog.filter(body => body.parent)) {
    const orbit = Orbits.fromElements(data.elements!, Date.UTC(2026, 11, 27))
    const start = orbit.position(0, 1)
    const oneSecond = orbit.position(elapsedDays(1), 1)
    const afterOrbit = orbit.position(elapsedDays(data.elements!.period * 86400), 1)
    assert.ok(Math.hypot(...oneSecond.map((x, i) => x - start[i])) < .002, data.name)
    afterOrbit.forEach((x, i) => close(x, start[i]))
  }
})

test('close-ups use the modeled spin period and never invent a short rotation', () => {
  close(spinPeriod(Solar.data)!, 25)
  for (const planet of planetData) {
    const quarter = elapsedDays(planet.spinHours! * 3600 / 4)
    close(spinAngle(quarter, spinPeriod(planet)), Math.PI / 2)
  }
  close(spinPeriod(moon('Titan'))!, moon('Titan').elements!.period)
  close(spinPeriod(moon('Hydra'))!, .4295)
  close(spinPeriod(moon('Nereid'))! * 24, 11.594)
  close(spinPeriod(moon('Phoebe'))! * 60 * 24, 556)
  assert.equal(spinAngle(10, spinPeriod(moon('Hyperion'))), 0)
  assert.equal(spinPeriod(Catalog.find(body => body.simplified)!), undefined)
})
