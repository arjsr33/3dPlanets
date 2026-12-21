// Angular neighbors are a visualization prior for missing depth, not evidence
// of physical association. Never chain an interpolated distance into another.
function locateBlackHoles (records, sky) {
  const donors = records.filter(r => r.host === 'mw' && r.grade && r.grade !== 'C' && r.pc && r.lb)
  const directions = new Map(donors.map(d => [d, sky.position(...d.lb, 1)]))
  return records.map(record => {
    const obj = { ...record, blackHole: true }
    if (!obj.pc && obj.lb && obj.host === 'mw') {
      const v = sky.position(...obj.lb, 1)
      const neighbors = donors.map(d => {
        const chord = Math.hypot(...directions.get(d).map((x, i) => x - v[i]))
        const angle = 2 * Math.asin(Math.min(1, chord / 2)) * 180 / Math.PI
        return { d, angle, weight: 1 / Math.hypot(angle, .5) }
      }).sort((a, b) => a.angle - b.angle).slice(0, 5)
      if (neighbors.length) {
        const total = neighbors.reduce((s, n) => s + n.weight, 0)
        obj.pc = Math.round(neighbors.reduce((s, n) => s + n.d.pc * n.weight, 0) / total)
        obj.neighbors = neighbors.map(({ d }) => d.name)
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

if (typeof module !== 'undefined') module.exports = locateBlackHoles

function createBeyond (routes, milkyWay, begin, labelSet, go, reduced) {
  const members = LocalGroup.members()
  const mw = members[0]
  const records = locateBlackHoles(BlackHoles, Stellar)
  const sagittarius = records[0]
  const byId = id => document.getElementById(id)
  const layer = byId('deepSky')
  const panel = byId('deepPanel')
  const scale = byId('mapScale')
  const resetButton = byId('nearby')
  const backButton = byId('atlasBack')
  const base = Surfaces.base + 'galaxies/'
  const group = routes.add(routes.root, 'Local Group', { open })
  const directory = routes.add(routes.root, 'Black holes', { open })
  mw.route = milkyWay
  for (const g of members) {
    g.point = new THREE.Vector3(...g.position)
    g.member = true
    if (g !== mw) g.route = routes.add(group, g.name, { open, target: g })
  }
  for (const b of records) {
    if (b.position) b.point = new THREE.Vector3(...b.position)
    b.route = routes.add(directory, b.name, { open, target: b })
  }

  const v = new THREE.Vector3()
  const zero = new THREE.Vector3()
  const groupCenter = new THREE.Vector3(-785000, -1620000, 425000)
  const overview = { span: 4270000, center: groupCenter, tilt: 1.485, yaw: -1.283, fade: 1 }
  const local = { span: 158000, center: zero, tilt: .46, yaw: 0, fade: 1 }
  const smooth = THREE.MathUtils.smoothstep
  const mix = THREE.MathUtils.lerp
  const fmt = n => n.toLocaleString('en-US', { maximumSignificantDigits: 3 })
  const ly = n => n >= 1e6 ? fmt(n / 1e6) + ' Mly' : fmt(n) + ' ly'
  let mode, selected, origin, map, transition, hover, markers = [], dirty = false
  let camera = { ...local }
  let zoom, panX, panY, photo, photoNode, imageWidth, imageHeight
  let estimates = true
  let filter = 'Milky Way'
  let query = ''
  let maxRows = 20
  let region, outgoing, lens, modeled, paused = reduced.matches
  const graphics = new Map()

  function node (tag, parent, text, cls) {
    const el = document.createElement(tag)
    if (text) el.textContent = text
    if (cls) el.className = cls
    parent.append(el)
    return el
  }

  function link (parent, title, url, cls) {
    const a = node('a', parent, title, cls)
    a.href = url
    if (!url.startsWith('#')) { a.target = '_blank'; a.rel = 'noopener' }
    return a
  }

  function action (parent, title, fn, active) {
    const b = node('button', parent, title)
    b.type = 'button'
    b.onclick = fn
    if (active !== undefined) b.setAttribute('aria-pressed', active)
    return b
  }

  function note (text) { return node('p', panel, text, 'deep-note') }
  function heading (type, name, detail) {
    byId('atlasType').textContent = type
    byId('atlasName').textContent = name
    byId('atlasFacts').textContent = detail
  }
  function row (parent, item, text, end) {
    const a = link(parent, '', item.route.href, 'atlas-row deep-row')
    if (item.member) {
      const img = node('img', a)
      img.src = base + item.id + '-small.webp'
      img.alt = ''
    } else {
      const icon = node('span', a, '', 'hole-icon')
      if (item.neighbors || item.proxy) icon.classList.add('estimated')
    }
    const info = node('span', a)
    node('b', info, item.name)
    node('small', info, text)
    node('span', a, end)
    a.onmouseenter = a.onfocus = () => { hover = item; dirty = true }
    a.onmouseleave = a.onblur = () => { hover = null; dirty = true }
  }
  function move (to, ms) {
    transition = null
    if (ms && !reduced.matches) transition = { from: camera, to, start: performance.now(), ms }
    else camera = { ...to }
    dirty = true
  }
  function leave () {
    mode = selected = transition = hover = null
    layer.hidden = panel.hidden = true
    layer.replaceChildren()
    panel.replaceChildren()
    graphics.clear()
    markers = []
    document.body.classList.remove('deep-view')
    map?.invalidate()
  }
  function open (route, animate) {
    const before = mode
    const old = selected
    outgoing = before === 'photo' && route === group ? old : null
    map = begin()
    if (!before) camera = { ...local, ...map.angles }
    selected = route.target
    mode = route === group ? 'group' : route === directory ? 'holes' : selected.member ? 'photo' : 'record'
    origin = old?.member && before === 'photo' ? old : mw
    if (mode === 'photo') origin = selected
    if (mode === 'record') origin = members.find(g => g.id === selected.host) || mw
    panel.hidden = layer.hidden = false
    document.body.classList.add('deep-view')
    for (const id of ['galaxyList', 'exoPanel', 'atlasCredits']) byId(id).hidden = true
    panel.replaceChildren()
    layer.replaceChildren()
    graphics.clear()
    hover = region = null
    markers = []
    scale.hidden = mode === 'record' || mode === 'photo'
    resetButton.hidden = false
    backButton.textContent = mode === 'photo' ? '← Local Group' : mode === 'record' ? '← Black holes' : '← Milky Way'
    resetButton.textContent = mode === 'group' ? 'Clouds' : mode === 'holes' ? 'Reset map' : 'Fit view'
    if (mode === 'group') {
      heading('Galaxy group', 'Local Group', '8 galaxies to explore · Distances from the Sun')
      for (const g of members) row(panel, g, g.alias, g === mw ? 'Home' : ly(g.distance))
      note('Select Clouds for a closer look at both Magellanic Clouds. Mly means million light-years.')
      link(panel, 'Explore black holes →', directory.href, 'deep-action')
      note('Drag to rotate. Scroll over a galaxy or select its name to fly in. Images are enlarged at this scale. Positions use the published sky directions and estimated distances.')
      link(panel, 'NASA HEASARC · Nearby Galaxy Catalog ↗', LocalGroup.catalog)
      move(overview, animate ? 1800 : 0)
    } else if (mode === 'photo') {
      photo = 0
      galaxyPanel()
      fit()
      const span = selected.distance * selected.arcmin * Math.PI / 10800 * 1.35
      move({ ...camera, center: selected.point, span, fade: 0 }, animate ? 1900 : 0)
    } else if (mode === 'holes') {
      holePanel()
      resetMap(animate)
    } else {
      recordPanel()
      fit()
      move({ ...camera, center: selected.point || camera.center, span: 8, fade: 0 }, animate ? 1300 : 0)
    }
  }

  function galaxyPanel () {
    const g = selected
    const [band, , , , credit, url, description, features] = g.photos[photo]
    panel.replaceChildren()
    heading(g.type, g.name, g.alias + ' · ' + ly(g.distance) + ' from the Sun')
    const tabs = node('div', panel, '', 'deep-actions')
    g.photos.forEach(([title], i) => action(tabs, title, () => {
      if (i === photo) return
      photo = i
      galaxyPanel()
      resetPhoto()
    }, photo === i))
    note(description)
    if (features) {
      const targets = node('div', panel, '', 'deep-actions')
      for (const [title, x, y, z] of features) action(targets, title, () => focusOn(x, y, z))
    }
    note('Scroll or pinch for detail. Drag to pan. These are color-mapped telescope images seen from Earth.')
    for (const b of records.filter(o => o.host === g.id)) row(panel, b, b.kind, b.mass ? fmt(b.mass) + ' M☉' : '→')
    const facts = node('dl', panel, '', 'deep-facts')
    fact(facts, 'Galactic longitude', g.l.toFixed(3) + '°')
    fact(facts, 'Galactic latitude', g.b.toFixed(3) + '°')
    fact(facts, 'Optical diameter', fmt(g.arcmin) + '′')
    const credits = node('div', panel, '', 'deep-note')
    link(credits, band + ' ↗', url)
    node('p', credits, credit)
    if (credit.startsWith('ESO')) link(credits, 'CC BY 4.0 · Resized and edge-faded', 'https://creativecommons.org/licenses/by/4.0/')
    link(panel, 'View all galaxies →', group.href, 'deep-action')
  }

  function fact (parent, key, value) {
    node('dt', parent, key)
    node('dd', parent, value)
  }

  const sources = {
    'Gaia DR4': 'https://arxiv.org/abs/2612.04279',
    CatNoir: 'https://catnoir.iag.usp.br/',
    XRB: 'https://github.com/LauraOlivera/x-ray-binary-catalog',
    'van den Bosch': 'https://github.com/remco-space/Black-Hole-Mass-compilation'
  }
  function category (b) {
    if (b.kind === 'Merger') return 'Mergers'
    if (b.kind === 'Candidate' || b.grade === 'C') return 'Candidates'
    if (b.host === 'mw') return 'Milky Way'
    return 'Other galaxies'
  }
  function status (b) {
    if (b.kind === 'Merger') return 'Merger event'
    if (b.grade) return { A: 'Dynamical BH', B: 'Likely BH', C: 'Candidate' }[b.grade]
    return b.kind
  }
  function sourceLine (b) {
    if (b.kind === 'Merger') return b.source + ' · Merger'
    const loc = b.neighbors ? 'Estimated' : b.proxy ? 'Host' : ''
    return status(b) + (b.distance ? ' · ' + (loc ? loc + ' ' : '') + ly(b.distance) : '')
  }
  function matches (b) {
    if (!estimates && (b.neighbors || b.proxy)) return false
    if (query) return [b.name, b.code].some(x => x && Stellar.searchKey(x).includes(Stellar.searchKey(query)))
    return filter === 'All' || category(b) === filter
  }
  function holePanel () {
    heading('Observational catalogues', 'Black holes', 'Systems, candidates and merger events')
    const search = node('input', panel)
    search.type = 'search'
    search.id = 'holeSearch'
    search.placeholder = 'Search all names or event IDs'
    search.setAttribute('aria-label', search.placeholder)
    search.value = query
    const tabs = node('div', panel, '', 'deep-actions')
    const toggle = node('label', panel, '', 'depth-toggle')
    const check = node('input', toggle)
    check.type = 'checkbox'
    check.checked = estimates
    toggle.append(' Include estimated positions')
    const count = node('div', panel, '', 'deep-note')
    const list = node('div', panel)
    const more = action(panel, 'Show more', () => { maxRows += 30; refresh() })
    more.className = 'deep-action'
    note('Amber markers use an assumed host distance or an estimate from five nearby sightlines. Violet marks catalogue distances. A shared sky direction does not establish physical proximity.')
    note('December 2026 selection. Active nuclei and binaries can have multiple measurements. Merger events are listed separately and may involve neutron stars.')
    function refresh () {
      const rows = records.filter(matches)
      tabs.replaceChildren()
      for (const name of ['Milky Way', 'Other galaxies', 'Candidates', 'Mergers', 'All']) {
        action(tabs, name, () => { filter = name; search.value = query = ''; change() }, !query && name === filter)
      }
      count.textContent = rows.length + (rows.length === 1 ? ' result' : ' results') + ' · ' + rows.filter(o => o.point).length + ' with map positions'
      list.replaceChildren()
      more.hidden = rows.length <= maxRows
      for (const b of rows.slice(0, maxRows)) row(list, b, sourceLine(b), b.mass ? fmt(b.mass) + ' M☉' : '→')
    }
    function change () {
      maxRows = 20
      hover = null
      refresh()
      resetMap(true)
    }
    search.oninput = () => { query = search.value.trim(); change() }
    check.onchange = () => { estimates = check.checked; change() }
    refresh()
  }

  function recordPanel () {
    const b = selected
    const event = b.kind === 'Merger'
    const satellite = members.find(g => g.id === b.host)
    const host = satellite?.name || b.host
    const title = b.image ? 'Supermassive black hole' : status(b)
    heading(title, b.name, [host, b.image ? 'Radio observation & disk model' : b.source].filter(Boolean).join(' · '))
    let controls
    if (b.mass && !event) controls = node('div', panel, '', 'deep-actions')
    const modelNote = node('div', panel, '', 'deep-note')
    const facts = node('dl', panel, '', 'deep-facts')
    const mass = n => fmt(n) + ' M☉'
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
    if (b.point) action(panel, 'Locate on map', () => { query = b.name; go(directory) }).className = 'deep-action'
    if (b.image) {
      photoNode = node('img', layer, '', 'eht-image')
      photoNode.alt = b.name + ' · EHT Collaboration'
      photoNode.src = base + b.image + '.webp'
    } else {
      photoNode = node('div', layer, '', 'hole-diagram')
      if (b.mass && !event) {
        node('div', photoNode, '', 'horizon')
        node('div', photoNode, fmt(5.9065 * b.mass) + ' km', 'diameter')
        node('span', photoNode, 'Non-rotating horizon · diameter')
      } else {
        node('strong', photoNode, event ? 'Binary merger' : 'Mass unavailable')
        for (const [key, n] of [['Primary', b.m1], ['Secondary', b.m2], ['Remnant', b.mass]]) {
          if (!n) continue
          node('p', photoNode, key + ' · ' + mass(n))
          node('div', photoNode, '', 'mass-bar').style.width = (n / Math.max(b.m1 || 0, b.mass || 0, n) * 100) + '%'
        }
        if (!b.m1 && !b.mass) node('p', photoNode, 'No mass estimate in this catalogue')
      }
    }
    if (controls) {
      const display = model => {
        modeled = model
        photoNode.hidden = model
        controls.replaceChildren()
        action(controls, 'Disk simulation', () => display(true), model)
        action(controls, b.image ? 'EHT image' : 'Size diagram', () => display(false), !model)
        modelNote.hidden = !model
        if (model) {
          if (!lens) lens = createBlackHoleView()
          const play = action(controls, paused ? 'Play' : 'Pause', () => {
            paused = !paused
            play.textContent = paused ? 'Play' : 'Pause'
          })
          play.id = 'diskPlayback'
          modelNote.textContent = 'Drag to change the viewing angle. Scroll or pinch to zoom. This simulation traces light around a non-rotating black hole. The thin disk, colors and motion are illustrative.'
          link(modelNote, 'NASA · Light bending and beaming ↗', 'https://science.nasa.gov/svs/black-hole-with-accretion-disk-visualization/', 'deep-source')
        }
        fit()
      }
      display(!!b.image || (b.grade === 'A' && b.kind === 'X-ray binary'))
    } else { modeled = false; modelNote.hidden = true }
  }

  function resetMap (animate) {
    region = records.filter(b => matches(b) && b.point)
    const furthest = Math.max(0, ...region.map(b => b.distance))
    const single = region.length === 1 ? region[0] : null
    move(single ? { ...local, center: single.point, span: single.host === 'mw' ? 18000 : Math.max(100000, furthest * .08) }
      : { ...local, span: filter === 'Milky Way' && !query ? local.span : Math.max(local.span, furthest * 2.6) }, animate ? 1000 : 0)
  }

  function photoElement (g, large) {
    const id = large ? g.photos[photo][1] : g.id
    let image = graphics.get(g)
    if (!image || image.dataset.id !== id) {
      image?.remove()
      image = node('img', layer, '', 'galaxy-image')
      image.alt = g.name
      image.onload = () => image.classList.add('loaded')
      image.src = base + id + '-small.webp'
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
  function focusOn (x, y, factor) {
    zoom = factor
    panX = (.5 - x) * zoom
    panY = (.5 - y) * zoom
    dirty = true
  }
  function place (element, x, y, width, height, opacity) {
    const style = element.style
    style.opacity = opacity
    style.width = width + 'px'
    style.height = height + 'px'
    style.transform = 'translate3d(' + (x - width / 2) + 'px,' + (y - height / 2) + 'px,0)'
  }

  function project (lens, w, h, depth) {
    const short = Math.min(w, h)
    const entries = []
    const isRecord = mode === 'record'
    const isPhoto = mode === 'photo'
    const isGroup = mode === 'group' || mode === 'leaving'
    const { span, fade } = camera
    markers = []
    const xy = obj => {
      v.copy(obj.point).project(lens)
      if (Math.abs(v.z) > 1 || Math.abs(v.x) > 1.3 || Math.abs(v.y) > 1.3) return
      return { x: (v.x + 1) * w / 2, y: (1 - v.y) * h / 2 }
    }
    const inFrame = (x, y) => y > 46 && y < h - 65 && x > 5 && x < w - 5
    function mark (star, at, radius, pad) {
      if (!at || !inFrame(at.x, at.y)) return
      const { x, y } = at
      markers.push({ star, x, y, radius })
      if (entries.length >= (short < 500 ? 7 : 12)) return
      const width = (star.short || star.name).length * 6.7 + 22
      const left = Math.max(5, Math.min(w - width - 5, x - width / 2))
      for (const top of [y + pad, y - pad - 25]) {
        if (top < 46 || top > h - 91) continue
        if (entries.some(b => (Math.abs(b.top - top) < 29 && b.left < left + width + 5 && b.right + 5 > left) ||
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
        photoNode.style.opacity = 1 - fade
        photoNode.style.transform = 'translate(-50%, -50%) scale(' + (zoom * (1 - .75 * fade)) + ')'
      } else if (isRecord) {
        place(photoNode, w / 2 + panX * imageWidth, h / 2 + panY * imageHeight,
          imageWidth * zoom * (1 - fade), imageHeight * zoom * (1 - fade), 1 - fade)
      }
    }
    if (isGroup || isPhoto) {
      const intro = smooth(span, 158000, 420000)
      const atHome = xy(mw)
      const away = smooth(span, 450000, 1300000)
      if (isGroup && intro > .02) {
        const size = 170 * Math.min(1.2, short / 700)
        const homeImage = photoElement(mw, false)
        if (atHome) {
          place(homeImage, atHome.x, atHome.y, size, size, away)
          mark(mw, atHome, Math.max(short * 50000 / span, size * .35), Math.max(size * .33, short * 48000 / span))
        } else homeImage.style.opacity = 0
      }
      for (const g of members.slice(1)) {
        const returning = outgoing === g && fade < 1
        const large = (isPhoto && selected === g) || returning
        const image = photoElement(g, large)
        const at = xy(g)
        const cloud = g.id === 'lmc' || g.id === 'smc'
        const visibility = intro * fade * (cloud && g !== hover ? 1 - away : 1)
        if (!at || (!large && !visibility)) { image.style.opacity = 0; continue }
        const ratio = g.photos[large ? photo : 0][2]
        const natural = g.size * Math.min(1.3, short / 760) * (g === hover ? 1.15 : 1)
        const size = Math.max(natural, short * g.distance * g.arcmin * Math.PI / 10800 / span)
        const detail = large ? 1 - fade : 0
        const width = large ? mix(natural, imageWidth * zoom, detail) : size
        const x = at.x + (large ? panX * imageWidth * detail : 0)
        const y = at.y + (large ? panY * imageHeight * detail : 0)
        place(image, x, y, width, width * ratio, large ? 1 : visibility)
        image.classList.toggle('expanded', detail > .5)
        if (isGroup && visibility > .07 && !returning) {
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
    if (mode === 'group' || mode === 'holes') {
      const scaleUnit = 10 ** Math.floor(Math.log10(span * .17))
      const length = [5, 2, 1].find(k => scaleUnit * k < span * .23) * scaleUnit
      scale.firstChild.textContent = ly(length)
      scale.lastChild.style.width = short * length / span + 'px'
    }
    labelSet(entries)
  }

  function draw () {
    const disk = mode === 'record' && modeled
    const moving = disk && !paused && !document.hidden
    if (!dirty && !transition) {
      if (disk) lens.draw(renderer, zoom, 1, moving, false)
      return
    }
    dirty = false
    if (transition) {
      const { start, from, to, ms } = transition
      const u = smooth(performance.now() - start, 0, ms)
      const span = Math.exp(mix(Math.log(from.span), Math.log(to.span), u))
      // Interpolate the pivot in distance, so the destination stays inside
      // the narrowing field of view while magnification changes exponentially.
      const f = from.span === to.span ? u : (span - from.span) / (to.span - from.span)
      camera = { span, center: from.center.clone().lerp(to.center, f), tilt: mix(from.tilt, to.tilt, u),
        yaw: mix(from.yaw, to.yaw, u), fade: mix(from.fade, to.fade, u) }
      if (u === 1) { transition = null; camera = { ...to } }
    }
    if (mode === 'leaving' && !transition) { leave(); return }
    if (mode === 'holes') for (const dot of graphics.values()) dot.hidden = true
    if (!disk || camera.fade > 0) map.draw(renderer, camera.span, null, null, 1, zero, { ...camera, project })
    if (disk) lens.draw(renderer, zoom, 1 - camera.fade, moving, true)
  }

  function pick (x, y) {
    let best, score = Infinity
    for (const marker of markers) {
      const d = Math.hypot(marker.x - x, marker.y - y)
      if (d < marker.radius && d < score) { best = marker.star; score = d }
    }
    return best
  }

  function back () {
    go(mode === 'photo' ? group : mode === 'record' ? directory : milkyWay)
  }

  function zoomBy (factor, event) {
    if (mode === 'leaving') return
    const rect = renderer.domElement.getBoundingClientRect()
    const x = event ? event.clientX - rect.left : rect.width / 2
    const y = event ? event.clientY - rect.top : rect.height / 2
    if (mode === 'record' || mode === 'photo') {
      const next = Math.min(mode === 'record' ? (modeled ? 4.8 : 2.3) : 8, zoom * factor)
      if (next < .82) return back()
      const ratio = next / zoom
      panX = (1 - ratio) * (x - rect.width / 2) / (imageWidth || 1) + panX * ratio
      panY = (1 - ratio) * (y - rect.height / 2) / (imageHeight || 1) + panY * ratio
      zoom = next
      constrain()
      return
    }
    const item = event && pick(x, y)
    if (factor > 1 && item) return go(item.route)
    if (mode === 'group' && factor > 1 && !event && !transition && camera.span === overview.span) return go(mw.route)
    const target = transition?.to || camera
    if (mode === 'group' && factor < 1 && target.span >= overview.span) return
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
  function rotate (dx, dy) {
    if (mode === 'photo' || mode === 'record') {
      if (mode === 'record' && modeled) {
        lens.rotate(dx, dy)
        dirty = true
        return
      }
      panX += dx / (imageWidth || 1)
      panY += dy / (imageHeight || 1)
      constrain()
    } else if (mode !== 'leaving') {
      transition = null
      camera.yaw -= dx * .006
      camera.tilt = THREE.MathUtils.clamp(camera.tilt - dy * .006, .02, Math.PI - .02)
      dirty = true
    }
  }
  function reset () {
    if (mode === 'group') {
      if (camera.span < 900000) {
        move(overview, 900)
        resetButton.textContent = 'Clouds'
      } else {
        origin = mw
        move({ ...local, center: members[3].point.clone().multiplyScalar(.46), span: 440000, tilt: 1.6, yaw: -.8 }, 1100)
        resetButton.textContent = 'Full group'
      }
    } else if (mode === 'holes') resetMap(true)
    else if (mode === 'photo') resetPhoto()
    else fit()
  }
  function returnHome (animate) {
    if (mode === 'group' && animate && !reduced.matches) {
      mode = 'leaving'
      panel.hidden = true
      move(local, 1400)
    } else leave()
  }
  return {
    get active () { return !!mode },
    get core () { return sagittarius },
    group, draw, leave, pick, zoomBy, rotate, back, reset, returnHome,
    toggle () { byId('diskPlayback')?.click() },
    invalidate () { dirty = true }
  }
}
