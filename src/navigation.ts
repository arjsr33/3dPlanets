import { SpaceRoutes, type Route, type Routes } from './routes.ts'
import { renderTrail, renderDirectory } from './ui.tsx'

const el = (id: string) => document.getElementById(id)!
type Prepare = (hash: string) => Promise<void> | undefined

// Keep the current scene usable while a deeper catalogue downloads. Only the
// last request may move the camera, including history navigation during a fetch.
export function createNavigation (routes: Routes, home: Route, prepare: Prepare) {
  const directory = el('spaceDirectory') as HTMLDialogElement
  const notice = el('copyStatus')
  const status = el('routeStatus')
  let current: Route | null | undefined
  let lastView: Route | undefined
  let timer: number
  let version = 0

  function display (route: Route | null, animate: boolean) {
    current = route
    const info = el('planetModal') as HTMLDialogElement
    if (info.open) info.close()
    notice.textContent = ''
    if (!route?.open) {
      el('directoryTitle').textContent = route?.name || 'Location unavailable'
      document.title = el('directoryTitle').textContent + ' · Space Explorer'
      el('directoryHint').textContent = route
        ? 'Choose a destination to explore.'
        : 'This address does not match a known location. Open the explorer or go back to your previous view.'
      renderTrail(el('directoryPath'), route || routes.root)
      renderDirectory(el('spaceDestinations'), route?.children || [home])
      if (!directory.open) directory.showModal()
      el('directoryTitle').focus()
      return
    }
    const returning = directory.open && route === lastView
    if (directory.open) directory.close()
    lastView = route
    const names = SpaceRoutes.trail(route)
      .filter(part => part === route || (part.open && !part.host && !part.group))
      .map(part => part.name).reverse()
    document.title = names.join(' · ') + ' | Space Explorer'
    const trail = el('locationPath')
    trail.parentElement!.hidden = route === home
    renderTrail(trail, route)
    if (!returning) route.open(route, animate)
  }

  async function visit (hash: string, animate: boolean, push: boolean) {
    const request = ++version
    status.hidden = true
    const loading = prepare(hash)
    if (loading) {
      status.textContent = 'Loading catalogue…'
      status.hidden = false
      status.onclick = null
      try {
        await loading
      } catch (error) {
        if (version !== request) return
        console.warn('Catalogue unavailable', error)
        status.textContent = 'Catalogue unavailable · Retry'
        status.onclick = () => visit(hash, animate, push)
        if (!lastView) display(home, false)
        return
      }
      if (version !== request) return
      status.hidden = true
    }
    const route = routes.resolve(hash)
    if (route && route.href !== location.hash) {
      if (push) history.pushState(null, '', route.href)
      else history.replaceState(null, '', route.href)
    }
    if (route !== current || push) display(route, animate)
  }
  const go = (route: Route, animate = true) => visit(route.href, animate, true)
  const restore = () => visit(!location.hash || location.hash === '#/' ? home.href : location.hash, false, false)

  function start () {
    window.addEventListener('hashchange', restore)
    window.addEventListener('popstate', restore)
    document.addEventListener('click', event => {
      const anchor = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#/"]')
      if (!anchor || event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      if (anchor.hash !== current?.href || !status.hidden) visit(anchor.hash, true, true)
    })
    el('closeDirectory').addEventListener('click', () => go(lastView || home, false))
    directory.addEventListener('cancel', event => {
      event.preventDefault()
      go(lastView || home, false)
    })
    el('copyLocation').addEventListener('click', async () => {
      const url = location.href
      try {
        await navigator.clipboard.writeText(url)
        notice.textContent = 'Link copied'
        clearTimeout(timer)
        timer = window.setTimeout(() => { notice.textContent = '' }, 1800)
      } catch {
        window.prompt('Copy this location', url)
      }
    })
    return restore()
  }

  return { go, start }
}
