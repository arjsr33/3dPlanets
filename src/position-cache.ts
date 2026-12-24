import { Ephemeris, type PositionTable } from './ephemeris.ts'

// Each span must contain a whole number of the 8, 16, 48, 80 and 160 day blocks.
export const span = 1920
export const first = 2378496.5
export const end = 2470172.5

type Loader = (page: number) => Promise<ArrayBuffer>

export function createPositionCache (load: Loader, changed: () => void): PositionTable {
  // Keep visited pages. Even if all dates are visited the full set is under 4 MB.
  const pages = new Map<number, PositionTable>()
  const pending = new Set<number>()
  const retryAfter = new Map<number, number>()

  function request (page: number) {
    if (first + span * page >= end || pending.has(page) || pages.has(page)) return
    if ((retryAfter.get(page) || 0) > Date.now()) return
    pending.add(page)
    load(page).then(bytes => {
      const table = Ephemeris.decode(bytes)
      if (table.start !== first + span * page || table.end !== Math.min(end, table.start + span)) {
        throw new Error('Incorrect date range')
      }
      pages.set(page, table)
      retryAfter.delete(page)
    }).catch(error => {
      retryAfter.set(page, Date.now() + 30000)
      console.warn('Using approximate orbital elements', error)
    }).finally(() => {
      pending.delete(page)
      changed()
    })
  }

  return {
    position (name, jd) {
      if (jd < first || jd >= end || !Number.isFinite(jd)) return null
      const index = Math.floor((jd - first) / span)
      const page = pages.get(index)
      if (!page) request(index)
      else if (jd > first + (index + 1) * span - 32) request(index + 1)
      return page?.position(name, jd) ?? null
    }
  }
}
