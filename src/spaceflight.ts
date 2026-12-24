import { zoomProgress } from './pinch.ts'
import type { AtlasNode, Label, Sky, Pointer, MapView } from './atlas.ts'
import type { Catalogues } from './datasets.ts'
import type { Route, Routes } from './routes.ts'
import { byId } from './dom.ts'
import * as THREE from 'three'
import { Stellar } from './stellar.ts'
import { createBeyond } from './beyond.ts'
import { createGalacticMap } from './galaxy.ts'
import { createExosystem } from './extrasolar.ts'
import { Placement } from './placement.ts'

interface SolarScene {
  spaceNav: ReturnType<typeof import('./navigation.ts').createNavigation>
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  camera: THREE.PerspectiveCamera
  selectCameraView: (view: string | null) => void
  togglePause: () => void
  readonly paused: boolean
  leaveSystem: () => void
  resetCamera: () => void
}

// The scale above a planetary system is the log of light-years across the
// short side of the viewport. The last four units blend into a local 3D scene.
export function createSpaceflight (routes: Routes, galaxy: Route, solarRoute: Route, sky: Sky, solar: SolarScene, catalogues: Catalogues) {
  const { spaceNav, renderer, scene, camera, selectCameraView, togglePause } = solar
  const home = { name: 'Solar System', position: [0, 0, Stellar.centerDistance], route: solarRoute, color: 0xffc776 } as unknown as AtlasNode
  const { Exoplanets } = catalogues
  const hosts = Stellar.catalogue(Exoplanets)
  const anchor = new THREE.Vector3(...home.position)
  const localCamera = new THREE.PerspectiveCamera()
  const full = Math.log(158000)
  const local = -4
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let level = local
  let target = local
  let journey: { start: number, from: number, duration: number, point: THREE.Vector3 } | null = null
  let map: MapView, exo: ReturnType<typeof createExosystem>, selected: AtlasNode | null, highlight: AtlasNode | null
  let destination: AtlasNode | null = home
  let focus = home
  let departing = home
  let lastFrame = 0
  let lastWheel = 0
  let returnedAt = -Infinity
  let instant = false
  const el = byId
  const labels = el('stellarLabels')
  const search = el('starSearch')
  const range = el('mapScale')
  const number = (value: number) => value.toLocaleString('en-US', { maximumSignificantDigits: 4 })
  const distance = (star: AtlasNode) => number(star.distance) + ' ly'
  const byName = new Map(hosts.map(host => [host.id, host]))
  const favorites = ['Proxima Cen', 'TRAPPIST-1', "Barnard's star", 'eps Eri', '55 Cnc', 'TOI-700',
    'K2-18', 'Kepler-186', 'KOI-351', '51 Peg'].map(id => byName.get(id)).filter(h => h !== undefined)
  const ordered = favorites.concat(hosts.filter(host => !favorites.includes(host)))

  function go (route: Route) {
    spaceNav.go(route)
  }

  function travel (end: number, duration: number) {
    if (end === target && journey && duration) return
    target = end
    if (!duration || reduced.matches) {
      level = target
      journey = null
    } else {
      const now = performance.now()
      const start = duration <= 500 ? Math.max(now - 34, lastFrame) : now
      journey = { start, from: level, duration, point: anchor.clone() }
    }
  }

  const beyond = createBeyond(routes, galaxy, beginBeyond, labelSet, go, reduced, sky, renderer, catalogues)
  function beginBeyond () {
    if (!map || destination) openMap(false)
    else {
      travel(full, 0)
      showPanel()
    }
    return map
  }

  function openMap (animate: boolean) {
    const fromBeyond = beyond.active
    if (fromBeyond) {
      returnedAt = performance.now()
      beyond.returnHome(animate)
    }
    selectCameraView(null)
    solar.leaveSystem()
    departing = destination || home
    if (departing !== home) exo.select(null, false)
    focus = departing
    if (!map) map = createGalacticMap(home, hosts, sky, renderer.getPixelRatio(), beyond.core)
    anchor.copy(focus.point)
    destination = null
    selected = highlight = null
    map.reset()
    travel(full, animate && !fromBeyond ? 2400 : 0)
    showPanel()
  }

  function enter (host: AtlasNode, item: AtlasNode|null, animate: boolean) {
    if (beyond.active) beyond.leave()
    const fromMap = !destination
    const changed = destination !== host
    if (host !== home) {
      solar.leaveSystem()
      selectCameraView(null)
      if (!exo) exo = createExosystem(sky)
      exo.load(host)
      exo.select(item, !animate || changed)
      if (changed) el('exoRate').value = '0'
    } else if (changed) {
      solar.resetCamera()
    }
    destination = focus = host
    selected = item
    highlight = null
    instant = !animate || changed
    travel(local, animate && fromMap ? 2100 : 0)
    showPanel()
  }

  function openSolar (route: Route, animate: boolean) {
    if (destination === home && level === local) return
    enter(home, null, animate && route === solarRoute)
  }

  function row (route: Route, color: number, title: string, note: string, end: string) {
    const a = document.createElement('a')
    a.href = route.href
    a.className = 'atlas-row'
    const dot = document.createElement('span')
    dot.className = 'star-icon'
    dot.style.color = '#' + color.toString(16).padStart(6, '0')
    const text = document.createElement('span')
    const name = document.createElement('b')
    name.textContent = title
    const detail = document.createElement('small')
    detail.textContent = note
    text.append(name, detail)
    const suffix = document.createElement('span')
    suffix.textContent = end
    a.append(dot, text, suffix)
    return a
  }

  let limit = 16
  function results () {
    const query = Stellar.searchKey(search.value)
    const matches = query ? hosts.filter(host =>
      host.search.includes(query) || host.worlds.some(world => world.search.includes(query))) : ordered
    const rows = el('starResults')
    rows.replaceChildren()
    el('starCount').textContent = query ? matches.length.toLocaleString() + ' matching hosts' : 'Featured & nearby'
    el('moreStars').hidden = matches.length <= limit
    for (const host of matches.slice(0, limit)) {
      const planet = query && !host.search.includes(query) &&
        host.worlds.find(p => p.search.includes(query))
      const count = host.worlds.length
      const a = row(planet ? planet.route : host.route, Number(host.color), planet ? planet.name : host.name,
        planet ? host.name : count + (count === 1 ? ' planet' : ' planets'), distance(host))
      a.onmouseenter = a.onfocus = () => { highlight = host }
      a.onmouseleave = a.onblur = () => { highlight = null }
      rows.append(a)
    }
  }

  function showSystem (host: AtlasNode) {
    const star = selected === host
    el('atlasType').textContent = selected ? star ? 'Host star' : 'Exoplanet' : 'Planetary system'
    el('atlasName').textContent = selected?.name || host.name
    el('atlasFacts').textContent = [selected && !star ? host.name : '', distance(host) + ' from the Sun',
      host.temp ? number(host.temp) + ' K star' : ''].filter(Boolean).join(' · ')
    const facts = []
    if (selected && !star) {
      const p = selected
      const estimate = (key: string) => key === p.estimated ? ' (estimated)' : ''
      facts.push(p.radius ? (p.flag === 'lower' ? 'Radius above ' : p.flag ? 'Estimated radius ' : 'Radius ') +
        number(p.radius) + ' Earth radii' : 'Radius unknown')
      facts.push(p.axis ? 'Semimajor axis ' + number(p.axis) + ' AU' + estimate('axis') : 'Orbital scale unknown')
      facts.push(p.period ? 'Year ' + number(p.period) + ' days' + estimate('period') : 'Period unknown')
      if (p.e !== null) facts.push('Eccentricity ' + number(p.e))
    }
    if (selected) facts.push('Illustrative appearance')
    el('targetFacts').textContent = facts.join(' · ')
    el('archiveLink').href = 'https://exoplanetarchive.ipac.caltech.edu/overview/' + encodeURIComponent(host.id)
    const objects = el('exoObjects')
    objects.replaceChildren()
    const add = (item: AtlasNode) => {
      const a = item === host
        ? row(host.star, Number(host.color), host.name, 'Host star', '✦')
        : row(item.route, 0x93c8ed, item.name, item.period ? number(item.period) + ' days' +
          (item.estimated === 'period' ? ' · estimated' : '') : 'Period unknown',
          item.axis ? number(item.axis) + ' AU' : '—')
      if (selected === item) a.setAttribute('aria-current', 'page')
      objects.append(a)
    }
    add(host)
    host.worlds.forEach(add)
    el('orbitNote').textContent = 'Artist’s impressions. Sizes and orbital spacing are compressed. Orientations and phases are illustrative.' +
      (host.count > 1 ? ' Only the selected host and its planets are shown in this multiple-star system.' : '') +
      (host.worlds.some(p => p.estimated) ? ' Missing orbital values are estimated using Kepler’s third law.' : '') +
      (host.worlds.some(p => !p.axis || !p.period) ? ' Unknown orbits are shown as stationary markers.' : '')
    el('exoControls').hidden = !exo.rate
    playback()
  }

  function playback () {
    const speed = 2 ** el('exoRate').valueAsNumber
    el('exoSpeed').textContent = speed + '×'
    el('exoPause').textContent = solar.paused ? 'Play' : 'Pause'
    el('playbackRate').textContent = exo.rate ? number(exo.rate * speed) + ' Earth days per second' : ''
    return speed
  }

  function showPanel () {
    const solar = destination === home
    document.body.classList.toggle('atlas', !solar)
    document.body.classList.toggle('arriving', solar && level > local)
    el('solarPanel').hidden = !solar
    el('galaxyPanel').hidden = solar
    el('atlasHUD').hidden = solar
    labels.hidden = solar
    labels.replaceChildren()
    el('mainPanel').scrollTop = 0
    if (solar) return
    el('atlasCredits').hidden = false
    el('nearby').textContent = 'Nearby stars'
    el('galaxyList').hidden = !!destination
    el('exoPanel').hidden = !destination
    el('nearby').hidden = !!destination
    range.hidden = !!destination
    el('atlasBack').textContent = !destination ? 'Full galaxy' : selected ? '← System' : '← Milky Way'
    Placement.render(el('atlasPlacement'), Placement.system(destination, selected))
    if (destination) showSystem(destination)
    else {
      el('atlasType').textContent = 'Barred spiral galaxy'
      el('atlasName').textContent = 'Milky Way'
      el('atlasFacts').textContent = hosts.length.toLocaleString() + ' mapped hosts · ' + Exoplanets.reduce((n, h) => n + h[7].length, 0).toLocaleString() + ' exoplanets'
      results()
    }
  }

  function labelSet (entries: Label[]) {
    while (labels.childElementCount > entries.length) labels.lastElementChild!.remove()
    const w = renderer.domElement.clientWidth
    const placed: { left: number, top: number }[] = []
    entries.forEach(({ star, x, y, radius, left: labelX, top: labelY }, index) => {
      let button = labels.children[index] as HTMLButtonElement & { item?: AtlasNode, inSystem?: boolean }
      if (!button) {
        button = document.createElement('button')
        labels.append(button)
      }
      if (button.item !== star || button.inSystem !== !!destination) {
        button.inSystem = !!destination
        button.item = star
        button.className = star === home ? 'our-star' : star.collection ? 'collection' + (star === beyond.local ? ' local-group' : '') : star.member ? (star.id === 'mw' ? 'member home-galaxy' : 'member') :
          star.stellar ? 'survey-label kind-' + star.kind : star.blackHole ? 'black-hole' + (star.neighbors || star.proxy ? ' estimated' : '') : destination ? 'orbit-tag' : ''
        const color = star.collection && (star.color || star.basin?.color)
        if (color) {
          button.classList.add('flow-label')
          button.style.setProperty('--basin', color)
        }
        button.textContent = star.short || star.name
        button.disabled = false
        button.onclick = () => go(star === destination ? star.star : star.route)
        button.title = star.distance ? distance(star) + ' from the Sun' : star.name
      }
      button.classList.toggle('highlight', star === highlight)
      const width = Math.min(w - 12, (star.short || star.name).length * 6.7 + 22)
      const left = labelX ?? Math.max(4, Math.min(w - width - 4, x - width / 2))
      let top = labelY ?? y + (radius ?? 0) + 6
      if (destination) {
        while (placed.some(box => Math.abs(top - box.top) < 23 && Math.abs(left - box.left) < width)) top -= 24
        placed.push({ left, top })
      }
      button.style.width = width + 'px'
      button.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)'
      button.style.setProperty('--pin', Math.round(x - left) + 'px')
      button.style.setProperty('--pin-y', Math.round(y - top) + 'px')
    })
  }

  function draw (dt: number) {
    if (beyond.active) return beyond.draw(dt)
    lastFrame = performance.now()
    const t = journey ? Math.min(1, (lastFrame - journey.start) / journey.duration) : 1
    if (journey) {
      const u = journey.duration <= 500 ? zoomProgress(t) : t * t * (3 - 2 * t)
      level = THREE.MathUtils.lerp(journey.from, target, u)
      // Finish panning before narrowing the field around a distant target.
      anchor.lerpVectors(journey.point, focus.point, Math.min(1, u * 10))
      if (t === 1) {
        level = target
        journey = null
      }
    } else if (focus.point) anchor.copy(focus.point)

    document.body.classList.toggle('arriving', destination === home && level > local)
    const overlay = map && level > local
    if (overlay || !destination) {
      const span = Math.exp(Math.max(0, level))
      const view = map.draw(renderer, span, focus, highlight, THREE.MathUtils.smoothstep(level, local, -1), anchor)
      if (!view) return
      labelSet(!destination && level >= .4 ? view.labels : [])
      const unit = view.length.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ly'
      if (range.firstChild!.textContent !== unit) range.firstChild!.textContent = unit
      const bar = range.lastElementChild as HTMLElement
      bar.style.width = view.pixels + 'px'
      if (level >= 0) return
      renderer.autoClear = false
      renderer.clearDepth()
    }
    const pullback = Math.exp((level - local) * 1.34)
    const system = destination || departing
    if (system === home) {
      localCamera.copy(camera)
      localCamera.position.multiplyScalar(pullback)
      localCamera.near = .05 * pullback
      localCamera.far = 1000 * pullback
      localCamera.updateProjectionMatrix()
      sky.material.opacity = .8 / pullback
      renderer.render(scene, localCamera)
      sky.material.opacity = .8
    } else {
      const speed = solar.paused || document.hidden ? 0 : 2 ** el('exoRate').valueAsNumber
      const entries = exo.draw(renderer, dt, speed, pullback, instant)
      instant = false
      labelSet(entries)
    }
    renderer.autoClear = true
  }

  function pick (event?: Pointer) {
    if (!event || (destination && level > local)) return null
    const rect = renderer.domElement.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    if (beyond.active) return beyond.pick(x, y)
    if (!destination) return map.pick(x, y, 13)
    if (destination !== home) return exo.pick(x, y, rect.width, rect.height)
  }

  function activate (item: AtlasNode) {
    if (item?.centerSky) return item.centerSky()
    if (item?.component !== undefined) return beyond.track(item.component)
    if (item) go(item === destination ? item.star : item.route)
  }

  function zoom (factor: number, event?: Pointer) {
    if (beyond.active) return beyond.zoomBy(factor, event)
    if (!destination) {
      if (factor < 1 && target === full) {
        if (event && performance.now() - returnedAt < 220) return
        if (!journey) go(beyond.group)
        return
      }
      const now = performance.now()
      const hit = factor > 1 ? pick(event) : null
      if (hit?.blackHole) return activate(hit)
      if (hit && now - lastWheel > 480) focus = hit
      lastWheel = now
      const base = journey && journey.duration > 500 && factor > 1 ? Math.max(1, level) : target
      const next = Math.min(full, base - Math.log(factor) * 4.6)
      if (next < .6) return activate(focus)
      travel(next, 250)
    } else if (destination !== home) {
      const picked = factor > 1 && pick(event)
      if (picked) return activate(picked)
      const next = exo.zoom * factor
      if (next < .57) return go(selected ? destination.route : galaxy)
      if (!selected && next > 7) return activate(destination)
      exo.zoom = Math.min(next, selected ? 6 : 7)
    } else if (factor < 1) {
      go(galaxy)
    }
  }

  function back () {
    if (beyond.active) return beyond.back()
    if (!destination) go(home.route)
    else go(selected ? destination.route : galaxy)
  }

  Stellar.register(routes, galaxy, hosts, enter)
  galaxy.open = (route, animate) => openMap(animate)
  renderer.domElement.addEventListener('webglcontextrestored', () => { map?.invalidate(); beyond.invalidate() })
  el('homeStar').href = solarRoute.href
  el('atlasBack').onclick = () => {
    if (beyond.active) return beyond.back()
    if (destination) return back()
    focus = home
    map.reset()
    travel(full, 1300)
  }
  el('nearby').onclick = () => {
    if (beyond.active) return beyond.reset()
    focus = home
    map.reset()
    travel(Math.log(115), 1550)
  }
  el('atlasIn').onclick = () => zoom(destination ? 1.35 : 1.45)
  el('atlasOut').onclick = () => zoom(1 / (destination ? 1.35 : 1.45))
  search.oninput = () => { limit = 16; results() }
  el('moreStars').onclick = () => { limit += 32; results() }
  el('exoRate').oninput = playback
  el('exoPause').onclick = () => { togglePause(); playback() }
  labels.addEventListener('wheel', event => {
    event.preventDefault()
    const item = (event.target as HTMLElement & { item?: AtlasNode }).item
    if (event.deltaY < 0 && item) activate(item)
    else if (event.deltaY > 0) zoom(1 / 1.13, event)
  }, { passive: false })
  return {
    get active () { return destination !== home || level > local },
    get exploring () { return destination !== home },
    openSolar, draw, zoom, pick, activate, back,
    resize () { map?.invalidate(); beyond.invalidate() },
    toggle () {
      if (beyond.active) beyond.toggle()
      else if (destination && destination !== home) el('exoPause').click()
    },
    rotate (dx: number, dy: number) {
      if (beyond.active) beyond.rotate(dx, dy)
      else if (!destination) map.rotate(dx, dy)
      else if (destination !== home) exo.rotate(dx, dy)
    }
  }
}
