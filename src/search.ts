// Distance is approximate, in light-years, and may refer to the host.
export type Entry = [name: string, kind: string, href: string, aliases: string, parent: string, distance: number | null]
export interface Query { text: string, kind: string, limit: number, id: number }
export interface Results { hits: Entry[], matches: number, total: number, id: number, pending: boolean, failed?: boolean }

function key (text: string) {
  return text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '')
}

// At most one substitution, insertion, deletion or adjacent transposition.
// Preserve digits in catalogue IDs, even when suggesting similar names.
function similar (a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || /\d/.test(a) || /\d/.test(b)) return false
  if (a.length > b.length) return similar(b, a)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1)
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}

export function createIndex () {
  const items: { row: Entry, terms: string[], typeKey: string }[] = []
  const labels = new Map<string, number>()
  function append (rows: Entry[]) {
    for (const row of rows) {
      const terms = [row[0], ...row[3].split(/[|·]/)].map(key).filter(Boolean)
      items.push({ row, terms, typeKey: key(row[1]) })
      labels.set(row[1], (labels.get(row[1]) || 0) + 1)
    }
  }
  function find (query: Query) {
    const term = key(query.text)
    const ranked: Entry[][] = Array.from({ length: 6 }, () => [])
    let matches = 0
    for (const { row, terms, typeKey } of items) {
      if (query.kind && row[1] !== query.kind) continue
      let rank = 6
      if (!term) rank = 0
      else for (const t of terms) {
        if (term === t) { rank = t === terms[0] ? 0 : 1; break }
        if (t.startsWith(term)) rank = Math.min(rank, 2)
        else if (t.includes(term)) rank = Math.min(rank, 3)
      }
      if (rank === 6 && term.length >= 4 && similar(term, terms[0])) rank = 4
      if (rank === 6 && term.length > 2 && typeKey === term) rank = 5
      if (rank < 6) {
        matches++
        if (ranked[rank].length < query.limit) ranked[rank].push(row)
      }
    }
    return { hits: ranked.flat().slice(0, query.limit), total: items.length, matches, id: query.id }
  }
  return { append, find, labels }
}
