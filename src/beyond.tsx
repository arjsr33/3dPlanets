import { timeDescription, timeRates } from './playback.ts'
import { motion } from './motion.ts'
import { Fragment, useReducer, type CSSProperties, type ReactNode } from 'react'
import { render, Slot } from './ui.tsx'
import { atlas as atlasView, model, skyStatus } from './view.ts'
import { zoomProgress } from './pinch.ts'
import type { AtlasNode, Label, PlacedLabel, View, Sky, SkyModel, Pointer, Mark, XY, MapView } from './atlas.ts'
import type { Catalogues, HoleRow } from './datasets.ts'
import type { Route, Routes } from './routes.ts'
import { byId } from './dom.ts'
import * as THREE from 'three'
import { LocalGroup } from './local-group.ts'
import { Stellar } from './stellar.ts'
import { Surfaces } from './surfaces.ts'
import { registerDistantStars, createDistantView, starClass, surveySource } from './distant-stars.ts'
import { Virgo, createSuperclusterMap } from './virgo.ts'
import { CosmicWeb, createFlowMap } from './cosmic.ts'
import { Sloan, createSurveyMap } from './survey.ts'
import { Horizon, createHorizon } from './horizon.ts'
import { Placement } from './placement.ts'
import { createBlackHoleView } from './lensing.ts'

type Group = ReactNode[]

function content (items: Group) {
  return items.map((item, i) => <Fragment key={i}>{item}</Fragment>)
}

function Section ({ tag: Tag, className, items }: { tag: 'dl' | 'div', className: string, items: Group }) {
  return <Tag className={className}>{content(items)}</Tag>
}

function groupOf (parent: Group, tag: 'dl' | 'div', className: string) {
  const items: Group = []
  parent.push(<Section tag={tag} className={className} items={items} />)
  return items
}

function DataStatus ({ kind, retry }: { kind: 'horizon' | 'survey', retry: () => void }) {
  const text = skyStatus.useKey(kind)
  return <button type="button" className="deep-action" id={kind + 'Status'} hidden={!text}
    disabled={!text.includes('Retry')} onClick={retry}>{text}</button>
}

function Reading () {
  return <div className="sky-reading" id="skyReading">{skyStatus.useKey('reading')}</div>
}

type Result = { list: Group, hidden: boolean, count?: string }
type Query = (value: string, limit: number) => Result

function Search ({ initial, step, placeholder, query, first }: {
  initial: number, step: number, placeholder: string, query: Query, first: Result
}) {
  const [state, change] = useReducer((_: unknown, next: { text: string, limit: number, result: Result }) => next,
    { text: '', limit: initial, result: first })
  const update = (text: string, limit: number) => change({ text, limit, result: query(text, limit) })
  return <>
    <input id="regionSearch" type="search" placeholder={placeholder} aria-label={placeholder}
      value={state.text} onChange={e => update(e.currentTarget.value, initial)} />
    {state.result.count && <p className="deep-note">{state.result.count}</p>}
    <div className="region-list">{content(state.result.list)}</div>
    <button type="button" hidden={state.result.hidden} className="deep-action"
      onClick={() => update(state.text, state.limit + step)}>Show more</button>
  </>
}

type Marker = XY & { star: AtlasNode, radius: number }
interface Transition { start: number, from: View, to: View, ms: number }
interface Flyby { star: AtlasNode, image: HTMLElement, reverse: boolean, start: number }

// Angular neighbors are a visualization prior for missing depth, not evidence
// of physical association. Never chain an interpolated distance into another.
function locateBlackHoles (records: HoleRow[], sky: SkyModel) {
  const donors = records.filter((r): r is HoleRow & { pc: number, lb: [number, number] } => !!( r.host === 'mw' && r.grade && r.grade !== 'C' && r.pc && r.lb))
  const directions = new Map(donors.map(d => [d, sky.position(...d.lb, 1)]))
  return records.map(record => {
    const obj = { ...record, blackHole: true } as AtlasNode
    if (!obj.pc && obj.lb && obj.host === 'mw') {
      const v = sky.position(...obj.lb, 1)
      const neighbors = donors.map(d => {
        const chord = Math.hypot(...directions.get(d)!.map((x, i) => x - v[i]))
        const angle = 2 * Math.asin(Math.min(1, chord / 2)) * 180 / Math.PI
        return { d, angle, weight: 1 / Math.hypot(angle, .5) }
      }).sort((a, b) => a.angle - b.angle).slice(0, 5)
      if (neighbors.length) {
        const total = neighbors.reduce((s, n) => s + n.weight, 0)
        obj.pc = Math.round(neighbors.reduce((s, n) => s + n.d.pc * n.weight, 0) / total)
        obj.neighbors = neighbors.map(({ d }) => d.name)
        obj.contributors = neighbors.map(({ d, angle, weight }) => ({ name: d.name, pc: d.pc, angle, fraction: weight / total }))
        const sample = neighbors.map(n => n.d.pc)
        obj.spread = [Math.min(...sample), Math.max(...sample)]
      }
    }
    if (obj.image === 'sagittarius-a') {
      obj.distance = sky.centerDistance
      obj.position = [0, 0, 0]
    } else if (obj.lb && obj.pc) {
      obj.distance = obj.pc * 3.26156378
      obj.position = sky.position(...obj.lb, obj.distance)
    }
    return obj
  })
}


