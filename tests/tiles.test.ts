import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SurveyCatalog } from '../src/catalogues/survey-catalog.ts'
import { partition, pack, skyPreview } from '../tools/survey-build.ts'
import { indexSurvey, type Slice } from '../src/spatial.ts'
import { decodeBase, intersects, tileQueue, tileReader, unpack, type Tile } from '../src/survey-tiles.ts'

const slice: Slice = { x: 0, y: 12750, z: 1000, nx: -.836824818005613, ny: -.399339529406273,
  nz: -.374502555696819, radius: 36600, halfDepth: 2940 }

test('lossless survey encoding includes signed coordinate wraparound', () => {
  const xyz = Int16Array.of(-32768, 0, 32767, 32767, 0, -32768, -1, 2, 30000)
  assert.deepEqual(unpack(pack(xyz).buffer, 3), xyz)
  assert.throws(() => unpack(new ArrayBuffer(3), 1))
})

test('tiled Sloan survey matches every original coordinate, every spine and multiple cuts', () => {
  const bytes = readFileSync(new URL('../textures/survey.bin', import.meta.url))
  const data = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2)
  const lengths = Uint32Array.from(SurveyCatalog.filaments, row => row[3])
  const n = lengths.reduce((a, b) => a + b)
  const galaxies = SurveyCatalog.galaxies
  const result = partition(data, n, galaxies)
  const base = decodeBase({ buffer: result.base.buffer, lengths, galaxies })
  assert.deepEqual(base.positions.subarray(0, n * 3), data.subarray(0, n * 3))
  assert.equal(base.edges.length, (n - lengths.length) * 2)
  let k = 0, j = 0
  for (const length of lengths) {
    for (let i = 1; i < length; i++) {
      assert.equal(base.edges[j++], k + i - 1)
      assert.equal(base.edges[j++], k + i)
    }
    k += length
  }
  const points = new Int16Array(galaxies * 3)
  points.set(base.positions.subarray(n * 3))
  for (let i = 0; i < galaxies; i += 3) {
    for (let a = 0; a < 3; a++) assert.equal(points[i + a], data[(i + n) * 3 + a])
  }
  const blocks = result.tiles.map((tile, i) => {
    const xyz = unpack(result.blocks[i].buffer as ArrayBuffer, tile.count)
    points.set(xyz, 3 * tile.offset)
    return { tile, points: xyz }
  })
  // Exact, collision-free 48-bit coordinate key. Sorting preserves duplicates.
  const encode = (xyz: Int16Array, i: number) => xyz[i] * 4294967296 + xyz[i + 1] * 65536 + xyz[i + 2]
  const keys = (xyz: Int16Array) => Float64Array.from({ length: galaxies }, (_, i) => encode(xyz, 3 * i)).sort()
  assert.deepEqual(keys(points), keys(data.subarray(n * 3)))
  assert.ok(blocks.filter(b => intersects(b.tile, slice)).length <= 8)
  for (const view of [slice, { ...slice, nx: .6, ny: 0, nz: .8, halfDepth: 450 },
    { ...slice, x: 2000, radius: 1250, halfDepth: Infinity }, { ...slice, halfDepth: Infinity, radius: 100000 }]) {
    const visible = blocks.filter(b => intersects(b.tile, view))
    const rows = indexSurvey({ ...base, blocks: visible })(view).galaxies
    const expected: number[] = []
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i] - view.x, y = points[i + 1] - view.y, z = points[i + 2] - view.z
      if (x*x + y*y + z*z <= view.radius ** 2 && Math.abs(x*view.nx + y*view.ny + z*view.nz) <= view.halfDepth) expected.push(i / 3)
    }
    assert.deepEqual(rows.sort(), Uint32Array.from(expected))
  }
})

const tile: Tile = { min: [0, 0, 0], max: [0, 0, 0], offset: 0, count: 1, band: 0 }
test('tile queue bounds parallelism, drops queued work from old views and retries incomplete data', async () => {
  const jobs: ((buffer: ArrayBuffer) => void)[] = []
  const next = () => new Promise<void>(resolve => setImmediate(resolve))
  const received: number[] = []
  const queue = tileQueue(Array.from({ length: 7 }, (_, offset) => ({ ...tile, offset })),
    () => new Promise(resolve => jobs.push(resolve)), block => received.push(block.tile.offset), () => {})
  const view = { ...slice, halfDepth: Infinity }
  queue.select(view)
  assert.equal(jobs.length, 4)
  queue.select()
  jobs.forEach(job => job(new ArrayBuffer(6)))
  await next()
  assert.equal(jobs.length, 4)
  queue.select(view)
  jobs.slice(4).forEach((job, i) => job(new ArrayBuffer(i ? 6 : 3)))
  await next()
  assert.equal(queue.error, true)
  queue.retry()
  jobs[7](new ArrayBuffer(6))
  await next()
  assert.equal(queue.complete, true)
  assert.equal(new Set(received).size, 7)
  queue.select(view)
  assert.equal(jobs.length, 8)
})

test('a combined response is shared and a broken one falls back to static files', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(12).fill(42)))
  const read = tileReader([tile, tile], async () => new ArrayBuffer(0), '/bundle')
  for (const id of [0, 1]) assert.equal(new Uint8Array(await read(id, [0, 1]))[5], 42)
  assert.equal(fetch.mock.callCount(), 1)
  const retry = tileReader([tile], async () => new Uint8Array(6).fill(23).buffer, '/bundle')
  assert.equal(new Uint8Array(await retry(0, [0]))[0], 23)
})

test('sky preview averages blocks without changing full source data', () => {
  const sky = new Uint8Array(3072 * 1536).fill(128)
  sky.fill(0, 0, 8)
  const preview = skyPreview(sky)
  assert.equal(preview.length, 384 * 192)
  assert.equal(preview[0], 112)
  assert.equal(preview[1], 128)
  assert.equal(sky[0], 0)
})
