import test from 'node:test'
import assert from 'node:assert/strict'
import { JupiterWeather } from '../src/jupiter.ts'
import { Appearance } from '../src/appearance.ts'

const Weather = JupiterWeather

const jupiter = { name: 'Jupiter', equatorial: 71492, polar: 66854, obliquity: 3.13 }
const tau = 2 * Math.PI
const rows = Weather.windRows(jupiter)

function speedAt (latitude: number) {
  const lat = Math.atan(Math.tan(latitude * tau / 360) * jupiter.polar / jupiter.equatorial)
  const i = 4 * Math.floor((lat / Math.PI + 0.5) * rows.length / 4)
  const weight = rows[i + 2] / 255
  const turns = rows[i] * (1 - weight) + rows[i + 1] * weight - 64
  return turns * tau * jupiter.equatorial * 1000 * Math.cos(lat) / (Weather.cycle * 86400)
}

test('the GPU wind profile preserves measured jet peaks, directions and polar falloff', () => {
  for (const [lat, expected] of [
    [-89, 0], [-61.2, 28.6], [-26.4, 56.8], [-19, -51.3], [-7.2, 153.6],
    [0, 76.7], [6.5, 105], [16.6, -15.2], [23.5, 135.4], [39, -16], [89, 0]
  ]) {
    assert.ok(Math.abs(speedAt(lat) - expected) < 1, 'latitude ' + lat)
  }
})

test('a layer only changes speed where it is invisible, including across linear-filtered rows', () => {
  for (let i = 4; i < rows.length; i += 4) {
    for (let channel = 0; channel < 2; channel++) {
      if (rows[i + channel] === rows[i - 4 + channel]) continue
      assert.equal(rows[i + 2], channel ? 0 : 255)
      assert.equal(rows[i - 2], rows[i + 2])
    }
  }
})

test('Jupiter weather starts in real time and completes one storm turn in 4.5 days', () => {
  const state = { windTime: { value: 0 }, stormAngle: { value: 0 } }
  Weather.advance(state, 1)
  assert.ok(Math.abs(state.windTime.value * Weather.cycle * 86400 - 1) < 1e-10)
  Weather.advance(state, 4.5 * 86400 - 1)
  assert.ok(Math.abs(state.windTime.value * Weather.cycle - 4.5) < 1e-10)
  assert.ok(Math.abs(state.stormAngle.value - tau) < 1e-10)
})

test('close zoom centers the spot on an oblate Jupiter for both the shortcut and manual zoom', () => {
  const [u, v] = Weather.center
  const lat = (v - 0.5) * Math.PI
  const x = -Math.cos(tau * u) * Math.cos(lat)
  const y = Math.sin(lat) * jupiter.polar / jupiter.equatorial
  const z = Math.sin(tau * u) * Math.cos(lat)
  for (const zoom of [4, 5, 12]) {
    const [pitch, yaw] = Weather.orientation(jupiter, zoom)
    const depth = z * Math.cos(yaw) - x * Math.sin(yaw)
    assert.ok(Math.abs(x * Math.cos(yaw) + z * Math.sin(yaw)) < 1e-10)
    assert.ok(Math.abs(y * Math.cos(pitch) - depth * Math.sin(pitch)) < 1e-10)
    assert.ok(depth > 0)
  }
})

test('Jupiter identifies the simulation and links to the source map and observations', () => {
  const data = Appearance.apply({ ...jupiter, displayRadius: 1, info: { diameter: '', facts: '' } })
  assert.match(data.surface, /Simulated/)
  const links = Appearance.sources(data).map(([, href]) => href)
  for (const source of ['solarsystemscope', 'near-infrared', 'hubble', 'Jetstreams', 'GRS-paper']) {
    assert.ok(links.some(link => link.includes(source)))
  }
})
