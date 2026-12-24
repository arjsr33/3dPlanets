import { first, end, span } from '../src/position-cache.ts'
import { Ephemeris } from '../src/ephemeris.ts'

// Copy whole Chebyshev blocks without resampling or re-encoding any coefficient.
export function splitEphemeris (bytes: Buffer) {
  const { start, end: limit } = Ephemeris.decode(bytes.buffer.slice(
    bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer)
  if (start !== first || limit !== end) throw new Error('Unexpected DE440 interval')
  const pages: Buffer[] = []
  for (let from = first; from < end; from += span) {
    const to = Math.min(end, from + span)
    const header = Buffer.from(bytes.subarray(0, 28))
    header.writeDoubleLE(from, 4)
    header.writeDoubleLE(to, 12)
    const parts: Buffer[] = [header]
    let offset = 28
    while (offset < bytes.length) {
      const segment = Buffer.from(bytes.subarray(offset, offset + 16))
      const days = segment.readUInt32LE(4)
      const stride = segment.readUInt32LE(8) * 12
      const blocks = segment.readUInt32LE(12)
      if (span % days) throw new Error('Incomplete DE440 block')
      const block = (from - first) / days
      const count = Math.ceil((to - from) / days)
      segment.writeUInt32LE(count, 12)
      offset += 16
      parts.push(segment, bytes.subarray(offset + block * stride, offset + (block + count) * stride))
      offset += blocks * stride
    }
    pages.push(Buffer.concat(parts))
  }
  return pages
}
