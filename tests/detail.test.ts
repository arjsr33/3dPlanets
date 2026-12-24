import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Pinch, zoomProgress } from '../src/pinch.ts'
import { surfaceLevel } from '../src/detail.ts'
import { dustPositions } from '../src/galactic-dust.ts'
import { starIndex } from '../src/star-index.ts'
import { indexSurvey, SliceIndex, type Slice } from '../src/spatial.ts'
import { surveyDetail } from '../src/survey-detail.ts'

const slice: Slice = { x: 0, y: 1, z: 2, nx: .6, ny: 0, nz: .8, radius: 18000, halfDepth: 2500 }

test('survey index matches a linear scan including boundary cells and thin rotated slices', () => {
  const positions = Int16Array.from({ length: 27000 }, (_, i) => Math.round(32000 * Math.sin(i * i)))
  positions.set([-32768, -32768, -32768, 32767, 32767, 32767, 0, 1, 2])
  const grid = new SliceIndex(positions)
  for (const view of [slice, { ...slice, radius: 0, halfDepth: 0 },
    { ...slice, x: -32768, y: -32768, z: -32768 },
    { ...slice, x: 48000, radius: 72000, halfDepth: Infinity }]) {
    const expected: number[] = []
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] - view.x, y = positions[i + 1] - view.y, z = positions[i + 2] - view.z
      if (x*x + y*y + z*z <= view.radius ** 2 &&
        Math.abs(x*view.nx + y*view.ny + z*view.nz) <= view.halfDepth) expected.push(i / 3)
    }
    assert.deepEqual([...grid.select(view).sort()], expected)
  }
})

const data = {
  positions: Int16Array.of(0, 1, 2, 5, 6, 7, 20000, 0, 0, 0, 1, 2, 31, 5, 8, 0, 1, 2),
  edges: Uint32Array.of(0, 1, 2, 3),
  spinePoints: 4
}

test('filament edges remain pairs and galaxy indices are relative to their own buffer', () => {
  const result = indexSurvey(data)(slice)
  assert.deepEqual([...result.filaments], [0, 1])
  assert.deepEqual([...result.galaxies], [0, 1])
})

test('worker queue drops stale views and recovers from a failed worker', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const requests: unknown[] = []
  const worker = { postMessage (message: unknown) { requests.push(message) }, terminate () {} } as Worker
  const results: number[][] = []
  const select = surveyDetail(data, result => results.push([...result.galaxies]), () => worker)
  select(slice)
  t.mock.timers.tick(120)
  select({ ...slice, x: -5 })
  select({ ...slice, radius: 0 })
  t.mock.timers.tick(120)
  assert.equal(requests.length, 2)
  worker.onmessage!(new MessageEvent('message', { data: indexSurvey(data)(slice) }))
  assert.equal(requests.length, 3)
  assert.deepEqual(results, [])
  worker.onerror!(new Event('error') as ErrorEvent)
  assert.deepEqual(results, [[1]])
  select(slice)
  t.mock.timers.tick(120)
  assert.deepEqual(results, [[1], [0, 1]])
})

test('octree projection matches direct projection in catalogue order at multiple scales', () => {
  const stars = Array.from({ length: 1500 }, (_, i) => ({
    point: new Vector3(Math.sin(i) * 250, Math.cos(i * 3) * 120, i - 800)
  }))
  const visible = starIndex(stars)
  for (const aspect of [.46, 2.1]) {
    const camera = new PerspectiveCamera(48, aspect, 1, 1800)
    camera.position.set(13, 21, 401)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const actual: typeof stars = []
    visible(camera, item => actual.push(item))
    assert.deepEqual(actual, stars.filter(star =>
      star.point.clone().project(camera).toArray().every(k => Math.abs(k) <= 1)))
  }
})

test('dust refinements keep the initial sample and surface meshes avoid threshold flicker', () => {
  assert.deepEqual(dustPositions(10000, 0, 40), Float32Array.of(
    ...dustPositions(10000, 0, 15), ...dustPositions(10000, 15, 25)))
  assert.equal(surfaceLevel(4, 3), 0)
  assert.equal(surfaceLevel(91, 0), 2)
  assert.equal(surfaceLevel(80, 2), 2)
  assert.equal(surfaceLevel(80, 1), 1)
  assert.equal(surfaceLevel(360, 1), 3)
})

test('pinches use the latest pair once per frame and rebase after cancellation', () => {
  const pinch = new Pinch()
  const finger = (pointerId: number, clientX: number) => ({ pointerId, clientX, clientY: 190 })
  pinch.start(finger(1, 50), 'a')
  pinch.move(finger(1, 55))
  pinch.start(finger(2, 155), 'a')
  pinch.move(finger(2, 165))
  pinch.move(finger(1, 25))
  assert.deepEqual(pinch.sample('a'), { first: true, point: { clientX: 95, clientY: 190 }, factor: 1.4 })
  assert.equal(pinch.sample('a'), undefined)
  pinch.move(finger(2, 235))
  assert.equal(pinch.sample('b'), undefined)
  pinch.end(1)
  pinch.start(finger(3, 235), 'b')
  pinch.move(finger(3, 259))
  assert.equal(pinch.sample('b')?.factor, 2)
  pinch.clear()
  assert.equal(pinch.sample('b'), undefined)
  assert.equal(zoomProgress(0), 0)
  assert.ok(zoomProgress(.1) > .1)
  assert.equal(zoomProgress(1.5), 1)
})
