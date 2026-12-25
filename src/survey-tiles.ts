import type { Slice, SurveyData } from './spatial.ts'

// Same spherical camera as the opening Sloan view, expressed in the
// catalogue's integer units. Leave one extra unit for camera roundoff.
export const opening = { yaw: 1.15, tilt: 1.16, y: 255, z: 20, span: 850, thickness: .1 }
const axis = [
  Math.sin(opening.tilt) * Math.sin(opening.yaw),
  Math.cos(opening.tilt),
  Math.sin(opening.tilt) * Math.cos(opening.yaw)
]
const openingDepth = opening.span * 34 * opening.thickness + 51
function projection (x: number, y: number, z: number) {
  return x * axis[0] + (y - opening.y * 50) * axis[1] + (z - opening.z * 50) * axis[2]
}
export function band (x: number, y: number, z: number) {
  const p = projection(x, y, z)
  return p < -openingDepth ? -1 : p > openingDepth ? 1 : 0
}

export interface Tile {
  band: number
  offset: number
  count: number
  min: number[]
  max: number[]
}
export interface Block {
  tile: Tile
  points: Int16Array<ArrayBuffer>
}

// A box can miss the viewing sphere or the slab. Project its half extents
// onto the slice normal so a grazing intersection is never dropped.
export function intersects (tile: Tile, slice: Slice) {
  if (tile.band && Number.isFinite(slice.halfDepth)) {
    // For any point within the sphere, changing normals moves its depth
    // by at most radius * |normal - axis| (Cauchy-Schwarz).
    const sign = slice.nx * axis[0] + slice.ny * axis[1] + slice.nz * axis[2] < 0 ? -1 : 1
    const diff = Math.hypot(slice.nx * sign - axis[0], slice.ny * sign - axis[1], slice.nz * sign - axis[2])
    if (tile.band * projection(slice.x, slice.y, slice.z) + slice.halfDepth + slice.radius * diff < openingDepth - 1e-6) return false
  }
  const axes = [slice.x, slice.y, slice.z]
  const normal = [slice.nx, slice.ny, slice.nz]
  let distance = 0, depth = 0, margin = slice.halfDepth
  for (let i = 0; i < 3; i++) {
    const lo = tile.min[i] - axes[i], hi = tile.max[i] - axes[i]
    distance += Math.max(0, lo, -hi) ** 2
    depth += (lo + hi) * .5 * normal[i]
    margin += (hi - lo) * .5 * Math.abs(normal[i])
  }
  return distance <= slice.radius ** 2 && Math.abs(depth) <= margin + 1e-8
}

// Coordinates are transported as two byte planes of 16-bit deltas.
// Signed wraparound exactly reverses the encoder, including at ±32768.
export function unpack (bytes: ArrayBuffer, count: number) {
  const length = count * 3
  if (bytes.byteLength !== length * 2) throw Error('Incomplete survey block')
  const input = new Uint8Array(bytes)
  const out = new Int16Array(length)
  for (let i = 0; i < length; i++) {
    out[i] = (i < 3 ? 0 : out[i - 3]) + (input[i] | input[length + i] << 8)
  }
  return out
}

export interface BaseRequest {
  buffer: ArrayBuffer
  lengths: Uint32Array<ArrayBuffer>
  galaxies: number
}
export function decodeBase ({ buffer, lengths, galaxies }: BaseRequest): SurveyData {
  const spinePoints = lengths.reduce((n, length) => n + length, 0)
  const positions = unpack(buffer, spinePoints + Math.ceil(galaxies / 3))
  const edges = new Uint32Array(2 * (spinePoints - lengths.length))
  let k = 0, first = 0
  for (const length of lengths) {
    for (let i = first + 1; i < first + length; i++) {
      edges[k++] = i - 1
      edges[k++] = i
    }
    first += length
  }
  return { spinePoints, positions, edges }
}

// Concurrency stays bounded across camera changes. Replace the pending
// list on each new view, retaining completed blocks for the return journey.
export function tileQueue (tiles: Tile[], read: (id: number, wanted: readonly number[]) => Promise<ArrayBuffer>,
  append: (block: Block) => void, changed: () => void) {
  const ready = new Set<number>(), pending = new Set<number>(), failed = new Set<number>()
  let wanted: number[] = []
  function pump () {
    for (const id of wanted) {
      if (pending.size >= 4) break
      if (ready.has(id) || pending.has(id) || failed.has(id)) continue
      pending.add(id)
      read(id, wanted).then(bytes => {
        const tile = tiles[id]
        append({ tile, points: unpack(bytes, tile.count) })
        ready.add(id)
      }).catch(() => failed.add(id)).finally(() => {
        pending.delete(id)
        pump()
        if (wanted.includes(id)) changed()
      })
    }
  }
  return {
    select (slice?: Slice) {
      wanted = []
      if (slice) {
        tiles.forEach((tile, id) => { if (intersects(tile, slice)) wanted.push(id) })
        const distance = (t: Tile) => (t.min[0] + t.max[0] - slice.x * 2) ** 2 +
          (t.min[1] + t.max[1] - slice.y * 2) ** 2 + (t.min[2] + t.max[2] - slice.z * 2) ** 2
        wanted.sort((a, b) => distance(tiles[a]) - distance(tiles[b]))
      }
      pump()
    },
    retry () { failed.clear(); pump() },
    get error () { return wanted.some(id => failed.has(id)) },
    get complete () { return wanted.every(id => ready.has(id)) }
  }
}

// An optional same-origin Node deployment advertises a combined response
// for the opening slab. Static deployments use identical individual tiles.
export function tileReader (tiles: Tile[], read: (id: number) => Promise<ArrayBuffer>, endpoint?: string) {
  if (!endpoint) return read
  const start = new Map<number, number>()
  let bytes = 0
  tiles.forEach((tile, id) => {
    if (tile.band === 0) {
      start.set(id, bytes)
      bytes += tile.count * 6
    }
  })
  let batch: Promise<ArrayBuffer | undefined> | undefined
  return async (id: number, wanted: readonly number[]) => {
    const offset = start.get(id)
    if (offset === undefined) return read(id)
    if (!batch && [...start.keys()].every(key => wanted.includes(key))) {
      batch = fetch(endpoint).then(async response => {
        if (!response.ok) return
        const data = await response.arrayBuffer()
        if (data.byteLength === bytes) return data
      }).catch(() => undefined)
    }
    const data = await batch
    return data ? data.slice(offset, offset + tiles[id].count * 6) : read(id)
  }
}
