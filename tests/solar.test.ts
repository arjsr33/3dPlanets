import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Solar } from '../src/solar.ts'
import { SolarMotion } from '../src/solar-motion.ts'

test('all three solar bands have a central exposure and two different side observations', () => {
  const ids = new Set()
  for (const [name, band] of Object.entries(Solar.bands)) {
    const [earlier, later] = band.sides
    assert.match(earlier, /^20240924_/)
    assert.match(later, /^20241012_/)
    assert.match(band.main, /^20241003_.+_4096_/)
    assert.equal(band.main, Solar.snapshot(name))
    for (const id of [earlier, band.main, later]) {
      assert.equal(id.split('_').pop(), band.main.split('_').pop())
      ids.add(id)
    }
  }
  assert.equal(ids.size, 9)
})

test('the X9.0 sequence is chronological and starts the viewer near the 12:18 UTC peak', () => {
  const frames = Solar.times.map((time, index) => Solar.snapshot('flare', index))
  assert.equal(frames.length, 9)
  assert.equal(new Set(frames).size, frames.length)
  assert.deepEqual(frames, [...frames].sort())
  assert.ok(frames.every(id => /^20241003_\d{6}_\d+_0304$/.test(id)))
  assert.equal(Solar.times[Solar.peak], '121842')
  assert.equal(Solar.sourceURL(frames[Solar.peak]),
    'https://sdo.gsfc.nasa.gov/assets/img/browse/2024/10/03/20241003_121842_4096_0304.jpg')
})

test('each archived solar observation has a complete WebP file', () => {
  const ids = new Set(Object.values(Solar.bands).flatMap(band => [band.main, ...band.sides]))
  Solar.times.forEach((_, frame) => ids.add(Solar.snapshot('flare', frame)))
  for (const id of ids) {
    const file = fs.readFileSync(path.join(import.meta.dirname, '..', 'textures', 'solar', id + '.webp'))
    assert.equal(file.toString('ascii', 8, 12), 'WEBP', id)
    assert.equal(file.readUInt32LE(4) + 8, file.length, id)
  }
})

const Motion = SolarMotion

test('the equator turns in 25 days while both poles take 36', () => {
  const angle = 2 * Math.PI
  assert.equal(Motion.lag(angle, 0), 0)
  assert.equal(Motion.lag(angle, .6), Motion.lag(angle, -.6))
  assert.ok(Motion.lag(angle, .6) < Motion.lag(angle, 1))
  assert.ok(Math.abs(angle / (angle - Motion.lag(angle, 1)) * 25 - 36) < 1e-10)
})

test('simulated flares rise quickly and cool more slowly without a permanent glow', () => {
  assert.deepEqual(Motion.envelope(-1), { flash: 0, afterglow: 0 })
  assert.deepEqual(Motion.envelope(0), Motion.envelope(-1))
  const early = Motion.envelope(.4)
  const cooling = Motion.envelope(1.2)
  assert.ok(early.flash > cooling.flash)
  assert.ok(early.afterglow < cooling.afterglow)
  assert.ok(Motion.envelope(5).afterglow > Motion.envelope(5).flash)
  assert.ok(Motion.envelope(20).afterglow < .001)
})

test('convection field contains both bright upflows and cooler boundaries', () => {
  const { pixels, size } = Motion.cellField()
  assert.equal(pixels.length, size * size * 4)
  assert.equal(size & (size - 1), 0)
  let dark = 0
  let bright = 0
  for (let i = 2; i < pixels.length; i += 4) {
    if (pixels[i] < 50) dark++
    if (pixels[i] > 200) bright++
  }
  assert.ok(dark > size * size * .02)
  assert.ok(bright > size * size * .25)
})
