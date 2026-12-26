import { useEffect, useRef, useState } from 'react'
import type { Entry, Results } from './search.ts'

const recentKey = 'cosmos3d.recent'
const featured = ['Earth', 'Sagittarius A*', 'M31', 'TRAPPIST-1', 'Laniakea', 'CMB']
const readable = (n: number) => n.toLocaleString('en-US')
function distance (n: number) {
  const unit = n >= 1e9 ? 1e9 : n >= 1e6 ? 1e6 : 1
  return '≈ ' + (n / unit).toLocaleString('en-US', { maximumSignificantDigits: 4 }) +
    (unit === 1 ? ' ly' : unit === 1e6 ? ' Mly' : ' Gly')
}

interface Response extends Results { kinds: string[] }
export function UniversalSearch ({ onSelect }: { onSelect?: (entry: Entry) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const worker = useRef<Worker | null>(null)
  const serial = useRef(0)
  const [text, setText] = useState('')
  const [kind, setKind] = useState('')
  const [limit, setLimit] = useState(24)
  const [active, setActive] = useState(0)
  const [shown, show] = useState(false)
  const [response, update] = useState<Response>()
  const [recent, save] = useState<Entry[]>([])
  const [attempt, retry] = useState(0)

  function open () {
    if (!dialog.current || document.querySelector('dialog[open]')) return
    try {
      const stored = JSON.parse(localStorage.getItem(recentKey) || '[]')
      if (Array.isArray(stored)) save(stored.filter(r => Array.isArray(r) && r.length === 6 &&
        r.slice(0, 5).every(v => typeof v === 'string') && /^#\/[a-z0-9/-]+$/.test(r[2])).slice(0, 6))
    } catch { /* History is optional. */ }
    dialog.current.showModal()
    show(true)
    input.current?.focus()
    input.current?.select()
  }
  function history (entries: Entry[]) {
    save(entries)
    try {
      if (entries.length) localStorage.setItem(recentKey, JSON.stringify(entries))
      else localStorage.removeItem(recentKey)
    } catch { /* Private browsing. */ }
  }
  function go (r: Entry) {
    history([r, ...recent.filter(item => item[2] !== r[2])].slice(0, 6))
    dialog.current?.close()
    onSelect?.(r)
    document.getElementById('mainPanel')?.scrollTo(0, 0)
  }
  useEffect(() => {
    function shortcut (e: KeyboardEvent) {
      if (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]')) return
      if ((e.key === '/' && !e.ctrlKey && !e.metaKey) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
        if (document.querySelector('dialog[open]')) return
        e.preventDefault()
        if (document.body.classList.contains('controls-hidden')) document.getElementById('toggleControls')?.click()
        open()
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => { document.removeEventListener('keydown', shortcut); worker.current?.terminate() }
  }, [])
  useEffect(() => {
    if (!shown) {
      const idle = setTimeout(() => {
        worker.current?.terminate()
        worker.current = null
        update(undefined)
      }, 60000)
      return () => clearTimeout(idle)
    }
    const id = ++serial.current
    const fail = () => update({ id, hits: [], kinds: [], total: 0, matches: 0, pending: false, failed: true })
    const timer = setTimeout(() => {
      try {
        const w = worker.current ||= new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' })
        w.onmessage = ({ data }: MessageEvent<Response>) => { if (data.id === serial.current) update(data) }
        w.onerror = fail
        w.postMessage({ id, text, kind, limit })
      } catch { fail() }
    }, 65)
    return () => clearTimeout(timer)
  }, [text, kind, shown, limit, attempt])
  function query (term: string, type = kind) {
    if (text !== term || type !== kind || limit !== 24) ++serial.current
    setText(term); setKind(type); setActive(0); setLimit(24)
    input.current?.focus()
  }
  const browsing = !text.trim() && !kind
  const hits = browsing ? recent : response?.id === serial.current ? response.hits : []
  const selected = hits[active]
  const types = response?.kinds || []
  return <>
    <button id="find-space" type="button" aria-haspopup="dialog" aria-keyshortcuts="/ Control+k Meta+k" onClick={open}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      Search the universe <kbd>/</kbd>
    </button>
    <dialog ref={dialog} className="cosmos-dialog" aria-labelledby="finder-title" onClose={() => show(false)} onClick={e => { if (e.target === dialog.current) dialog.current.close() }}>
      <div className="finder">
        <header><h2 id="finder-title">Search the universe</h2><button aria-label="Close search" onClick={() => dialog.current?.close()}>×</button></header>
        <div className="query-line">
          <input type="search" id="universal-query" ref={input} role="combobox" aria-label="Object name or catalogue identifier"
            aria-autocomplete="list" aria-expanded={hits.length > 0} aria-controls="sky-results"
            aria-activedescendant={selected ? 'sky-option-' + active : undefined}
            placeholder="Name or catalogue ID" autoComplete="off" maxLength={100}
            value={text} onChange={e => query(e.target.value)}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') { e.preventDefault(); dialog.current?.close() }
              if (!hits.length) return
              if (e.key === 'Enter' && selected) {
                e.preventDefault()
                document.getElementById('sky-option-' + active)?.click()
              }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const i = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length
                setActive(i)
                document.getElementById('sky-option-' + i)?.scrollIntoView({ block: 'nearest' })
              }
            }}/>
          <select aria-label="Object type" value={kind} onChange={e => query(text, e.target.value)}>
            <option value="">All types</option>{types.map(k => <option key={k}>{k}</option>)}
          </select>
        </div>
        {browsing && <div className="examples">{featured.map(name => <button key={name} onClick={() => query(name)}>{name}</button>)}</div>}
        <div className="match-count" role="status">
          {response?.pending || !response ? 'Loading catalogues…' : response.id !== serial.current ? 'Searching…' : browsing ? readable(response.total) + ' destinations' :
            response.matches === 1 ? '1 match' : response.matches ? readable(response.matches) + ' matches' : 'No matches. Try another name or ID.'}
          {browsing && recent.length > 0 && <button onClick={() => history([])}>Clear recent</button>}
        </div>
        {response?.failed && <p role="alert">Some catalogues are offline. <button onClick={() => {worker.current?.terminate(); worker.current = null; update(undefined); retry(attempt + 1)}}>Retry</button></p>}
        <div id="sky-results" role="listbox" aria-label={browsing ? 'Recent destinations' : 'Search results'}>
          {hits.map((r, i) => <a id={'sky-option-' + i} key={r[2]} role="option" aria-selected={active === i} href={r[2]}
            onClick={e => { if (onSelect) e.preventDefault(); go(r) }} tabIndex={-1}>
            <span><strong>{r[0]}</strong><small>{[r[1], r[4]].filter(Boolean).join(' · ')}</small></span>
            <small>{r[5] ? distance(r[5]) : ''} ↗</small>
          </a>)}
          {!browsing && hits.length > 0 && hits.length < (response?.matches || 0) &&
            <button role="option" aria-selected="false" onClick={() => { setActive(limit); setLimit(limit + 40); input.current?.focus() }}>Show more results</button>}
        </div>
        <p className="finder-help">↑ ↓ to choose · Enter to visit · Esc to close. Distances may refer to the host or group. Recent destinations stay on this device.</p>
      </div>
    </dialog>
  </>
}

export function TextCatalogue () {
  const [entry, select] = useState<Entry>()
  return <main className="text-atlas">
    <div>
      <h1>Cosmos3D catalogue</h1>
      <p>Browse by name, identifier or object type without the 3D renderer.</p>
      <UniversalSearch onSelect={select} />
      <section aria-live="polite">
        {entry && <>
          <h2>{entry[0]}</h2>
          <p>{[entry[1], entry[4]].filter(Boolean).join(' · ')}</p>
          {entry[5] && <p>Approximate distance {distance(entry[5])}. This can refer to the host or group.</p>}
          {entry[3] && <p>Other search terms · {entry[3].split('|').filter(Boolean).join(', ')}</p>}
          <a href={'./' + entry[2]}>Open {entry[0]} in 3D</a>
        </>}
      </section>
      <nav className="project-links" aria-label="Project information">
        <a href="./">3D explorer</a><a href="./about/">About</a>
        <a href="./privacy/">Privacy</a><a href="./accessibility/">Accessibility</a>
        <a href="./contribute/">Contribute</a>
      </nav>
    </div>
  </main>
}
