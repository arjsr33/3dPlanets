import type { Vector3 } from './orbits.ts'

export interface PositionTable {
  position(name: string, jd: number): Vector3 | null
}
interface Segment {
  days: number
  n: number
  data: Float32Array
}

// DE440 geometric positions, ecliptic J2000. See tools/build_ephemeris.py.
const Ephemeris = (() => {
  const targets: Record<string, number> = { Mercury: 1, Venus: 2, Earth: 3, Mars: 4, Jupiter: 5, Saturn: 6,
    Uranus: 7, Neptune: 8, Pluto: 9, Moon: 301 }
  const au = 149597870.7
  // https://maia.usno.navy.mil/ser7/tai-utc.dat (10 seconds at 1972-01-01)
  const leaps = [
    2441317.5, 2441499.5, 2441683.5, 2442048.5, 2442413.5, 2442778.5, 2443144.5,
    2443509.5, 2443874.5, 2444239.5, 2444786.5, 2445151.5, 2445516.5, 2446247.5,
    2447161.5, 2447892.5, 2448257.5, 2448804.5, 2449169.5, 2449534.5, 2450083.5,
    2450630.5, 2451179.5, 2453736.5, 2454832.5, 2456109.5, 2457204.5, 2457754.5
  ]
  function dynamicalDate (utc: number) {
    if (utc < leaps[0]) return utc
    let i = leaps.length - 1
    while (utc < leaps[i]) i--
    return utc + (32.184 + 10 + i) / 86400
  }

  function decode (buffer: ArrayBuffer) {
    const header = new DataView(buffer)
    if (header.getUint32(0) !== 0x44453434) throw new Error('Invalid DE440 table')
    const start = header.getFloat64(4, true)
    const end = header.getFloat64(12, true)
    const fraction = header.getFloat64(20, true)
    const tables = new Map<number, Segment>()
    let offset = 28
    for (const id of Object.values(targets)) {
      const [target, days, n, count] = new Uint32Array(buffer, offset, 4)
      if (id !== target || !n || !days || count !== Math.ceil((end - start) / days)) throw new Error('Invalid DE440 segment')
      const data = new Float32Array(buffer, offset + 16, 3 * count * n)
      tables.set(id, { days, n, data })
      offset += 16 + data.byteLength
    }
    if (offset !== buffer.byteLength) throw new Error('Incorrect DE440 length')
    function vector (id: number, jd: number): Vector3 {
      const { days, n, data } = tables.get(id)!
      const block = Math.floor((jd - start) / days)
      // Subtract the segment epoch first so rounding is independent of page boundaries.
      const x = 2 * (jd - (start + block * days)) / days - 1
      // Clenshaw recurrence evaluates a Chebyshev series on [−1, 1].
      function axis (i: number) {
        const first = (3 * block + i) * n
        let prev = 0, next = 0
        for (let k = first + n - 1; k > first; k--) {
          const v = data[k] + 2 * x * prev - next
          next = prev
          prev = v
        }
        return data[first] + x * prev - next
      }
      return [axis(0), axis(2), -axis(1)]
    }
    function position (name: string, jd: number): Vector3 | null {
      const id = targets[name]
      if (!tables.has(id) || !(jd >= start && jd < end)) return null
      const xyz = vector(id, jd)
      if (id === 301) return xyz // km relative to Earth
      if (id === 3) {
        const moon = vector(301, jd)
        for (let i = 0; i < 3; i++) xyz[i] -= moon[i] * fraction
      }
      return [xyz[0] / au, xyz[1] / au, xyz[2] / au]
    }
    return { position, start, end }
  }

  function sample (table: PositionTable | undefined | null, body: { data: { name: string }, days: number }, epoch: number) {
    if (!table || !targets[body.data.name]) return null
    const jd = dynamicalDate(2440587.5 + epoch / 86400000 + body.days)
    return table.position(body.data.name, jd)
  }
  return { decode, dynamicalDate, sample }
})()

export { Ephemeris }