function createBeyond (routes: Routes, milkyWay: Route, begin: ()=>MapView, labelSet: (entries:Label[])=>void, go: (route:Route)=>void, reduced: { readonly matches: boolean }, sky: Sky, renderer: THREE.WebGLRenderer, catalogues: Catalogues) {
  const { BlackHoles, VirgoCatalog, StellarSurveys } = catalogues
  const members = LocalGroup.members()
  const mw = members[0]
  const records = locateBlackHoles(BlackHoles, Stellar)
  const sagittarius = records[0]
  const layer = byId('deepSky')
  const panel: Group = []
  let revision = 0
  function commitPanel () {
    render('deepPanel', <Fragment key={++revision}>{content(panel)}</Fragment>)
  }
  function searchList (placeholder: string, initial: number, step: number, query: Query) {
    panel.push(<Search placeholder={placeholder} initial={initial} step={step} query={query} first={query('', initial)} />)
  }
  const scale = byId('mapScale')
  const tracking = model({ index: -1 })
  const base = Surfaces.base + 'galaxies/'
  const group = routes.add(routes.root, 'Local Group', { open })
  const directory = routes.add(routes.root, 'Black holes', { open })
  mw.route = milkyWay
  for (const g of members) {
    g.point = new THREE.Vector3(...g.position)
    g.member = true
    if (g !== mw) g.route = routes.add(group, g.name, { open, target: g })
  }
  registerDistantStars(members, routes, open, StellarSurveys)
  for (const b of records) {
    if (b.position) b.point = new THREE.Vector3(...b.position)
    b.route = routes.add(directory, b.name, { open, target: b })
  }

  const v = new THREE.Vector3()
  const zero = new THREE.Vector3()
  const groupCenter = new THREE.Vector3(-785000, -1620000, 425000)
  const overview = { span: 4270000, center: groupCenter, tilt: 1.485, yaw: -1.283, fade: 1 }
  const local = { span: 158000, center: zero, tilt: .46, yaw: 0, fade: 1 }
  const atlas = Virgo.build(VirgoCatalog, Stellar, routes, open)
  const cosmos = createSuperclusterMap(atlas, group, overview, VirgoCatalog.field, layer)
  const web = CosmicWeb.build(catalogues.flows, Stellar, Virgo, routes, open)
  const flow = createFlowMap(web, catalogues.flows, atlas, cosmos)
  const universe = Sloan.build(catalogues.sloan, Stellar, routes, open, CosmicWeb.unit)
  const survey = createSurveyMap(universe, web, () => { dirty = true })
  let area = web.home
  let flows = true
  web.last = web.home
  web.home.last = flow.virgo
  const nuclei = new Map<AtlasNode, AtlasNode>()
  const centres = new Map(records.filter(b => b.kind === 'Galactic nucleus')
    .map(b => [b.image === 'm87' ? 'NGC4486' : b.name, b]))
  for (const g of atlas.galaxies) {
    const hole = centres.get(g.raw)
    if (hole) {
      g.nucleus = hole
      nuclei.set(hole, g)
    }
  }
  let neighborhood: AtlasNode | null, zoomFocus: AtlasNode | null, lastRegion = cosmos.local
  const smooth = THREE.MathUtils.smoothstep
  const mix = THREE.MathUtils.lerp
  const fmt = (n: number) => n.toLocaleString('en-US', { maximumSignificantDigits: 3 })
  const ly = (n: number) => n >= 1e9 ? fmt(n / 1e9) + ' Gly' : n >= 1e6 ? fmt(n / 1e6) + ' Mly' : fmt(n) + ' ly'
  let mode: string | null, selected: AtlasNode, origin: AtlasNode, map: MapView
  let transition: Transition | null, hover: AtlasNode | null, markers: Marker[] = [], dirty = false
  const { globe, sky: microwave } = Horizon.build(routes, open, new THREE.Vector3(0, 0, Stellar.centerDistance))
  const horizon = createHorizon(renderer, globe, microwave, { name: 'Cosmic web', route: universe.route,
    collection: true, color: '#98e7ff' } as AtlasNode, () => { dirty = true })
  let lastSurveyView: View, lastGlobeView: View
  let camera: View = { ...local }
  let zoom: number, panX: number, panY: number, photo: number, photoNode: HTMLElement, imageWidth: number, imageHeight: number
  let estimates = true
  let filter = 'Milky Way'
  let query = ''
  let maxRows = 20
  let region: AtlasNode[], outgoing: AtlasNode | null, lens: ReturnType<typeof createBlackHoleView>, modeled: boolean, paused = reduced.matches
  let zoomTarget: { z: number, x: number, y: number } | null, lastFrame = 0, departingHole = false
  const graphics = new Map<AtlasNode, HTMLElement>()
  let distant: ReturnType<typeof createDistantView>, frame: { photo: number, zoom: number, panX: number, panY: number }
  let flight: Flyby | null, dots: HTMLCanvasElement | null, matchesStars: AtlasNode[], speed: number
  let starsVisible = true
  const colors: Record<string, string> = { B: '#8de6ff', C: '#ffbf73', Y: '#fff4b3' }


  function node<K extends keyof HTMLElementTagNameMap> (tag: K, parent: HTMLElement, text?: string, cls?: string) {
    const el = document.createElement(tag)
    if (text) el.textContent = text
    if (cls) el.className = cls
    parent.append(el)
    return el
  }

  function link (parent: Group, title: string, url: string, cls?: string) {
    const external = !url.startsWith('#')
    parent.push(<a href={url} className={cls} target={external ? '_blank' : undefined}
      rel={external ? 'noopener' : undefined}>{title}</a>)
  }

  function action (parent: Group, title: string, fn: () => void, active?: boolean, className?: string) {
    parent.push(<button type="button" className={className} aria-pressed={active} onClick={fn}>{title}</button>)
  }

  function note (text: string) { panel.push(<p className="deep-note">{text}</p>) }
  function heading (type: string, name: string, detail: string) {
    atlasView.update({ type, name, facts: detail })
  }
  function row (parent: Group, item: AtlasNode, text: string, end: string) {
    let icon: ReactNode
    if (item.web || item.home || (item.basin && !item.cover)) {
      icon = <span className="flow-icon" style={{ color: item.color || item.basin.color }} />
    } else if (item.collection || item.member) {
      const target = item.cover || (item.collection ? mw : item)
      icon = target.region && !target.featured ? <span className="star-icon" /> :
        <img src={base + target.id + '-small.webp'} alt="" />
    } else if (item.stellar) {
      icon = <span className="star-icon" style={{ color: colors[item.kind] }} />
    } else {
      icon = <span className={'hole-icon' + (item.neighbors || item.proxy ? ' estimated' : '')} />
    }
    const enter = () => { hover = item; dirty = true }
    const leave = () => { hover = null; dirty = true }
    parent.push(<a href={item.route.href} className="atlas-row deep-row"
      onMouseEnter={enter} onFocus={enter} onMouseLeave={leave} onBlur={leave}>
      {icon}<span><b>{item.name}</b><small>{text}</small></span><span>{end}</span>
    </a>)
  }

  function move (to: View, ms: number) {
    transition = null
    if (ms && !reduced.matches) {
      const delta = to.yaw - camera.yaw
      const yaw = camera.yaw + Math.atan2(Math.sin(delta), Math.cos(delta))
      const now = performance.now()
      const start = ms <= 500 ? Math.max(now - 34, lastFrame) : now
      transition = { from: camera, to: { ...to, yaw }, start, ms }
    } else camera = { ...to }
    dirty = true
  }
  function leave () {
    mode = transition = hover = zoomTarget = flight = dots = null
    departingHole = false
    survey.suspend()
    atlasView.update({ deep: false, departing: false })
    render('deepPanel', null)
    layer.replaceChildren()
    panel.length = 0
    graphics.clear()
    markers = []
    document.body.classList.remove('deep-view')
    map?.invalidate()
  }
  function open (route: Route, animate: boolean) {
    departingHole = false
    zoomTarget = null
    const before = mode
    const old = before ? selected : mw
    const target = route.target as AtlasNode
    const returning = old?.stellar && route.target === old.galaxy
    const entering = target?.stellar && old === target.galaxy
    const fly = animate && !reduced.matches
    flight = dots = zoomFocus = null
    if (entering) frame = { photo, zoom, panX, panY }
    else if (!returning) frame = { photo: 0, zoom: 1, panX: 0, panY: 0 }
    outgoing = before === 'photo' && route === (old.region?.route || group) ? old : null
    map = begin()
    if (!before) camera = { ...local, ...map.angles }
    selected = target
    mode = route === group ? 'group' : route === directory ? 'holes' : route === atlas.route ? 'super' :
      selected.horizon ? 'horizon' : selected.web ? 'web' : selected.collection ? 'cluster' : selected.member ? 'photo' : selected.stellar ? 'stellar' : 'record'
    if (!(mode === 'web' && selected.survey)) survey.suspend()
    if (mode === 'web') {
      area = selected
      area.route.expand?.()
      if (area.survey) {
        survey.prepare(area)
        if (area.kind === 'void') survey.layers.voids = true
        if (area.kind === 'filament') survey.layers.filaments = true
        if (area === universe && (old?.survey || old === web)) {
          area.last = old
          survey.filter = old.kind === 'filament' || old.kind === 'void' ? old.kind : 'scl'
        }
      }
      if (area.survey) survey.load()
      if (before === 'super' && area === web.home) area.last = flow.virgo
      if (old?.basin === area || (area === web && old?.index && old.web)) area.last = old
      neighborhood = old?.basin === area ? old : null
    } else if (mode === 'super') {
      if (before === 'cluster' && !old.basin) lastRegion = old
      if (before === 'group') lastRegion = cosmos.local
      neighborhood = before === 'cluster' ? old : null
    } else neighborhood = mode === 'cluster' ? selected : selected?.region
    if (neighborhood?.basin) {
      area = neighborhood.basin
      neighborhood.route.expand?.()
      cosmos.prepare(neighborhood)
    }
    origin = old?.member && before === 'photo' ? old : mw
    if (mode === 'photo') origin = selected
    if (mode === 'stellar') origin = selected.galaxy
    if (mode === 'record') origin = nuclei.get(selected) || members.find(g => g.id === selected.host)!
    document.body.classList.add('deep-view')
    panel.length = 0
    layer.replaceChildren()
    graphics.clear()
    hover = null
    region = []
    markers = []
    Placement.render(byId('atlasPlacement'), Placement.cosmos(mode, selected))
    const hideScale = selected === microwave || mode === 'record' || mode === 'photo' || mode === 'stellar'
    const backName = mode === 'horizon' ? (selected === globe ? 'Cosmic web' : 'Universe') :
      mode === 'web' && area.survey ? (area === universe ? 'Nearby' : 'Cosmic web') :
      mode === 'web' ? (area === web ? 'Laniakea' : area === web.home ? 'Virgo' : 'Superclusters') :
      mode === 'super' ? 'Local Group' : mode === 'cluster' ? (selected.basin?.short || 'Supercluster') :
      mode === 'photo' ? (selected.region?.short || 'Local Group') :
        mode === 'record' || mode === 'stellar' ? (origin?.short || origin?.name || 'Black holes') : 'Milky Way'
    atlasView.update({ deep: true, departing: false, visible: true, exo: false, showScale: !hideScale, showNearby: true,
      back: '← ' + backName, nearby: mode === 'group' ? 'Clouds' : mode === 'holes' ? 'Reset map' : 'Fit view' })
    if (mode === 'horizon') {
      if (old === universe) lastSurveyView = { ...universe.view, tilt: camera.tilt, yaw: camera.yaw }
      if (old === globe) lastGlobeView = { ...globe.view, tilt: camera.tilt, yaw: camera.yaw }
      horizon.load(selected === globe)
      horizonPanel()
      const view = selected === globe && old === microwave && lastGlobeView ? lastGlobeView : selected.view
      move(view, animate ? (old?.horizon ? 850 : 2050) : 0)
    } else if (mode === 'web') {
      if (area.survey) cosmicPanel()
      else webPanel()
      const returning = old?.horizon && area === universe && lastSurveyView
      move(returning || area.view, animate ? (old?.horizon ? 2050 : 1650) : 0)
    } else if (mode === 'super' || mode === 'cluster') {
      const all = mode === 'super'
      regionPanel(all ? null : selected)
      move(all ? cosmos.overview : selected.view, animate ? 1650 : 0)
    } else if (mode === 'group') {
      heading('Galaxy group', 'Local Group', '8 galaxies to explore · Distances from the Sun')
      link(panel, 'Zoom out to Virgo Supercluster →', atlas.route.href, 'deep-action')
      for (const g of members) row(panel, g, g.alias, g === mw ? 'Home' : ly(g.distance))
      note('Select Clouds for a closer look at both Magellanic Clouds. Mly means million light-years.')
      link(panel, 'Explore black holes →', directory.href, 'deep-action')
      note('Drag to rotate. Scroll over a galaxy or select its name to fly in. Images are enlarged at this scale. Positions use the published sky directions and estimated distances.')
      link(panel, 'NASA HEASARC · Nearby Galaxy Catalog ↗', LocalGroup.catalog)
      move(overview, animate ? 1800 : 0)
    } else if (mode === 'stellar') {
      photo = frame.photo
      transition = null
      labelSet([])
      fit()
      distant ||= createDistantView(sky)
      distant.load(selected)
      stellarPanel()
      if (entering && fly) startFlight(selected, false)
    } else if (mode === 'photo') {
      photo = frame.photo
      galaxyPanel()
      fit()
      if (returning) {
        zoom = frame.zoom
        panX = frame.panX
        panY = frame.panY
        if (fly) startFlight(old, true)
      }
      if (before === 'record' && fly && old === selected.nucleus) {
        camera = { ...camera, center: selected.point }
        zoom = 4
        targetView(1, 0, 0)
      }
      const span = (selected.region?.distance || selected.distance) * selected.arcmin * Math.PI / 10800 * 1.35
      move({ ...camera, center: selected.point, span, fade: 0, outer: 0, web: 0, survey: 0 }, animate && !returning ? 1900 : 0)
    } else if (mode === 'holes') {
      holePanel()
      resetMap(animate)
    } else {
      recordPanel()
      fit()
      move({ ...camera, center: selected.point || camera.center, span: 8, fade: 0, outer: 0, web: 0, survey: 0 }, animate ? 1300 : 0)
    }
    commitPanel()
  }

  function groupCredit (region?: AtlasNode) {
    if (region?.sloan) {
      note('DR8 group membership follows the survey catalogue. Groups are shown near the selected supercluster by distance.')
      link(panel, 'Tempel et al. · SDSS DR8 groups ↗', 'https://arxiv.org/abs/1112.4648', 'deep-source')
      return
    }
    if (region) note('2MASS group ID (Nest) ' + region.nest + ' · ' + region.basin.short + ' flow basin')
    link(panel, 'Tully · 2MASS groups ↗', 'https://cdsarc.cds.unistra.fr/viz-bin/cat/J/AJ/149/171', 'deep-source')
    link(panel, 'NGC and IC names adapted from OpenNGC · Mattia Verga ↗', 'https://github.com/mattiaverga/OpenNGC', 'deep-source')
    link(panel, 'Cross-identifications · CC BY-SA 4.0 ↗', 'https://creativecommons.org/licenses/by-sa/4.0/', 'deep-source')
  }

  function horizonPanel () {
    const isSky = selected === microwave
    const settings = horizon.options
    const deg = Math.PI / 180
    heading(isSky ? 'Planck 2018 · Full sky' : 'Cosmic horizon', selected.name, isSky
      ? 'Temperature variations around 2.7255 K'
      : '92.4 billion light-years across today')
    panel.push(<DataStatus kind="horizon" retry={() => { horizon.load(!isSky); dirty = true }} />)
    if (isSky) {
      panel.push(<Reading />)
      note('Tap the map to center a direction. Drag to look around. Scroll or pinch to zoom. The circle samples Galactic longitude, latitude and temperature difference.')
      const tools = groupOf(panel, 'div', 'deep-actions')
      action(tools, 'Cold Spot', () => move({ ...microwave.view, yaw: 209 * deg, tilt: 147 * deg, skyZoom: 6 }, 1100))
      action(tools, 'Whole sky', () => move(microwave.view, 800))
    } else {
      const facts = groupOf(panel, 'dl', 'deep-facts')
      fact(facts, 'Age of the universe', '13.8 billion years')
      fact(facts, 'Particle horizon', ly(Horizon.radius))
      fact(facts, 'Last scattering', ly(Horizon.surface))
      link(panel, 'Explore the microwave sky →', microwave.route.href, 'deep-action')
      note('Drag to rotate. Zoom into the center to return to the cosmic web. The thin blue outline marks the limit of what could have reached us since the Big Bang.')
    }
    function Layers () {
      const [, refresh] = useReducer(n => n + 1, 0)
      function toggle (key: 'grid' | 'points' | 'cutaway', label: string) {
        return <label><input type="checkbox" data-layer={key} checked={settings[key]}
          disabled={key === 'points' && !settings.cutaway} onChange={e => {
            settings[key] = e.currentTarget.checked
            dirty = true
            refresh()
          }} /><span>{label}</span></label>
      }
      return <>
        <div className="web-layers">
          {!isSky && toggle('cutaway', 'Cutaway')}
          {!isSky && toggle('points', 'Quasars')}
          {toggle('grid', '30° grid')}
        </div>
        <div className="sky-key">
          <span>CMB temperature difference</span><div className="sky-ramp" />
          <div className="sky-ticks"><span>−{settings.range} µK</span><span>0</span><span>+{settings.range} µK</span></div>
          {isSky && <input type="range" min="75" max="375" step="25" value={settings.range}
            aria-label="Temperature color scale in microkelvin" onChange={e => {
              settings.range = e.currentTarget.valueAsNumber
              dirty = true
              refresh()
            }} />}
        </div>
      </>
    }
    panel.push(<Layers />)
    if (isSky) link(panel, 'Return to the observable universe →', globe.route.href, 'deep-action')
    link(panel, 'Zoom into the cosmic web →', universe.route.href, 'deep-action')
    if (isSky) {
      note('The full sky uses an equal-area Mollweide projection. The Cold Spot is an unusually cool region near ℓ 209°, b −57°. The reading samples the center. The regional average differs.')
      note('The map shows an estimate of the microwave background after foreground removal. Residual emission, especially near the Galactic plane, can affect readings. Readings interpolate samples stored in 3 µK steps and clipped near ±380 µK.')
      link(panel, 'The CMB Cold Spot ↗', 'https://academic.oup.com/mnras/article/390/3/913/1063443', 'deep-source')
    } else {
      note('This cutaway centers on our location. It shows our observable region, which may be only part of the universe. Distances are present-day comoving estimates. One Gly is a billion light-years.')
      note('The dots trace a sample of 125,000 quasars from Sloan DR16. Gaps reflect survey coverage. The inner Sloan map uses a different distance calibration.')
      link(panel, 'Sloan Digital Sky Survey · DR16Q ↗', 'https://www.sdss4.org/dr17/algorithms/qso_catalog', 'deep-source')
    }
    note('The microwave background is light that last scattered about 380,000 years after the Big Bang. False colors reveal tiny variations. One microkelvin is a millionth of a kelvin.')
    link(panel, 'ESA and the Planck Collaboration · SMICA ↗', 'https://irsa.ipac.caltech.edu/data/Planck/release_3/all-sky-maps/matrix_cmb.html', 'deep-source')
    link(panel, 'Sky data via CDS · CNRS/Unistra ↗', 'https://alasky.cds.unistra.fr/PLANCK/R3/CMB-smica-R3/properties', 'deep-source')
    link(panel, 'Resampled temperature data · ODbL 1.0 ↗', 'https://opendatacommons.org/licenses/odbl/1-0/', 'deep-source')
    link(panel, 'Download temperature samples ↗', Surfaces.base + 'planck-smica.bin?v=17', 'deep-source')
    link(panel, 'Astropy · Planck18 cosmology ↗', 'https://docs.astropy.org/en/stable/api/astropy.cosmology.realizations.Planck18.html', 'deep-source')
  }

  function cosmicPanel () {
    const whole = area === universe
    const extent = (n: number) => ly(n * CosmicWeb.unit)
    const count = (n: number) => n.toLocaleString('en-US')
    const kinds: Record<string, string> = { scl: 'SDSS supercluster', filament: 'Filament spine', void: 'Cosmic void' }
    heading(whole ? 'Sloan Digital Sky Survey' : kinds[area.kind], area.name,
      whole ? count(universe.galaxyCount) + ' galaxies · 3D survey volume' :
        (area.name !== area.label ? area.label + ' · ' : '') + ly(area.distance) + ' comoving distance')
    if (whole) link(panel, 'Zoom out to the observable universe →', globe.route.href, 'deep-action')
    else link(panel, 'Zoom out to the cosmic web →', universe.route.href, 'deep-action')
    panel.push(<DataStatus kind="survey" retry={() => { survey.load(); dirty = true }} />)
    panel.push(<div className="web-layers">
      {(['galaxies', 'filaments', 'voids'] as const).map(key => <label key={key}>
        <input type="checkbox" defaultChecked={survey.layers[key]}
          onChange={e => { survey.layers[key] = e.currentTarget.checked; dirty = true }} />
        <span>{key[0].toUpperCase() + key.slice(1)}</span>
      </label>)}
    </div>)
    panel.push(<label className="web-depth">
      <span>Thin slice</span>
      <input type="range" min="2" max="100" defaultValue={survey.thickness * 100} aria-label="Survey slice depth"
        onInput={e => { survey.thickness = e.currentTarget.valueAsNumber / 100; dirty = true }} />
      <span>Full depth</span>
    </label>)
    if (whole) {
      note('Zoom over a ring to explore. Drag to rotate the survey slice. Its edges mark the limits of the sample.')
      row(panel, web, 'Laniakea and five neighboring basins', 'Home')
      const tabs = groupOf(panel, 'div', 'deep-actions web-tabs')
      const sets = { scl: universe.clusters, filament: universe.byLength, void: universe.byRadius }
      const titles = { scl: 'Superclusters', filament: 'Filaments', void: 'Voids' }
      for (const key of Object.keys(sets) as (keyof typeof sets)[]) {
        const choose = () => {
          survey.filter = key
          zoomFocus = null
          area.last = sets[key][0]
          if (key === 'void') survey.layers.voids = true
          if (key === 'filament') survey.layers.filaments = true
          panel.length = 0
          cosmicPanel()
          commitPanel()
          dirty = true
        }
        tabs.push(<button type="button" aria-pressed={key === survey.filter} onClick={choose}
          style={{ '--layer': Sloan.colors[key] } as CSSProperties}>
          <strong>{count(sets[key].length)}</strong><span>{titles[key]}</span>
        </button>)
      }
      const kind = survey.filter
      searchList(kind === 'scl' ? 'Find a supercluster by name or SCl ID' : 'Find a ' + kind + ' by ID', 12, 20, (text, limit) => {
        const list: Group = []
        const key = Stellar.searchKey(text)
        const matches = sets[kind].filter(g => !key || (/^\d+$/.test(key) ? g.number === Number(key) : g.search.includes(key)))
        const hidden = matches.length <= limit
        if (!matches.length) list.push(<p className="deep-note">No matching {titles[kind].toLowerCase()}.</p>)
        for (const item of matches.slice(0, limit)) {
          const desc = kind === 'void' ? extent(item.radius) + ' sphere radius' : kind === 'filament' ?
            extent(item.length) + ' long' : (item.label === item.name ? '' : item.label + ' · ') + count(item.count) + ' galaxies'
          row(list, item, desc, ly(item.distance))
        }
        hover = key ? matches[0] : null
        if (hover) area.last = hover
        dirty = true
        return { list, hidden }
      })
    } else {
      if (area.kind === 'scl') {
        if (area.number === 61 || area.number === 24) note('This is one of the rich superclusters that form the Sloan Great Wall.')
        note(count(area.count) + ' catalogue galaxies' + (area.diameter ? ' · ' + extent(area.diameter) + ' diameter' : '') +
          (area.edge ? ' · Reaches the survey boundary' : ''))
        note('Nearby DR8 groups are selected by distance from this center. Their membership in the supercluster is uncertain.')
        for (const g of area.groups) {
          row(panel, g, g.count + ' galaxies', ly(g.distance))
        }
      } else if (area.kind === 'void') {
        note('The violet sphere marks the largest sphere found inside this void. Its radius is ' + extent(area.radius) +
          '. The full irregular void has the volume of a sphere with radius ' + extent(area.effective) + '.')
        if (area.edge) note('This void is near the survey edge. Its size may be underestimated.')
      } else {
        note('The highlighted spine is ' + extent(area.length) + ' long. The catalogue counts ' + area.count +
          ' galaxies within ' + extent(1) + ' of this path.')
      }
      note('Nearby superclusters')
      for (const neighbor of area.nearbyClusters) row(panel, neighbor, count(neighbor.count) + ' galaxies', ly(neighbor.distance))
    }
    note('Labels mark destinations at all depths. Blue threads trace galaxy concentrations. Violet circles show selected low-density regions from a shallower survey. A void can still contain galaxies.')
    note('Positions use comoving distances with H₀ = 75 km/s/Mpc. The catalogues use slightly different cosmologies. Mly and Gly mean million and billion light-years.')
    link(panel, 'Tempel et al. · Filament spines ↗', 'https://arxiv.org/abs/1308.2533', 'deep-source')
    link(panel, 'Douglass et al. · VoidFinder ↗', 'https://arxiv.org/abs/2202.01226', 'deep-source')
    link(panel, 'VAST · DR7 void catalogue ↗', 'https://zenodo.org/records/11043278', 'deep-source')
    link(panel, 'Liivamägi et al. · Superclusters ↗', 'https://arxiv.org/abs/1012.1989', 'deep-source')
    link(panel, 'Einasto et al. · Named regions ↗', 'https://arxiv.org/abs/1105.2124', 'deep-source')
    link(panel, 'Tempel et al. · Galaxy groups ↗', 'https://arxiv.org/abs/1112.4648', 'deep-source')
  }

  function webPanel () {
    const whole = area === web
    const basins = whole ? web.basins : [area]
    const groups = basins.flatMap(b => { b.route.expand?.(); return b.groups })
    const total = groups.reduce((n, g) => n + g.count, 0)
    const number = (n: number) => n.toLocaleString('en-US')
    heading(whole ? 'Large-scale structure' : 'Cosmicflows-4 · Flow basin', area.name,
      number(groups.length) + ' groups · ' + number(total) + ' selectable galaxies')
    if (whole) link(panel, 'Zoom out to the cosmic web →', universe.route.href, 'deep-action')
    else link(panel, 'Zoom out to nearby superclusters →', web.route.href, 'deep-action')
    panel.push(<label className="flow-toggle">
      <input type="checkbox" defaultChecked={flows} onChange={e => { flows = e.currentTarget.checked; dirty = true }} />
      <span>Show reconstructed flows</span>
    </label>)
    note(whole ? 'Zoom over a colored ring to enter a supercluster. Laniakea is home to the Milky Way.' :
      'Zoom over a ring to enter a group. Drag to rotate the map. Distances are measured from the Sun.')
    const destinations = whole ? [...basins] : area === web.home ? [flow.virgo, ...groups] : groups
    searchList(whole ? 'Find a supercluster, group or galaxy' : 'Find a group or galaxy', 20, 32, (text, limit) => {
      const list: Group = []
      const key = Stellar.searchKey(text)
      const found = key ? destinations.filter(g => (g.search || Stellar.searchKey(g.name)).includes(key)) : [...destinations]
      if (key && whole) {
        if ('virgosupercluster'.includes(key)) found.push(flow.virgo)
        found.push(...groups.filter(g => g.search.includes(key)))
      }
      let matches = found.length
      if (key) {
        for (const group of groups) {
          group.members.forEach(([pgc, raw], i) => {
            if (!Stellar.searchKey(Virgo.displayName(raw, pgc) + ' PGC ' + pgc).includes(key)) return
            matches++
            if (found.length >= limit) return
            group.route.expand?.()
            found.push(group.galaxies[i])
          })
        }
      }
      const count = key ? number(matches) + ' matching destinations' : whole ? 'Six nearby flow basins' : 'Groups and clusters'
      for (const item of found.slice(0, limit)) {
        const desc = item.web ? number(item.count) + ' groups' : item.home ? 'Local Group · Milky Way' :
          item.region ? item.region.name : (item.alias ? item.alias + ' · ' : '') + item.count + ' galaxies'
        row(list, item, desc, item.distance ? ly(item.distance) : item === web.home || item.home ? 'Home' : '→')
      }
      hover = key ? found[0] : null
      const hidden = matches <= limit
      dirty = true
      return { list, hidden, count }
    })
    note('Points trace 43,038 galaxies from the 2MASS Redshift Survey. Faint background points provide context. The survey misses many galaxies behind the Milky Way.')
    note('Curves follow reconstructed galaxy motions. Each color marks a region flowing toward the same attractor. Boundaries vary by model. Some reconstructions place Laniakea inside the larger Shapley basin.')
    note('Groups use a shared estimated distance and the nearest Cosmicflows-4 grid cell. The map uses H₀ = 75 km/s/Mpc. Mly and Gly mean million and billion light-years.')
    link(panel, 'Dupuy & Courtois · Cosmicflows-4 ↗', 'https://arxiv.org/abs/2305.02339', 'deep-source')
    link(panel, 'Valade et al. · Basin uncertainties ↗', 'https://www.nature.com/articles/s41550-024-02370-0', 'deep-source')
    groupCredit()
  }

  function regionPanel (region: AtlasNode | null) {
    const all = !region
    if (all) {
      heading('Local Supercluster', 'Virgo Supercluster', cosmos.regions.length + ' groups and clusters to explore')
      link(panel, 'Zoom out to Laniakea →', web.home.route.href, 'deep-action')
      note('Zoom over a ring to visit a group. Drag to rotate the map.')
    } else {
      const parent = region.basin?.route || atlas.route
      heading(region.name.endsWith('Cluster') || /^Abell /.test(region.name) ? 'Galaxy cluster' : 'Galaxy group', region.name,
        (region.alias ? region.alias + ' · ' : '') + ly(region.distance) + ' from the Sun' + (region.error ? ' · ±' + region.error + '%' : ''))
      link(panel, 'Zoom out to ' + parent.name + ' →', parent.href, 'deep-action')
    }
    searchList(all ? 'Find a group or galaxy' : region.sloan ? 'Find a DR8 galaxy by ID' : 'Find a galaxy by name or PGC', 24, 40, (text, limit) => {
      const list: Group = []
      const key = Stellar.searchKey(text)
      const found = all ? cosmos.regions.filter(g => Stellar.searchKey(g.name).includes(key)) : []
      if (!all || key) {
        if (all) found.push(...members.filter(g => Stellar.searchKey(g.name + g.alias).includes(key)))
        const items = all ? atlas.galaxies : region.galaxies
        found.push(...items.filter(g => g.search.includes(key)))
      }
      const count = key ? found.length + ' matching destinations' : all ? 'Groups and clusters' :
        found.length + ' catalogue galaxies · ' + region.featured.length + ' featured'
      for (const item of found.slice(0, limit)) {
        const desc = item.collection ? (item.galaxies || members).length + ' galaxies' :
          all ? (item.region?.name || 'Local Group') : item.alias
        row(list, item, desc, item.distance ? ly(item.distance) : 'Home')
      }
      const hidden = found.length <= limit
      hover = key && found.length ? found[0] : null
      dirty = true
      return { list, hidden, count }
    })
    note(all ? 'The Local Group sits near the edge of this flattened region. Virgo Cluster is its dense center. The map includes nearby structures such as Fornax. Smaller lights trace the galaxy distribution. Mly means million light-years.' :
      region.sloan ? 'Zoom over a galaxy or select its DR8 number to see a Sloan optical image.' :
      'Zoom over a galaxy or choose a name. Bright images are enlarged for visibility. Other members load a 2MASS infrared field on demand.')
    note('Map positions use measured sky directions and a shared distance for each group. Counts refer to this catalogue selection.')
    if ((region?.featured || atlas.galaxies).some(g => g.photos[0][4] === Virgo.legacy)) {
      link(panel, Virgo.legacy, 'https://www.legacysurvey.org/acknowledgment/', 'deep-source')
    }
    if (region?.basin) groupCredit(region)
    else link(panel, 'Kourkchi & Tully · Galaxy groups ↗', Virgo.catalog, 'deep-source')
    if (all) link(panel, 'NASA · The Local Supercluster ↗',
      'https://imagine.gsfc.nasa.gov/features/cosmic/local_supercluster_info.html', 'deep-source')
  }

  function surveyPanel (g: AtlasNode) {
    const state = g.searchState ||= { kind: '', text: '' }
    let limit = 6
    const types = { '': 'All', B: 'Binaries', C: 'Cepheids', Y: 'Supergiants' }
    function selectStars () {
      const q = Stellar.searchKey(state.text)
      matchesStars = g.stars.filter(s => (!state.kind || s.kind === state.kind) &&
        (!q || Stellar.searchKey(s.name + ' ' + starClass(s)).includes(q)))
      dirty = true
    }
    selectStars()
    function SurveyStars () {
      const [, refresh] = useReducer(n => n + 1, 0)
      function update () { limit = 6; selectStars(); refresh() }
      const list: Group = []
      for (const s of matchesStars.slice(0, limit)) {
        row(list, s, starClass(s), s.days ? fmt(s.days) + ' d' : s.spectral)
      }
      return <>
        <div className="deep-actions">{Object.entries(types).map(([kind, text]) =>
          (!kind || g.stars.some(s => s.kind === kind)) && <button key={kind} type="button" data-kind={kind}
            aria-pressed={kind === state.kind} onClick={() => { state.kind = kind; update() }}>{text}</button>)}</div>
        <input id="surveySearch" type="search" value={state.text} placeholder="Find a star or binary"
          aria-label="Find a star or binary" onChange={e => { state.text = e.currentTarget.value; update() }} />
        <p className="deep-note">{matchesStars.length !== g.stars.length && matchesStars.length + ' of '}
          {g.stars.length} selected stars and systems</p>
        <div className="survey-list">{content(list)}</div>
        <button type="button" className="deep-action" hidden={matchesStars.length <= limit}
          onClick={() => { limit += 24; refresh() }}>Show more</button>
      </>
    }
    panel.push(<SurveyStars />)
    note('Zoom over a marker or select a name. Markers show approximate sky positions within the survey fields. Individual depths are unknown.')
  }

  function plotStars (g: AtlasNode, x: number, y: number, width: number, height: number, w: number, h: number, mark: Mark) {
    dots ||= node('canvas', layer, '', 'survey-dots')
    dots.hidden = !starsVisible
    if (dots.hidden) return
    const density = Math.max(1, Math.min(2, devicePixelRatio))
    if (dots.width !== Math.round(w * density) || dots.height !== Math.round(h * density)) {
      dots.width = Math.round(w * density)
      dots.height = Math.round(h * density)
    }
    const ctx = dots.getContext('2d')!
    ctx.setTransform(density, 0, 0, density, 0, 0)
    ctx.clearRect(0, 0, w, h)
    // Keep individually selectable points at high zoom without obscuring
    // the image with hundreds of overlapping markers at galaxy scale.
    const cells = new Set<string>()
    const priority = ['B', 'C', 'Y'].map(kind => matchesStars.find(s => s.kind === kind))
    const ordered = [hover?.galaxy === g && hover, matchesStars[0], ...priority, ...matchesStars]
    for (const s of ordered) {
      if (!s) continue
      const [u, v] = s.pos[photo]
      const a = x + (u - .5) * width
      const b = y + (v - .5) * height
      if (a < 0 || a > w || b < 0 || b > h) continue
      const cell = Math.floor(a / 9) + ',' + Math.floor(b / 9)
      if (cells.has(cell)) continue
      cells.add(cell)
      mark(s, { x: a, y: b }, 7, 12)
      ctx.fillStyle = colors[s.kind]
      ctx.globalAlpha = .24
      ctx.beginPath()
      ctx.arc(a, b, s === hover ? 11 : 4, 0, 2 * Math.PI)
      ctx.fill()
      ctx.globalAlpha = .95
      ctx.beginPath()
      ctx.arc(a, b, s === hover ? 4 : 1.7, 0, 2 * Math.PI)
      ctx.fill()
    }
  }

  function track (index: number) {
    distant.track(index)
    targetView(1, 0, 0)
    tracking.update({ index })
  }
  function stellarPanel () {
    const s = selected
    heading(starClass(s), s.name, s.galaxy.name + ' · Host distance ' + ly(s.galaxy.distance))
    speed = 1
    tracking.update({ index: -1 })
    function StellarControls () {
      const { index } = tracking.use()
      const [, refresh] = useReducer(n => n + 1, 0)
      return <>
        {s.kind === 'B' && <div className="deep-actions">
          {['Pair', 'Star A', 'Star B'].map((title, i) =>
            <button type="button" key={title} onClick={() => track(i - 1)} aria-pressed={index === i - 1}>{title}</button>)}
        </div>}
        <div className="deep-actions">
          <button type="button" id="starPlayback" onClick={() => { paused = !paused; refresh() }}>
            {paused ? 'Play' : 'Pause'}
          </button>
          {s.days > 0 && <input type="range" aria-label="Stellar playback speed" aria-valuetext={timeDescription(speed)}
            min="1" max={timeRates.length - 1} value={timeRates.indexOf(speed)}
            onInput={e => { speed = timeRates[e.currentTarget.valueAsNumber]; refresh() }} />}
        </div>
        {s.days > 0 && <p className="deep-note">{timeDescription(speed)}</p>}
      </>
    }
    panel.push(<StellarControls />)
    const facts = groupOf(panel, 'dl', 'deep-facts')
    if (s.days) fact(facts, s.kind === 'B' ? 'Orbital period' : 'Pulsation period', s.days + ' days')
    if (s.spectral) fact(facts, 'Spectral type', s.spectral)
    if (s.mag != null) fact(facts, 'V magnitude', s.mag)
    fact(facts, 'Right ascension', s.ra.toFixed(5) + '°')
    fact(facts, 'Declination', s.dec.toFixed(5) + '°')
    if (s.survey === 'v1') note('Hubble used this Cepheid to establish that Andromeda lies beyond the Milky Way.')
    if (s.survey === 'mennickent') note('Observed toward NGC 6822. Foreground stars can also appear in this survey field.')
    if (s.survey === 'cb1') note('The orbit uses the published candidate model. Whether the two stars are in contact remains uncertain.')
    note('Drag to rotate. Scroll or pinch to zoom. ' + (s.kind === 'B' ? 'Zoom toward either star to follow it. ' : '') +
      'This simulation uses survey coordinates (J2000)' + (s.days ? ' and the reported period' : '') +
      '. Surface details, colors, apparent sizes and phase are illustrative.')
    if (s.kind === 'B' && s.survey !== 'cb1') note('The circular orbit, mass ratio and viewing angle are illustrative.')
    const [source, url] = surveySource(s)
    link(panel, source + ' ↗', url, 'deep-source')
    link(panel, 'Return to ' + s.galaxy.name, s.galaxy.route.href, 'deep-action')
  }

  function startFlight (star: AtlasNode, reverse: boolean) {
    const image = photoElement(star.galaxy, true)
    image.classList.add('expanded')
    flight = { star, reverse, image, start: performance.now() }
  }

  function drawFlyby (now: number, dt: number) {
    let t = 1
    if (flight) {
      const { start, reverse, star, image } = flight
      const u = smooth(now - start, 0, 1450)
      t = reverse ? 1 - u : u
      const { clientWidth: w, clientHeight: h } = renderer.domElement
      const [, , ratio, fit] = star.galaxy.photos[photo]
      const width = Math.min(w * (fit > 1 ? 1.26 : 1), Math.min(w, h) * fit)
      const [x, y] = star.pos[photo]
      const scale = width * frame.zoom * (1 + 6 * t * t)
      const focus = smooth(t, 0, .63)
      place(image, w / 2 + mix(frame.panX * width, (.5 - x) * scale, focus),
        h / 2 + mix(frame.panY * width, (.5 - y) * scale, focus) * ratio,
        scale, scale * ratio, 1 - smooth(t, .28, .76))
      if (u === 1) {
        flight = null
        if (reverse) { dirty = true; return false }
        image.remove()
        graphics.clear()
      }
    }
    distant.draw(renderer, dt, mode === 'stellar' ? zoom : 1, 1 + 48 * (1 - t) ** 3, paused || motion.read().frozen ? 0 : speed, reduced.matches)
    return true
  }


  function galaxyPanel () {
    const g = selected
    const [band, , , , credit, url, description, features] = g.photos[photo]
    panel.length = 0
    heading(g.type, g.name, g.alias + ' · ' + ly(g.distance) + ' from the Sun')
    const tabs = groupOf(panel, 'div', 'deep-actions')
    g.photos.forEach(([title], i) => action(tabs, title, () => {
      if (i === photo) return
      photo = i
      galaxyPanel()
      commitPanel()
      resetPhoto()
    }, photo === i))
    if (!g.region) {
      function MarkerToggle () {
        const [, refresh] = useReducer(n => n + 1, 0)
        return <button type="button" onClick={() => { starsVisible = !starsVisible; dirty = true; refresh() }}>
          {starsVisible ? 'Hide markers' : 'Show markers'}
        </button>
      }
      tabs.push(<MarkerToggle />)
      surveyPanel(g)
    } else {
      if (g.nucleus) row(panel, g.nucleus, 'Central black hole', fmt(g.nucleus.mass) + ' M☉')
      if (credit === Virgo.legacy) link(panel, credit, 'https://www.legacysurvey.org/acknowledgment/', 'deep-source')
      if (url === g.photos[photo][1]) {
        render('fieldStatus', 'Loading the survey field…')
        panel.push(<div className="deep-note" id="fieldStatus"><Slot name="fieldStatus" /></div>)
      }
    }
    note(description)
    if (features) {
      const targets = groupOf(panel, 'div', 'deep-actions')
      for (const [title, x, y, z] of features) action(targets, title, () => focusOn(x, y, z))
    }
    note('Scroll or pinch for detail. Drag to pan. These are color-mapped telescope images seen from Earth.')
    for (const b of records.filter(o => o.host === g.id)) row(panel, b, b.kind, b.mass ? fmt(b.mass) + ' M☉' : '→')
    const facts = groupOf(panel, 'dl', 'deep-facts')
    fact(facts, 'Galactic longitude', g.l.toFixed(3) + '°')
    fact(facts, 'Galactic latitude', g.b.toFixed(3) + '°')
    if (g.region) {
      fact(facts, 'Right ascension', g.ra.toFixed(4) + '°')
      fact(facts, 'Declination', g.dec.toFixed(4) + '°')
      if (g.region.sloan) fact(facts, 'DR8 catalogue ID', g.number)
      else fact(facts, 'PGC number', g.pgc)
      if (g.mag != null) fact(facts, g.region.sloan ? 'r magnitude' : g.region.basin ? 'K magnitude' : 'B magnitude', g.mag)
      fact(facts, 'Map distance', ly(g.region.distance))
      note(g.region.sloan ? 'The image uses the observed sky position. The 3D map uses the group’s comoving distance.' :
        g.error ? 'Individual distance uncertainty ±' + g.error + '%. The map uses the group distance.' :
        'The distance shown is the group estimate. This catalogue gives no separate distance for the galaxy.')
      link(panel, 'Return to ' + g.region.name, g.region.route.href, 'deep-action')
      if (g.region.basin) groupCredit(g.region)
      else link(panel, 'Kourkchi & Tully · Catalogue ↗', Virgo.catalog, 'deep-source')
    } else fact(facts, 'Optical diameter', fmt(g.arcmin) + '′')
    const credits = groupOf(panel, 'div', 'deep-note')
    link(credits, band + ' ↗', url)
    if (credit !== Virgo.legacy) credits.push(<p>{credit}</p>)
    if (g.region?.sloan) link(credits, 'SDSS · Image credits and licence ↗', 'https://sdss.org/collaboration/image-use-policy/')
    if (credit === Virgo.legacy || credit.startsWith('ESO') || url.includes('esahubble.org')) link(credits, 'CC BY 4.0 · Resized and edge-faded', 'https://creativecommons.org/licenses/by/4.0/')
    if (g.region?.basin) link(panel, g.region.basin.name + ' →', g.region.basin.route.href, 'deep-action')
    else if (g.region) link(panel, 'Virgo Supercluster →', atlas.route.href, 'deep-action')
    else link(panel, 'View all galaxies →', group.href, 'deep-action')
  }

  function fact (parent: Group, key: string, value: string | number) {
    parent.push(<><dt>{key}</dt><dd>{String(value)}</dd></>)
  }

  const sources = Placement.blackHoleSources
  function category (b: AtlasNode) {
    if (b.kind === 'Merger') return 'Mergers'
    if (b.kind === 'Candidate' || b.grade === 'C') return 'Candidates'
    if (b.host === 'mw') return 'Milky Way'
    return 'Other galaxies'
  }
  function status (b: AtlasNode) {
    if (b.kind === 'Merger') return 'Merger event'
    if (b.grade) return { A: 'Dynamical BH', B: 'Likely BH', C: 'Candidate' }[b.grade] ?? b.kind
    return b.kind
  }
  function sourceLine (b: AtlasNode) {
    if (b.kind === 'Merger') return b.source + ' · Merger'
    const loc = b.neighbors ? 'Estimated' : b.proxy ? 'Host' : ''
    return status(b) + (b.distance ? ' · ' + (loc ? loc + ' ' : '') + ly(b.distance) : '')
  }
  function matches (b: AtlasNode) {
    if (!estimates && (b.neighbors || b.proxy)) return false
    if (query) return [b.name, b.code].some(x => x && Stellar.searchKey(x).includes(Stellar.searchKey(query)))
    return filter === 'All' || category(b) === filter
  }
  function holePanel () {
    heading('Observational catalogues', 'Black holes', 'Systems, candidates and merger events')
    function BlackHoles () {
      const [, refresh] = useReducer(n => n + 1, 0)
      const rows = records.filter(matches)
      const list: Group = []
      const change = () => {
        maxRows = 20
        hover = null
        resetMap(true)
        refresh()
      }
      for (const b of rows.slice(0, maxRows)) row(list, b, sourceLine(b), b.mass ? fmt(b.mass) + ' M☉' : '→')
      const placeholder = 'Search all names or event IDs'
      return <>
        <input id="holeSearch" type="search" placeholder={placeholder} aria-label={placeholder}
          value={query} onChange={e => { query = e.currentTarget.value; change() }} />
        <div className="deep-actions">
          {['Milky Way', 'Other galaxies', 'Candidates', 'Mergers', 'All'].map(name =>
            <button key={name} type="button" aria-pressed={!query && name === filter}
              onClick={() => { filter = name; query = ''; change() }}>{name}</button>)}
        </div>
        <label className="depth-toggle"><input type="checkbox" checked={estimates}
          onChange={e => { estimates = e.currentTarget.checked; change() }} /> Include estimated positions</label>
        <div className="deep-note">{rows.length} {rows.length === 1 ? 'result' : 'results'} · {rows.filter(o => o.point).length} with map positions</div>
        <div>{content(list)}</div>
        <button className="deep-action" type="button" hidden={rows.length <= maxRows}
          onClick={() => { maxRows += 30; refresh() }}>Show more</button>
      </>
    }
    panel.push(<BlackHoles />)
    note('Amber markers use an assumed host distance or an estimate from five nearby sightlines. Violet marks catalogue distances. A shared sky direction does not establish physical proximity.')
    note('December 2026 selection. Active nuclei and binaries can have multiple measurements. Merger events are listed separately and may involve neutron stars.')
  }

  function recordPanel () {
    const b = selected
    const event = b.kind === 'Merger'
    const satellite = nuclei.get(b) || members.find(g => g.id === b.host)
    const host = satellite?.name || b.host
    const title = b.image ? 'Supermassive black hole' : status(b)
    heading(title, b.name, [host, b.image ? 'Radio observation & disk model' : b.source].filter(Boolean).join(' · '))
    const controls = b.mass && !event
    if (controls) panel.push(<DiskControls />)
    const facts = groupOf(panel, 'dl', 'deep-facts')
    const mass = (n: number) => fmt(n) + ' M☉'
    if (event) {
      if (b.m1) fact(facts, 'Primary', mass(b.m1))
      if (b.m2) fact(facts, 'Secondary', mass(b.m2))
      if (b.dl) fact(facts, 'Luminosity distance', fmt(b.dl) + ' Mpc')
      if (b.z) fact(facts, 'Redshift', fmt(b.z))
    }
    if (b.mass) fact(facts, event ? 'Remnant mass' : 'Mass estimate', mass(b.mass))
    if (b.distance) fact(facts, b.neighbors ? 'Estimated depth' : b.proxy ? 'Host distance' : 'Distance', ly(b.distance))
    if (b.err) fact(facts, 'Distance error', '±' + ly(b.err * 3.26156))
    if (b.days) fact(facts, 'Orbital period', fmt(b.days) + ' days')
    if (b.lb) fact(facts, 'Galactic l, b', b.lb.map(n => n.toFixed(3) + '°').join(', '))
    if (b.mass && !event) fact(facts, 'Schwarzschild radius', fmt(2.95325 * b.mass) + ' km')
    if (b.neighbors) {
      note('Estimated position along the measured sightline. Depth uses five nearby X-ray binaries weighted by inverse angular separation. Their distance range is ' +
        b.spread.map(n => ly(n * 3.26156)).join(' to ') + '. This is a visualization estimate, not a measured distance.')
      note(b.neighbors.join(' · '))
    } else if (b.proxy) note('The sky direction is measured. Depth is approximated by the distance to the host galaxy.')
    if (event) {
      note('Gravitational-wave detection. A merger can include neutron stars. Masses are source-frame estimates when available. This record has no single sky position in the event summary.')
      link(panel, 'GWOSC event data ↗', 'https://gwosc.org/eventapi/html/' + b.source + '/' + b.name + '/v' + b.version + '/')
    } else {
      if (b.image) {
        note(b === sagittarius ? 'At the Milky Way’s center, Sagittarius A* weighs about four million Suns. The dark shadow is framed by radio emission from hot gas bent by gravity.' :
          'The supermassive black hole in Messier 87 was the first imaged by the Event Horizon Telescope. The brighter arc comes from fast-moving plasma.')
        note('The comparison image is the EHT Collaboration’s radio reconstruction. The bright ring lies outside the event horizon.')
        link(panel, 'EHT observation ↗', 'https://www.eso.org/public/images/' + (b === sagittarius ? 'eso2208-eht-mwa/' : 'eso1907a/'))
        link(panel, 'CC BY 4.0 · Resized', 'https://creativecommons.org/licenses/by/4.0/', 'deep-source')
      } else {
        if (b.source === 'Gaia DR4') note('Gaia astrometry · ' + (b.kind === 'Candidate' ? 'Candidate' : 'High-confidence binary') + '. Distance from inverse bias-corrected parallax. Source ' + b.code + '.')
        if (b.code && b.source !== 'Gaia DR4') note('Also catalogued as ' + b.code)
        if (b.kind === 'Candidate') note('The compact object’s identity remains uncertain.')
        link(panel, b.source + ' ↗', sources[b.source])
      }
      if (b.sesame) link(panel, 'CDS host coordinates ↗', 'https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?' + encodeURIComponent(b.sesame), 'deep-source')
      if (b.grade || b.neighbors) link(panel, 'Olivera-Nieto et al. · X-ray binaries ↗', sources.XRB, 'deep-source')
      if (b.name === 'Cygnus X-1') link(panel, 'Miller-Jones et al. ↗', 'https://arxiv.org/abs/2102.09091', 'deep-source')
      if (b.name === 'OGLE-2011-BLG-0462') link(panel, 'Sahu et al. ↗', 'https://arxiv.org/abs/2503.07820', 'deep-source')
      if (b.mass) note('Radius assumes a non-rotating black hole of the quoted mass. M☉ is the mass of the Sun.')
    }
    if (satellite) link(panel, 'Explore ' + satellite.name + ' →', satellite.route.href, 'deep-action')
    if (b.point) action(panel, 'Locate on map', () => { query = b.name; go(directory) }, undefined, 'deep-action')
    if (b.image) {
      const image = node('img', layer, '', 'eht-image')
      photoNode = image
      image.alt = b.name + ' · EHT Collaboration'
      image.src = base + b.image + '.webp'
    } else {
      photoNode = node('div', layer, '', 'hole-diagram')
      if (b.mass && !event) {
        node('div', photoNode, '', 'horizon')
        node('div', photoNode, fmt(5.9065 * b.mass) + ' km', 'diameter')
        node('span', photoNode, 'Non-rotating horizon · diameter')
      } else {
        node('strong', photoNode, event ? 'Binary merger' : 'Mass unavailable')
        for (const [key, n] of [['Primary', b.m1], ['Secondary', b.m2], ['Remnant', b.mass]] as const) {
          if (!n) continue
          node('p', photoNode, key + ' · ' + mass(n))
          node('div', photoNode, '', 'mass-bar').style.width = (n / Math.max(b.m1 || 0, b.mass || 0, n) * 100) + '%'
        }
        if (!b.m1 && !b.mass) node('p', photoNode, 'No mass estimate in this catalogue')
      }
    }
    function display (model: boolean) {
      modeled = model
      photoNode.hidden = model
      if (model && !lens) lens = createBlackHoleView()
      fit()
    }
    function DiskControls () {
      const [, refresh] = useReducer(n => n + 1, 0)
      return <>
        <div className="deep-actions">
          <button type="button" aria-pressed={modeled} onClick={() => { display(true); refresh() }}>Disk simulation</button>
          <button type="button" aria-pressed={!modeled} onClick={() => { display(false); refresh() }}>
            {b.image ? 'EHT image' : 'Size diagram'}
          </button>
          {modeled && <button type="button" id="diskPlayback" onClick={() => { paused = !paused; refresh() }}>
            {paused ? 'Play' : 'Pause'}
          </button>}
        </div>
        {modeled && <div className="deep-note">
          Drag to change the viewing angle. Scroll or pinch to zoom. This simulation traces light around a non-rotating black hole. The thin disk, colors and motion are illustrative.
          <a href="https://science.nasa.gov/svs/black-hole-with-accretion-disk-visualization/" className="deep-source" target="_blank" rel="noopener">NASA · Light bending and beaming ↗</a>
        </div>}
      </>
    }
    if (controls) display(!!b.image || (b.grade === 'A' && b.kind === 'X-ray binary'))
    else modeled = false
  }

  function resetMap (animate: boolean) {
    region = records.filter(b => matches(b) && b.point)
    const furthest = Math.max(0, ...region.map(b => b.distance))
    const single = region.length === 1 ? region[0] : null
    move(single ? { ...local, center: single.point, span: single.host === 'mw' ? 18000 : Math.max(100000, furthest * .08) }
      : { ...local, span: filter === 'Milky Way' && !query ? local.span : Math.max(local.span, furthest * 2.6) }, animate ? 1000 : 0)
  }

  function photoElement (g: AtlasNode, large: boolean) {
    const id = large ? g.photos[photo][1] : g.id
    const cached = graphics.get(g)
    const reuse = cached instanceof HTMLImageElement && cached.dataset.id === id
    const image = reuse ? cached : node('img', layer, '', 'galaxy-image')
    if (!reuse) {
      cached?.remove()
      image.alt = g.name
      image.onload = () => image.classList.add('loaded')
      if (id.startsWith('https://')) {
        image.dataset.full = 'true'
        image.onload = () => {
          image.classList.add('loaded')
          if (image.isConnected && g === selected) render('fieldStatus', null)
        }
        image.onerror = () => {
          if (!image.isConnected || g !== selected) return
          const retry = () => {
            render('fieldStatus', 'Loading the survey field…')
            image.src = id
          }
          render('fieldStatus', <>The survey did not respond. <button type="button" onClick={retry}>Retry</button></>)
        }
        image.src = id
      } else image.src = base + id + '-small.webp'
      image.dataset.id = id
      graphics.set(g, image)
    }
    if (large && !image.dataset.full) {
      image.dataset.full = 'true'
      const full = new Image()
      full.onload = () => { image.src = full.src }
      full.onerror = () => { delete image.dataset.full }
      full.src = base + id + '.webp'
    }
    return image
  }

  function fit () {
    zoomTarget = null
    zoom = 1
    lens?.reset()
    panX = panY = 0
    if (mode === 'photo') photoNode = photoElement(selected, true)
    dirty = true
  }
  function resetPhoto () {
    fit()
    transition = null
    camera = { ...camera, center: selected.point, fade: 0 }
  }
  function focusOn (x: number, y: number, factor: number) {
    targetView(factor, (.5 - x) * factor, (.5 - y) * factor)
  }

  function targetView (z: number, x: number, y: number) {
    const limit = mode === 'record' && modeled ? Math.max(0, (z - 1) * .5) : .47 * z
    zoomTarget = { z, x: THREE.MathUtils.clamp(x, -limit, limit), y: THREE.MathUtils.clamp(y, -limit, limit) }
    dirty = true
  }

  function smoothZoom (now: number) {
    if (zoomTarget) {
      const t = reduced.matches ? 1 : 1 - Math.exp(-Math.min(64, now - lastFrame) * .019)
      const { z, x, y } = zoomTarget
      zoom = mix(zoom, z, t)
      panX = mix(panX, x, t)
      panY = mix(panY, y, t)
      if (Math.abs(z - zoom) + Math.abs(x - panX) + Math.abs(y - panY) < .0005) {
        zoom = z
        panX = x
        panY = y
        zoomTarget = null
      }
      dirty = true
    }
    lastFrame = now
  }
  function place (element: HTMLElement, x: number, y: number, width: number, height: number, opacity: number) {
    const style = element.style
    style.opacity = String(opacity)
    style.width = width + 'px'
    style.height = height + 'px'
    style.transform = 'translate3d(' + (x - width / 2) + 'px,' + (y - height / 2) + 'px,0)'
  }

  function project (lens: THREE.PerspectiveCamera, w: number, h: number, depth: number) {
    const short = Math.min(w, h)
    const entries: PlacedLabel[] = []
    const isRecord = mode === 'record'
    const isPhoto = mode === 'photo'
    const isGroup = mode === 'group' || mode === 'leaving'
    const outer = camera.outer || 0
    const isCluster = mode === 'cluster'
    const isSuper = mode === 'super'
    const isWeb = mode === 'web'
    const isHorizon = mode === 'horizon'
    if ((camera.horizon ?? 0) > 0) horizon.draw(renderer, lens, camera, depth, w, h)
    if ((camera.web ?? 0) > 0) flow.draw(renderer, lens, camera, flows)
    if ((camera.survey ?? 0) > 0 && camera.span < 19e9) survey.draw(renderer, lens, camera)
    const inLocal = isGroup || (isSuper && !neighborhood && outer < 1)
    const { span, fade } = camera
    markers = []
    const xy = (obj: { point: THREE.Vector3 }) => {
      v.copy(obj.point).project(lens)
      if (Math.abs(v.z) > 1 || Math.abs(v.x) > 1.3 || Math.abs(v.y) > 1.3) return
      return { x: (v.x + 1) * w / 2, y: (1 - v.y) * h / 2 }
    }
    const inFrame = (x: number, y: number) => y > 46 && y < h - 65 && x > 5 && x < w - 5
    function mark (star: AtlasNode, at: XY|undefined, radius: number, pad: number) {
      if (!at || !inFrame(at.x, at.y)) return
      const { x, y } = at
      markers.push({ star, x, y, radius })
      const limit = isPhoto && zoom < 2 ? (short < 500 ? 4 : 7) : (short < 500 ? 7 : 12)
      if (entries.length >= limit) return
      const width = (star.short || star.name).length * 6.7 + 22
      const left = Math.max(5, Math.min(w - width - 5, x - width / 2))
      for (const top of [y + pad, y - pad - 25]) {
        if (top < 46 || top > h - 91) continue
        if (entries.some(b => (Math.abs(b.top - top) < 29 && b.left < left + width + 5 && b.right + 5 > left) ||
          (isSuper && b.x > left - 8 && b.x < left + width + 8 && Math.abs(b.y - top - 12) < 21) ||
          Math.hypot(x - b.x, y - b.y) < 21 || (x > b.left - 8 && x < b.right + 8 && Math.abs(y - b.top - 12) < 21))) continue
        entries.push({ star, x, y, left, right: left + width, top })
        return
      }
    }
    if (isRecord || isPhoto) {
      const ratio = isPhoto ? selected.photos[photo][2] : selected === sagittarius ? 1 : .5825
      const fit = isPhoto ? selected.photos[photo][3] : selected === sagittarius ? .88 : 1.24
      imageWidth = Math.min(w * (fit > 1 ? 1.26 : 1), short * fit)
      imageHeight = imageWidth * ratio
      if (isRecord && !selected.image) {
        photoNode.style.opacity = String(1 - fade)
        photoNode.style.transform = 'translate(-50%, -50%) scale(' + (zoom * (1 - .75 * fade)) + ')'
      } else if (isRecord) {
        place(photoNode, w / 2 + panX * imageWidth, h / 2 + panY * imageHeight,
          imageWidth * zoom * (1 - fade), imageHeight * zoom * (1 - fade), 1 - fade)
      }
    }
    if (isHorizon || isWeb || isSuper || isCluster || isGroup || (isPhoto && neighborhood)) {
      cosmos.draw(w, h, camera, neighborhood, hover, xy, mark, (star, at, radius) => {
        if (inFrame(at.x, at.y)) markers.push({ star, ...at, radius })
      }, isSuper || isCluster, (ctx, pin) => {
        if (isHorizon && selected === globe) horizon.pins(ctx, camera, w, h, depth, mark)
        if ((camera.survey ?? 0) > 0 && area.survey && camera.span < 10e9) survey.pins(ctx, camera, lens, depth, short, area, hover, xy, mark, pin, isWeb)
        if ((camera.web ?? 0) > 0 && !area.survey) flow.pins(ctx, camera, area, hover, xy, mark, pin, isWeb)
      })
    }
    if (inLocal || isCluster || ((isSuper || isWeb) && neighborhood) || isPhoto) {
      const intro = neighborhood ? 1 - outer : smooth(span, 158000, 420000) * (1 - outer)
      const atHome = xy(mw)
      const away = smooth(span, 450000, 1300000)
      if (inLocal && intro > .02) {
        const size = 170 * Math.min(1.2, short / 700)
        const homeImage = photoElement(mw, false)
        if (atHome) {
          place(homeImage, atHome.x, atHome.y, size, size, away * (1 - outer))
          if (isGroup && outer < .5) mark(mw, atHome, Math.max(short * 50000 / span, size * .35), Math.max(size * .33, short * 48000 / span))
        } else homeImage.style.opacity = '0'
      }
      const visible = neighborhood ? [...neighborhood.featured] : members.slice(1)
      const target = isPhoto ? selected : outgoing
      if (target && !visible.includes(target)) visible.push(target)
      for (const g of visible) {
        const returning = outgoing === g && (fade < 1 || (g.region && !g.featured))
        const large = (isPhoto && selected === g) || returning
        const image = photoElement(g, large)
        const at = xy(g)
        const cloud = g.id === 'lmc' || g.id === 'smc'
        const visibility = intro * fade * (cloud && g !== hover ? 1 - away : 1)
        if (!at || (!large && !visibility)) { image.style.opacity = '0'; continue }
        const ratio = g.photos[large ? photo : 0][2]
        const natural = g.size * Math.min(1.3, short / 760) * (g === hover ? 1.15 : 1) * (1 - outer)
        const size = Math.max(natural, short * (g.region?.distance || g.distance) * g.arcmin * Math.PI / 10800 / span)
        const detail = large ? 1 - fade : 0
        const width = large ? mix(natural, imageWidth * zoom, detail) : size
        const x = at.x + (large ? panX * imageWidth * detail : 0)
        const y = at.y + (large ? panY * imageHeight * detail : 0)
        place(image, x, y, width, width * ratio, large ? (g.region && !g.featured ? detail : 1) : visibility)
        image.classList.toggle('expanded', detail > .5)
        if (large && isPhoto && g.stars && detail > .94) plotStars(g, x, y, width, width * ratio, w, h, mark)
        if ((isGroup || isCluster) && outer < .5 && visibility > .07 && !returning) {
          const radius = Math.max(14, width * (g.id === 'm31' ? .25 : .28))
          mark(g, at, radius, Math.max(18, radius * (g.id === 'm31' ? .56 : .79)))
        }
      }
    }
    if (mode === 'holes') {
      const list = hover && region.includes(hover) ? [hover, ...region.filter(b => b !== hover)] : region
      for (const b of list) {
        let dot = graphics.get(b)
        const at = xy(b)
        if (!at) continue
        if (!dot) {
          dot = node('i', layer, '', 'bh-dot' + (b.neighbors || b.proxy ? ' estimated' : ''))
          graphics.set(b, dot)
        }
        dot.hidden = false
        dot.style.transform = 'translate(' + (at.x - 3) + 'px,' + (at.y - 3) + 'px)'
        mark(b, at, 10, 15)
      }
    }
    if (mode === 'group' || mode === 'holes' || isSuper || isWeb || isCluster || isHorizon) {
      const scaleUnit = 10 ** Math.floor(Math.log10(span * .17))
      const length = [5, 2, 1].find(k => scaleUnit * k < span * .23)! * scaleUnit
      scale.firstChild!.textContent = ly(length)
      const bar = scale.lastElementChild as HTMLElement
      bar.style.width = short * length / span + 'px'
    }
    labelSet(entries)
  }

  function draw (dt: number) {
    const now = performance.now()
    smoothZoom(now)
    if (flight || mode === 'stellar') {
      if (drawFlyby(now, dt)) return
    }
    const disk = mode === 'record' && modeled
    const moving = disk && !paused && !motion.read().frozen && !document.hidden
    if (!dirty && !transition) {
      if (disk) lens.draw(renderer, zoom, 1, moving, false, panX, panY)
      return
    }
    dirty = false
    if (transition) {
      const { start, from, to, ms } = transition
      const u = ms <= 500 ? zoomProgress((now - start) / ms) : smooth(now - start, 0, ms)
      const span = Math.exp(mix(Math.log(from.span), Math.log(to.span), u))
      // Interpolate the pivot in distance, so the destination stays inside
      // the narrowing field of view while magnification changes exponentially.
      const f = from.span === to.span ? u : (span - from.span) / (to.span - from.span)
      camera = { span, basin: to.basin || from.basin, emphasis: mix(from.emphasis || 0, to.emphasis || 0, u),
        horizon: mix(from.horizon || 0, to.horizon || 0, u),
        skyMap: mix(from.skyMap || 0, to.skyMap || 0, u),
        skyZoom: mix(from.skyZoom || 1, to.skyZoom || 1, u),
        survey: mix(from.survey || 0, to.survey || 0, u),
        web: mix(from.web || 0, to.web || 0, u), outer: mix(from.outer || 0, to.outer || 0, u),
        center: from.center.clone().lerp(to.center, f), tilt: mix(from.tilt, to.tilt, u),
        yaw: mix(from.yaw, to.yaw, u), fade: mix(from.fade, to.fade, u) }
      if (u === 1) { transition = null; camera = { ...to } }
    }
    if ((mode === 'leaving' || departingHole) && !transition) { leave(); return }
    if (mode === 'holes') for (const dot of graphics.values()) dot.hidden = true
    if (!disk || camera.fade > 0) map.draw(renderer, camera.span, null, null, 1, zero, { ...camera, project })
    if (disk) lens.draw(renderer, zoom, 1 - camera.fade, moving, true, panX, panY)
  }

  function pick (x: number, y: number) {
    if (selected === microwave && camera.skyMap === 1) {
      const { clientWidth, clientHeight } = renderer.domElement
      const aim = Horizon.locate(camera, x, y, clientWidth, clientHeight)
      if (aim) return { centerSky: () => move({ ...camera, ...aim }, 420) } as AtlasNode
      return
    }
    if (mode === 'stellar') {
      const component = distant.pick(x, y, renderer.domElement.getBoundingClientRect())
      return component >= 0 ? { component } as AtlasNode : null
    }
    let best, score = Infinity
    for (const marker of markers) {
      const d = Math.hypot(marker.x - x, marker.y - y)
      // Faint members behind an enlarged galaxy image should not
      // intercept a wheel or pinch intended for that visible galaxy.
      const rank = d + (marker.star.region && !marker.star.featured ? 30 : 0) +
        (marker.star.survey && marker.radius <= 5 ? 18 : 0)
      if (d < marker.radius && rank < score) { best = marker.star; score = rank }
    }
    return best
  }

  function back () {
    if (departingHole || mode === 'leaving') return
    if (mode === 'horizon') return go(selected === globe ? universe.route : globe.route)
    if (mode === 'super') return go(group)
    if (mode === 'web' && area.survey) return go(area === universe ? web.route : universe.route)
    if (mode === 'web') return go(area === web ? web.home.route : area === web.home ? atlas.route : web.route)
    if (mode === 'cluster') return go(selected.basin?.route || atlas.route)
    if (mode === 'photo') return go(selected.region?.route || group)
    if (mode === 'record' || mode === 'stellar') return go(origin?.route || directory)
    go(milkyWay)
  }

  function zoomBy (factor: number, event?: Pointer) {
    if (mode === 'leaving' || departingHole || (flight?.reverse && factor < 1)) return
    const rect = renderer.domElement.getBoundingClientRect()
    const x = event ? event.clientX - rect.left : rect.width / 2
    const y = event ? event.clientY - rect.top : rect.height / 2
    if (mode === 'horizon') {
      if (event && (transition?.ms ?? 0) > 500) return
      const target = transition?.to || camera
      if (selected === microwave) {
        if (factor < 1 && (target.skyZoom ?? 1) <= 1) {
          if (!transition) back()
          return
        }
        const skyZoom = THREE.MathUtils.clamp((target.skyZoom ?? 1) * factor, 1, 18)
        const at = factor > 1 && event && Horizon.locate(target, x, y, rect.width, rect.height)
        const weight = 1 - (target.skyZoom ?? 1) / skyZoom
        const aim = at ? { yaw: mix(target.yaw, at.yaw, weight), tilt: mix(target.tilt, at.tilt, weight) } : {}
        return move({ ...target, ...aim, skyZoom }, 215)
      }
      const item = event && factor > 1 && pick(x, y)
      if (item) return go(item.route)
      if (factor > 1 && (!event || Math.hypot(x - rect.width / 2, y - rect.height / 2) < Math.min(rect.width, rect.height) * .22)) {
        return go(universe.route)
      }
      const span = Math.min(globe.view.span, target.span / factor ** 2)
      if (span < 24e9) return go(universe.route)
      if (span !== target.span) return move({ ...target, span }, 260)
      return
    }
    if (mode === 'stellar') {
      const next = (zoomTarget?.z || zoom) * factor
      if (next < .82) return distant.following >= 0 ? track(-1) : back()
      const binary = selected.kind === 'B' && distant.following < 0
      if (binary && factor > 1) {
        const component = distant.pick(x, y, rect)
        if (component >= 0 || next > 2.15) return track(Math.max(0, component))
      }
      return targetView(Math.min(binary ? 2.15 : 9, next), 0, 0)
    }
    if (mode === 'record' || mode === 'photo') {
      const previous = zoomTarget || { z: zoom, x: panX, y: panY }
      const disk = mode === 'record' && modeled
      const next = Math.min(mode === 'record' ? (disk ? 4.8 : 2.3) : 18, previous.z * factor)
      if (next < .82) return back()
      if (factor > 1 && mode === 'photo') {
        const star = pick(x, y)
        if (star && (event || next > 5)) return go(star.route)
      }
      const ratio = next / previous.z
      const w = disk ? rect.width : imageWidth || rect.width
      const h = disk ? rect.height : imageHeight || rect.height
      targetView(next, (1 - ratio) * (x - rect.width / 2) / w + previous.x * ratio,
        (1 - ratio) * (y - rect.height / 2) / h + previous.y * ratio)
      return
    }
    // Let one continuous gesture finish its scale change before
    // interpreting the moving targets underneath the pointer again.
    const mapped = mode === 'super' || mode === 'cluster' || mode === 'web'
    if (event && (transition?.ms ?? 0) > 500 && mapped) return
    const item = event && pick(x, y)
    if (factor > 1 && item) {
      if (item !== selected) go(item.route)
      return
    }
    if (mode === 'group' && factor > 1 && !event && !transition && camera.span === overview.span) return go(mw.route)
    const target = transition?.to || camera
    if (mapped) {
      const wide = mode !== 'cluster'
      const view = mode === 'super' ? cosmos.overview : selected.view
      if (factor < 1 && target.span >= view.span) {
        if (!transition) {
          if (mode === 'super') go(web.home.route)
          else if (mode === 'cluster') go(selected.basin?.route || atlas.route)
          else if (area === universe) go(globe.route)
          else go(area === web || area.survey ? universe.route : web.route)
        }
        return
      }
      if (factor > 1 && event && target.span >= view.span) {
        let nearest = Infinity
        zoomFocus = null
        for (const marker of markers) {
          if (wide ? !marker.star.collection : (!selected.basin && !marker.star.featured)) continue
          const distance = Math.hypot(x - marker.x, y - marker.y)
          if (distance < nearest) { nearest = distance; zoomFocus = marker.star }
        }
      }
      if (mode === 'web' && area.survey && area.kind && !area.groups) {
        const span = THREE.MathUtils.clamp(target.span / factor ** 2, view.span * .08, view.span)
        return move({ ...target, span }, 285)
      }
      const center = zoomFocus || (mode === 'web' ? area.last || area.groups[0] : wide ? lastRegion : selected.cover)
      if (factor > 1 && !event && !transition) return go(center.route)
      const span = Math.min(view.span, target.span / factor ** 2)
      if (span < view.span * .21) return go(center.route)
      const point = view.center.clone().lerp(center.point, 1 - span / view.span)
      return move({ ...target, span, center: point }, 285)
    }
    if (mode === 'group' && factor < 1 && target.span >= overview.span) {
      if (!transition) go(atlas.route)
      return
    }
    if (mode === 'holes' && factor < 1 && filter === 'Milky Way' && target.span >= local.span) return back()
    const span = Math.min(mode === 'group' ? overview.span : 1.5e10, target.span / factor ** 2.7)
    if (mode === 'group') {
      if (span < 270000) return go(origin.route)
      const u = (span - local.span) / (overview.span - local.span)
      const center = origin.point.clone().lerp(groupCenter, u)
      move({ ...target, span, center }, 310)
    } else move({ ...target, span: Math.max(60, span) }, 310)
  }

  function constrain () {
    panX = THREE.MathUtils.clamp(panX, -.47 * zoom, .47 * zoom)
    panY = THREE.MathUtils.clamp(panY, -.47 * zoom, .47 * zoom)
    dirty = true
  }
  function rotate (dx: number, dy: number) {
    if (selected === microwave) {
      const speed = 4 / (renderer.domElement.clientWidth * (camera.skyZoom || 1))
      transition = null
      camera = { ...microwave.view, skyZoom: camera.skyZoom || 1, yaw: camera.yaw + dx * speed,
        tilt: THREE.MathUtils.clamp(camera.tilt - dy * speed, .001, Math.PI - .001) }
      dirty = true
      return
    }
    if (mode === 'stellar') return distant.rotate(dx, dy)
    if (departingHole) return
    if (mode === 'photo' || mode === 'record') {
      if (mode === 'record' && modeled) {
        lens.rotate(dx, dy)
        dirty = true
        return
      }
      zoomTarget = null
      panX += dx / (imageWidth || 1)
      panY += dy / (imageHeight || 1)
      constrain()
    } else if (mode !== 'leaving') {
      const rotated = (v: View) => ({ ...v, yaw: v.yaw - dx * .006,
        tilt: THREE.MathUtils.clamp(v.tilt - dy * .006, .02, Math.PI - .02) })
      // Retain the target span and layer fades if a drag starts mid-flight.
      if (transition) {
        transition.from = rotated(transition.from)
        transition.to = rotated(transition.to)
      }
      camera = rotated(camera)
      dirty = true
    }
  }
  function reset () {
    zoomFocus = null
    if (mode === 'group') {
      if (camera.span < 900000) {
        move(overview, 900)
        atlasView.update({ nearby: 'Clouds' })
      } else {
        origin = mw
        move({ ...local, center: members[3].point.clone().multiplyScalar(.46), span: 440000, tilt: 1.6, yaw: -.8 }, 1100)
        atlasView.update({ nearby: 'Full group' })
      }
    } else if (mode === 'super') move(cosmos.overview, 800)
    else if (mode === 'cluster' || mode === 'web' || mode === 'horizon') move(selected.view, 800)
    else if (mode === 'holes') resetMap(true)
    else if (mode === 'photo') resetPhoto()
    else if (mode === 'stellar') { distant.reset(); track(-1) }
    else fit()
  }
  function returnHome (animate: boolean) {
    if (mode === 'record' && animate && !reduced.matches) {
      departingHole = true
      atlasView.update({ departing: true })
      move(local, 1380)
    } else if (mode === 'group' && animate && !reduced.matches) {
      mode = 'leaving'
      atlasView.update({ departing: true })
      move(local, 1400)
    } else leave()
  }
  return {
    get active () { return !!mode },
    get core () { return sagittarius },
    get local () { return cosmos.local },
    group, draw, leave, pick, zoomBy, rotate, back, reset, returnHome,
    track,
    toggle () { document.getElementById(mode === 'stellar' ? 'starPlayback' : 'diskPlayback')?.click() },
    invalidate () { dirty = true }
  }
}

export { locateBlackHoles, createBeyond }
