import test from 'node:test'
import assert from 'node:assert/strict'
import { Orbits } from '../src/orbits.ts'
import fs from 'node:fs'
import { Ephemeris } from '../src/ephemeris.ts'

// JPL Horizons geometric vectors, planet-system barycenters 1–8, center 500@10,
// ecliptic J2000, JD 2461394.5 TDB. Units are AU. No network call during tests.
const reference = {
  Mercury: [-0.193210866, -0.421610245, -0.016735248],
  Venus: [-0.380233711, 0.608920027, 0.030307685],
  Earth: [0.039099815, 0.983113112, -0.000061740],
  Mars: [-0.894570582, 1.372119131, 0.050689004],
  Jupiter: [-3.929599780, 3.603427670, 0.072951089],
  Saturn: [9.140335223, 2.201784151, -0.402187493],
  Uranus: [8.647332717, 17.395969669, -0.047514189],
  Neptune: [29.822823247, 1.632227238, -0.720875819]
}

for (const [name, [x, y, z]] of Object.entries(reference)) {
  const orbit = Orbits.atDate(name as keyof typeof reference, Date.UTC(2026, 11, 20))
  test(name + ' matches Horizons within 0.2% of its semimajor axis', () => {
    const [a, b, c] = orbit.position(0)
    assert.ok(Math.hypot(a - x, b - z, c + y) < orbit.a * 0.002)
  })

  test(name + ' has the Sun at a focus and returns after one period', () => {
    const near = Math.hypot(...orbit.point(0))
    const far = Math.hypot(...orbit.point(Math.PI))
    assert.ok(Math.abs(near - orbit.a * (1 - orbit.e)) < 1e-10)
    assert.ok(Math.abs(far - orbit.a * (1 + orbit.e)) < 1e-10)
    const start = orbit.position(0)
    const end = orbit.position(orbit.period)
    start.forEach((v, i) => assert.ok(Math.abs(v - end[i]) < 1e-10))
  })
}

// Independent epoch from JPL Horizons vectors for 1–8, 500@10, AU,
// JD 2451545.0 TDB, reference plane ECLIPTIC, geometric (no corrections).
const table = Ephemeris.decode(fs.readFileSync(new URL('../textures/de440.bin', import.meta.url)).buffer)

test('DE440 planet positions agree with Horizons at J2000 and in 2026', () => {
  const j2000 = [
    [-0.130093605, -0.447287618, -0.024598307],
    [-0.718302296, -0.032654308, 0.041014182],
    [-0.177158784, 0.967219352, -0.000001139],
    [1.390715922, -0.013416318, -0.034467663],
    [4.001177161, 2.938576107, -0.101785277],
    [6.406408860, 6.569989617, -0.369076426],
    [14.431856614, -13.734321469, -0.238141688],
    [16.812046968, -24.991762889, 0.127222880]
  ]
  // Horizons targets 399 and 9, in km. Earth is now the geocenter, not target 3.
  const earth = [[-26499033.6774305, 144697296.7925493, -611.149426], [5845404.85521, 147069258.9567424, -9615.365986]]
  const pluto = [[-1477331666.009, -4182576442.612, 875214251.752], [3018618223.237, -4380915327.289, -404279775.740]]
  const au = 149597870.7
  for (const [k, jd] of [2451545, 2461394.5].entries()) {
    const rows = k ? Object.values(reference) : j2000
    const names = [...Object.keys(reference), 'Pluto']
    names.forEach((name, i) => {
      const [a, b, c] = name === 'Earth' ? earth[k] : name === 'Pluto' ? pluto[k] : rows[i].map(v => v * au)
      const [x, z, minusY] = table.position(name, jd)!.map(v => v * au)
      const delta = Math.hypot(x - a, z - c, minusY + b)
      assert.ok(delta < Math.hypot(a, b, c) * 2e-7, name + ' ' + delta + ' km')
    })
    const [x, z, minusY] = table.position('Moon', jd)!
    const [a, b, c] = k ? [316381.88111, 194990.49876, 31204.36342] : [-291608.38419, -274979.74167, 36271.19663]
    assert.ok(Math.hypot(x - a, z - c, minusY + b) < .1)
  }
})

test('ephemeris honors clock offsets, full date-picker range and fallback boundaries', () => {
  assert.equal(table.start, 2378496.5)
  assert.equal(table.end, 2470172.5)
  assert.ok(Math.abs((Ephemeris.dynamicalDate(2451545) - 2451545) * 86400 - 64.184) < .001)
  const body = { data: { name: 'Jupiter' }, days: 1.25 }
  assert.deepEqual(Ephemeris.sample(table, body, Date.UTC(2000, 0, 1, 12)), table.position('Jupiter', Ephemeris.dynamicalDate(2451546.25)))
  assert.ok(table.position('Neptune', table.start)!.every(Number.isFinite))
  assert.ok(table.position('Moon', table.end - .001)!.every(Number.isFinite))
  assert.equal(table.position('Earth', table.end), null)
  assert.equal(table.position('Titan', 2451545), null)
  assert.equal(Ephemeris.sample(null, body, Date.now()), null)
  assert.throws(() => Ephemeris.decode(new ArrayBuffer(28)))
})
