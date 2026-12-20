const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Solar = require('../solar')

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
    const file = fs.readFileSync(path.join(__dirname, '..', 'textures', 'solar', id + '.webp'))
    assert.equal(file.toString('ascii', 8, 12), 'WEBP', id)
    assert.equal(file.readUInt32LE(4) + 8, file.length, id)
  }
})
