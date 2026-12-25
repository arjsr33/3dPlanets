import { intersects, type Block } from './survey-tiles.ts'

// Coordinates stay in the survey's signed 16-bit units. A 32³ grid costs
// 128 KiB in offsets plus one 32-bit row index per point or segment.
export interface Slice {
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  radius: number
  halfDepth: number
}
export interface SurveyData {
  positions: Int16Array
  edges: Uint32Array
  spinePoints: number
  blocks?: Block[]
}
export interface Selection {
  galaxies: Uint32Array<ArrayBuffer>
  filaments: Uint32Array<ArrayBuffer>
}
const side = 32
const half = 1024
const cells = side ** 3
const axis = (x: number) => (x + 32768) >> 11
const center = (i: number) => (i & 31) * 2048 - 32768 + half

export class SliceIndex {
  private readonly offsets = new Uint32Array(cells + 1)
  private readonly order: Uint32Array
  private readonly occupied: number[] = []
  private readonly positions: Int16Array
  private readonly edges?: Uint32Array

  constructor (positions: Int16Array, edges?: Uint32Array) {
    this.positions = positions
    this.edges = edges
    const count = edges ? edges.length / 2 : positions.length / 3
    const cellOf = (row: number) => {
      const i = (edges ? edges[2 * row] : row) * 3
      return axis(positions[i]) | axis(positions[i + 1]) << 5 | axis(positions[i + 2]) << 10
    }
    this.order = new Uint32Array(count)
    for (let i = 0; i < count; i++) this.offsets[cellOf(i) + 1]++
    for (let i = 0; i < cells; i++) {
      if (this.offsets[i + 1]) this.occupied.push(i)
      this.offsets[i + 1] += this.offsets[i]
    }
    const cursor = this.offsets.slice()
    for (let i = 0; i < count; i++) this.order[cursor[cellOf(i)]++] = i
  }

  select (slice: Slice) {
    const { x, y, z, nx, ny, nz, radius, halfDepth } = slice
    const { positions, edges, order, offsets } = this
    const radius2 = radius * radius
    const thickness = halfDepth + half * (Math.abs(nx) + Math.abs(ny) + Math.abs(nz))
    const rows: number[] = []
    for (const cell of this.occupied) {
      const a = center(cell) - x, b = center(cell >> 5) - y, c = center(cell >> 10) - z
      if (Math.abs(nx * a + ny * b + nz * c) > thickness) continue
      const u = Math.max(0, Math.abs(a) - half)
      const v = Math.max(0, Math.abs(b) - half)
      const w = Math.max(0, Math.abs(c) - half)
      if (u * u + v * v + w * w > radius2) continue
      for (let j = offsets[cell]; j < offsets[cell + 1]; j++) {
        // Match the original renderer's first-vertex test. Always emit
        // both endpoints and never join two different filament spines.
        const row = order[j]
        const start = edges ? edges[row * 2] : row
        const i = 3 * start
        const dx = positions[i] - x, dy = positions[i + 1] - y, dz = positions[i + 2] - z
        if (dx * dx + dy * dy + dz * dz > radius2) continue
        if (Math.abs(nx * dx + ny * dy + nz * dz) > halfDepth) continue
        rows.push(start)
        if (edges) rows.push(edges[row * 2 + 1])
      }
    }
    return Uint32Array.from(rows)
  }
}

export function indexSurvey ({ positions, edges, spinePoints, blocks = [] }: SurveyData) {
  const split = spinePoints * 3
  const galaxies = new SliceIndex(positions.subarray(split))
  const filaments = new SliceIndex(positions.subarray(0, split), edges)
  return (slice: Slice): Selection => {
    const preview = galaxies.select(slice)
    const lines = filaments.select(slice)
    if (!blocks.length) return { galaxies: preview, filaments: lines }
    const detail: number[] = []
    const { x, y, z, nx, ny, nz, radius, halfDepth } = slice
    for (const { tile, points } of blocks) {
      if (!intersects(tile, slice)) continue
      for (let i = 0; i < points.length; i += 3) {
        const a = points[i] - x, b = points[i + 1] - y, c = points[i + 2] - z
        if (a * a + b * b + c * c <= radius * radius &&
          Math.abs(a * nx + b * ny + c * nz) <= halfDepth) detail.push(tile.offset + i / 3)
      }
    }
    const rows = new Uint32Array(preview.length + detail.length)
    rows.set(preview)
    rows.set(detail, preview.length)
    return { galaxies: rows, filaments: lines }
  }
}
