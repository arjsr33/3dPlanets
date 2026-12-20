const test = require('node:test')
const assert = require('node:assert/strict')
const Orbits = require('../orbits')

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
  const orbit = Orbits.atDate(name, Date.UTC(2026, 11, 20))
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
