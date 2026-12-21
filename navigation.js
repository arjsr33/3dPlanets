// Hash paths work from the repository subdirectory, including on a direct reload.
function createNavigation (routes, home) {
  const directory = document.getElementById('spaceDirectory')
  const list = document.getElementById('spaceDestinations')
  const copy = document.getElementById('copyLocation')
  const notice = document.getElementById('copyStatus')
  let current
  let lastView
  let noticeTimer

  function link (route) {
    const anchor = document.createElement('a')
    anchor.textContent = route.name
    anchor.href = route.href
    return anchor
  }

  function breadcrumbs (container, route) {
    container.replaceChildren()
    for (const part of SpaceRoutes.trail(route).slice(1)) {
      const item = link(part)
      if (part === route) item.setAttribute('aria-current', 'page')
      container.append(item)
    }
  }

  function showDirectory (route) {
    breadcrumbs(document.getElementById('directoryPath'), route || routes.root)
    document.getElementById('directoryTitle').textContent = route?.name || 'Location unavailable'
    document.getElementById('directoryHint').textContent = route
      ? 'Choose a destination to explore.'
      : 'This address does not match a known location. Open the explorer or go back to your previous view.'
    list.replaceChildren()
    for (const destination of route?.children || [home]) {
      const entry = document.createElement('div')
      const title = link(destination)
      title.className = 'destination'
      entry.append(title)
      if (destination.children.length) {
        const links = document.createElement('div')
        links.className = 'destinations'
        for (const child of destination.children) links.append(link(child))
        entry.append(links)
      }
      list.append(entry)
    }
    if (!directory.open) directory.showModal()
    document.getElementById('directoryTitle').focus()
  }

  function display (route, animate) {
    current = route
    const info = document.getElementById('planetModal')
    if (info.open) info.close()
    notice.textContent = ''
    if (!route?.open) {
      document.title = (route?.name || 'Location unavailable') + ' · Space Explorer'
      showDirectory(route)
      return
    }
    const returning = directory.open && route === lastView
    if (directory.open) directory.close()
    lastView = route
    const names = SpaceRoutes.trail(route)
      .filter(part => part === route || (part.open && !part.host && !part.group))
      .map(part => part.name).reverse()
    document.title = names.join(' · ') + ' | Space Explorer'
    const trail = document.getElementById('locationPath')
    trail.parentElement.hidden = route === home
    breadcrumbs(trail, route)
    if (!returning) route.open(route, animate)
  }

  function go (route, animate = true) {
    if (location.hash !== route.href) history.pushState(null, '', route.href)
    display(route, animate)
  }

  function restore () {
    const route = !location.hash || location.hash === routes.root.href ? home : routes.resolve(location.hash)
    if (route && route.href !== location.hash) history.replaceState(null, '', route.href)
    if (route !== current) display(route, false)
  }

  function start () {
    window.addEventListener('hashchange', restore)
    window.addEventListener('popstate', restore)
    // Let the browser handle opening links in another tab and copying addresses.
    document.addEventListener('click', event => {
      const anchor = event.target.closest('a[href^="#/"]')
      if (!anchor || event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const route = routes.resolve(anchor.hash)
      if (!route) return
      event.preventDefault()
      if (route !== current) go(route)
    })
    document.getElementById('closeDirectory').addEventListener('click', () => go(lastView || home, false))
    directory.addEventListener('cancel', event => {
      event.preventDefault()
      go(lastView || home, false)
    })
    copy.addEventListener('click', async () => {
      const url = location.href
      try {
        await navigator.clipboard.writeText(url)
        notice.textContent = 'Link copied'
        clearTimeout(noticeTimer)
        noticeTimer = setTimeout(() => { notice.textContent = '' }, 1800)
      } catch {
        window.prompt('Copy this location', url)
      }
    })
    restore()
  }

  return { go, start }
}
