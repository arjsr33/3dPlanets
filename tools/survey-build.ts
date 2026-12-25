import { band, type Tile } from '../src/survey-tiles.ts'

// Store the low and high bytes separately so neighboring small changes
// compress well even on a host that only supports static file delivery.
export function pack (xyz: Int16Array) {
  const bytes = new Uint8Array(xyz.length * 2)
  for (let i = 0; i < xyz.length; i++) {
    const delta = xyz[i] - (i < 3 ? 0 : xyz[i - 3])
    bytes[i] = delta
    bytes[i + xyz.length] = delta >> 8
  }
  return bytes
}

export function partition (input: Int16Array, spinePoints: number, galaxies: number, targetSize = 6010) {
  if (input.length !== 3 * (spinePoints + galaxies)) throw Error('Survey/catalogue size mismatch')
  if (targetSize < 1) throw Error('Invalid tile size')
  const sampled = Math.ceil(galaxies / 3)
  const preview = new Int16Array(3 * (spinePoints + sampled))
  preview.set(input.subarray(0, spinePoints * 3))
  const bands: number[][] = [[], [], []]
  for (let i = 0; i < galaxies; i++) {
    const p = 3 * (spinePoints + i)
    if (i % 3 === 0) preview.set(input.subarray(p, p + 3), spinePoints * 3 + i)
    else bands[1 + band(input[p], input[p + 1], input[p + 2])].push(p)
  }
  const tiles: Tile[] = [], blocks: Uint8Array[] = []
  let offset = sampled
  // Balanced k-d partitions keep crowded parts of the survey from
  // producing giant downloads. Split on the axis with the widest extent.
  function split (rows: number[], band: number, leaves: number) {
    if (!rows.length) return
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (const p of rows) for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], input[p + a])
      max[a] = Math.max(max[a], input[p + a])
    }
    const span = max.map((n, i) => n - min[i])
    const axis = span.indexOf(Math.max(...span))
    rows.sort((a, b) => input[a + axis] - input[b + axis])
    const count = rows.length
    if (count > 1 && leaves > 1) {
      const left = leaves >> 1
      const mid = Math.round(count * left / leaves)
      split(rows.slice(0, mid), band, left)
      split(rows.slice(mid), band, leaves - left)
      return
    }
    const xyz = new Int16Array(3 * count)
    rows.forEach((p, i) => xyz.set(input.subarray(p, p + 3), i * 3))
    tiles.push({ min, max, count, offset, band })
    blocks.push(pack(xyz))
    offset += count
  }
  // Wider central tiles minimize requests in the initial orientation.
  const total = Math.ceil((galaxies - sampled) / targetSize)
  const central = Math.min(bands[1].length, Math.max(1, Math.ceil(total / 8)))
  const outer = total - central
  const left = Math.round(outer * bands[0].length / Math.max(1, bands[0].length + bands[2].length))
  split(bands[1], 0, central)
  split(bands[0], -1, left)
  split(bands[2], 1, outer - left)
  return { tiles, blocks, base: pack(preview) }
}

// The transition texture lasts only until the original 3072 × 1536 map
// arrives. Temperature readings always use the original byte samples.
export function skyPreview (sky: Uint8Array) {
  if (sky.length !== 3072 * 1536) throw Error('Invalid Planck map size')
  const sums = new Uint32Array(384 * 192)
  for (let i = 0; i < sky.length; i++) sums[Math.floor(i / (3072 * 8)) * 384 + ((i % 3072) >> 3)] += sky[i]
  return Uint8Array.from(sums, sum => Math.round(sum / 64))
}
