import { sectionFor, sections } from './pages.tsx'
import { actions, navigation } from './view.ts'
import { SpaceRoutes, type Route, type Routes } from './routes.ts'
import { renderTrail, renderDirectory } from './ui.tsx'

const el = (id: string) => document.getElementById(id)!
type Prepare = (hash: string) => Promise<void> | undefined

// Keep the current scene usable while a deeper catalogue downloads. Only the
// last request may move the camera, including history navigation during a fetch.
export function createNavigation (routes: Routes, home: Route, prepare: Prepare) {
  const directory = el('spaceDirectory') as HTMLDialogElement
  let current: Route | null | undefined
  let lastView: Route | undefined
  let timer: number
  let version = 0
  let showingSection = false

  function display (route: Route | null, animate: boolean) {
    current = route
    const info = el('planetModal') as HTMLDialogElement
    if (info.open) info.close()
    navigation.update({ notice: '' })
    if (!route?.open) {
      const title = route?.name || 'Location unavailable'
      document.title = title + ' · Cosmos3D'
      navigation.update({ directory: title, hint: route
        ? 'Choose a destination to explore.'
        : 'This address does not match a known location. Open the explorer or go back to your previous view.' })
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
    document.title = names.join(' · ') + ' | Cosmos3D'
    document.querySelector('meta[name="description"]')?.setAttribute('content', 'Explore ' + names.join(' in ') + ' in Cosmos3D. Browse nearby objects, sources and 3D views.')
    const trail = el('locationPath')
    navigation.update({ showPath: route !== home })
    renderTrail(trail, route)
    if (!returning) route.open(route, animate)
  }

  async function visit (hash: string, animate: boolean, push: boolean) {
    const request = ++version
    navigation.update({ message: '', retry: null })
    const section = sectionFor(hash)
    if (section) {
      if (!lastView) display(home, false)
      showingSection = true
      document.title = sections[section] + ' | Cosmos3D'
      return
    }
    const loading = prepare(hash)
    if (loading) {
      navigation.update({ message: 'Loading catalogue…' })
      try {
        await loading
      } catch (error) {
        if (version !== request) return
        console.warn('Catalogue unavailable', error)
        navigation.update({ message: 'Catalogue unavailable · Retry', retry: () => visit(hash, animate, push) })
        if (!lastView) display(home, false)
        return
      }
      if (version !== request) return
      navigation.update({ message: '', retry: null })
    }
    const route = routes.resolve(hash)
    if (route && route.href !== location.hash) {
      if (push) history.pushState(null, '', route.href)
      else history.replaceState(null, '', route.href)
    }
    if (route !== current || push || showingSection) display(route, animate)
    showingSection = false
  }
  const go = (route: Route, animate = true) => visit(route.href, animate, true)
  const restore = () => visit(!location.hash || location.hash === '#/' ? home.href : location.hash, false, false)

  function start () {
    window.addEventListener('hashchange', restore)
    window.addEventListener('popstate', restore)
    document.addEventListener('click', event => {
      const anchor = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#/"]')
      if (!anchor || sectionFor(anchor.hash) || event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      if (anchor.hash !== current?.href || navigation.read().message) visit(anchor.hash, true, true)
    })
    actions.closeDirectory = () => go(lastView || home, false)
    actions.copyLocation = async () => {
      const url = location.href
      try {
        await navigator.clipboard.writeText(url)
        navigation.update({ notice: 'Link copied' })
        clearTimeout(timer)
        timer = window.setTimeout(() => navigation.update({ notice: '' }), 1800)
      } catch {
        window.prompt('Copy this location', url)
      }
    }
    return restore()
  }

  return { go, start }
}
