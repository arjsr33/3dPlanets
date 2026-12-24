import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Ephemeris } from '../src/ephemeris.ts'
import { splitEphemeris } from '../tools/ephemeris-pages.ts'
import { createPositionCache, span } from '../src/position-cache.ts'
import { FrameBudget, pixelRatio, easeZoom, wheelStep } from '../src/performance.ts'

const bytes = fs.readFileSync(new URL('../textures/de440.bin', import.meta.url))
const table = Ephemeris.decode(bytes.buffer)
const pages = splitEphemeris(bytes)
const toArrayBuffer = (b: Uint8Array) => Uint8Array.from(b).buffer

test('every date partition reproduces DE440 positions across both boundaries', () => {
  let start = table.start
  for (const file of pages) {
    assert.ok(file.length < 85000)
    const page = Ephemeris.decode(toArrayBuffer(file))
    assert.equal(page.start, start)
    for (const jd of [start, start + (page.end - start) * .51, page.end - .000001]) {
      for (const name of ['Mercury', 'Venus', 'Earth', 'Moon', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']) {
        assert.deepEqual(page.position(name, jd), table.position(name, jd))
      }
    }
    start = page.end
  }
  assert.equal(start, table.end)
})

test('concurrent body clocks share pages and prefetch the next interval', async () => {
  const requests: number[] = []
  const cache = createPositionCache(async id => {
    requests.push(id)
    return toArrayBuffer(pages[id])
  }, () => {})
  const jd = table.start + span * 4
  for (let i = 0; i < 20; i++) assert.equal(cache.position('Mars', jd), null)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(cache.position('Mars', jd), table.position('Mars', jd))
  cache.position('Pluto', jd + span - 1)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(cache.position('Earth', jd + span), table.position('Earth', jd + span))
  assert.equal(cache.position('Earth', table.end), null)
  assert.deepEqual(requests, [4, 5])
})

test('graphics mode bounds the drawing buffer, with gradual recovery after sustained fast frames', () => {
  const budget = new FrameBudget()
  assert.equal(budget.sample(1200), false)
  for (let i = 0; i < 120; i++) budget.sample(50)
  assert.equal(budget.level, 3)
  for (let i = 0; i < 100; i++) budget.sample(16)
  assert.equal(budget.level, 3)
  for (let i = 0; i < 1000; i++) budget.sample(16)
  assert.equal(budget.level, 0)
  assert.equal(pixelRatio(390, 844, 3, 'economy'), 1)
  assert.equal(pixelRatio(390, 844, 3, 'auto'), 1.5)
  assert.equal(pixelRatio(390, 844, 3, 'high'), 2)
  assert.ok(pixelRatio(3840, 2160, 2, 'auto') < .5)
})

test('zoom is continuous across input devices and similar at different refresh rates', () => {
  assert.equal(wheelStep({ deltaY: 100, deltaMode: 0 }), -1)
  assert.equal(wheelStep({ deltaY: -3, deltaMode: 1 }), 1)
  assert.equal(wheelStep({ deltaY: -5, deltaMode: 0 }), .05)
  const at = (fps: number) => {
    let zoom = 1
    for (let i = 0; i < fps / 5; i++) zoom = easeZoom(zoom, 8, 1 / fps)
    return zoom
  }
  assert.ok(Math.abs(at(30) - at(120)) < 1e-10)
  assert.ok(at(60) < 8 && at(60) > 7)
})
