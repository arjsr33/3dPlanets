import * as THREE from 'three'
import { Solar } from './solar.js'
import { Placement } from './placement.js'
import { Surfaces } from './surfaces.js'
import { createDebris, createCometTail } from './debris.js'
import { SpaceRoutes } from './routes.ts'
import { createNavigation } from './navigation.ts'
import { Appearance } from './appearance.js'
import { Catalog } from './catalog.js'
import { Orbits } from './orbits.ts'
import { Ephemeris } from './ephemeris.ts'
import { JupiterWeather } from './jupiter.js'

import { catalogueLoader } from './catalogue-loader.ts'
import { createPositionCache } from './position-cache.ts'
import { FrameBudget, pixelRatio, wheelStep, easeZoom } from './performance.ts'
import { renderQuality } from './ui.tsx'

let prepareRoute, ephemeris
let quality = 'auto'
let frameBudget = new FrameBudget()
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const positionFiles = import.meta.glob('/.generated/*.bin', { query: '?url', import: 'default', eager: true })
let scene, camera, renderer, sun, clock
const planets = []
const bodies = []
// The Sun has no heliocentric orbit. Include it in browsing and inspection
// without putting it through the orbital element or trail calculations.
const star = { data: Solar.data, get radius () { return this.mesh.scale.x } }
let solarBodies, activeBodies, debris
let systemHost = null
let spaceNav, solarRoutes, voyage
let solarGroup, moonGroup, flight, solarView
let moonSpeed = 1
let moonSpin = 1
let systemDistance = 41
let zoomTarget = null
const moonSelection = document.getElementById('moonSelection')
const moonSummary = document.getElementById('moonSummary')
const datePicker = document.getElementById('datePicker')
const searchBodies = document.getElementById('searchBodies')
const bodyGroup = document.getElementById('bodyGroup')
const layerButtons = document.querySelectorAll('#beltLegend button')
let pendingDate = false
let isPaused = false
let globalSpeedMultiplier = 1.0
let cameraAngle = 0.5 // Horizontal rotation angle
let cameraPhi = Math.PI / 3 // Vertical angle (60 degrees from top)
let cameraDistance = 56
let cameraAnimation = null
const trailLength = 200
const planetLabels = document.getElementById('planetLabels')
let frameCount = 0
let lastFpsTime = 0
let currentFps = 60
let lastDay
let simulationTime = 0 // Earth days at one day per second
const initialEpoch = Date.now()
let epoch = initialEpoch
const radians = Math.PI / 180
let inspection = null

// Compact radii are display units. Equatorial and polar radii are in km.
// Obliquities over 90 degrees account for retrograde spin.
const planetData = [
  {
    name: 'Mercury',
    displayRadius: 0.46, compactAxis: 5.6,
    equatorial: 2440.5, polar: 2438.3, obliquity: 0.034, spinHours: 1407.6,
    color: 0x8c7853,
    info: {
      diameter: '4,879 km',
      distance: '57.9 million km from Sun',
      day: '58.6 Earth days',
      year: '88 Earth days',
      moons: 0,
      facts: 'Closest planet to the Sun with extreme temperature variations.'
    }
  },
  {
    name: 'Venus',
    displayRadius: 0.68, compactAxis: 8.8,
    equatorial: 6051.8, polar: 6051.8, obliquity: 177.36, spinHours: 5832.6,
    color: 0xffc649,
    info: {
      diameter: '12,104 km',
      distance: '108.2 million km from Sun',
      day: '243 Earth days',
      year: '225 Earth days',
      moons: 0,
      facts: 'Hottest planet in our solar system with a toxic atmosphere.'
    }
  },
  {
    name: 'Earth',
    displayRadius: 0.73, compactAxis: 11.4,
    equatorial: 6378.1, polar: 6356.8, obliquity: 23.44, spinHours: 23.9345,
    color: 0x6b93d6,
    info: {
      diameter: '12,756 km',
      distance: '149.6 million km from Sun',
      day: '24 hours',
      year: '365.25 days',
      moons: 1,
      facts: 'Our home planet, the only known planet with life.'
    }
  },
  {
    name: 'Mars',
    displayRadius: 0.53, compactAxis: 14.9,
    equatorial: 3396.2, polar: 3376.2, obliquity: 25.19, spinHours: 24.6229,
    color: 0xc1440e,
    info: {
      diameter: '6,792 km',
      distance: '227.9 million km from Sun',
      day: '24.6 hours',
      year: '687 Earth days',
      moons: 2,
      facts: 'The Red Planet with the largest volcano in the solar system.'
    }
  },
  {
    name: 'Jupiter',
    displayRadius: 1.65, compactAxis: 19.6,
    equatorial: 71492, polar: 66854, obliquity: 3.13, spinHours: 9.925,
    color: 0xd8ca9d,
    info: {
      diameter: '142,984 km',
      distance: '778.5 million km from Sun',
      day: '9.9 hours',
      year: '11.8 Earth years',
      moons: 115,
      facts: 'Largest planet with a Great Red Spot storm larger than Earth.'
    }
  },
  {
    name: 'Saturn',
    displayRadius: 1.35, compactAxis: 24.2,
    equatorial: 60268, polar: 54364, obliquity: 26.73, spinHours: 10.656,
    color: 0xfad5a5,
    info: {
      diameter: '120,536 km',
      distance: '1.43 billion km from Sun',
      day: '10.7 hours',
      year: '29.4 Earth years',
      moons: 293,
      facts: 'Famous for its spectacular ring system made of ice and rock.'
    }
  },
  {
    name: 'Uranus',
    displayRadius: 1.03, compactAxis: 28.8,
    equatorial: 25559, polar: 24973, obliquity: 97.77, spinHours: 17.24,
    color: 0x4fd0e7,
    info: {
      diameter: '51,118 km',
      distance: '2.87 billion km from Sun',
      day: '17.2 hours',
      year: '84 Earth years',
      moons: 29,
      facts: 'Tilted on its side and rotates like a rolling ball.'
    }
  },
  {
    name: 'Neptune',
    displayRadius: 1, compactAxis: 33,
    equatorial: 24764, polar: 24341, obliquity: 28.32, spinHours: 16.11,
    color: 0x4b70dd,
    info: {
      diameter: '49,528 km',
      distance: '4.5 billion km from Sun',
      day: '16.1 hours',
      year: '164.8 Earth years',
      moons: 16,
      facts: 'Windiest planet with speeds up to 2,100 km/h.'
    }
  }
]

// Initialization
function init () {
  Placement.render(document.getElementById('solarPlacement'), Placement.overview())
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  } catch (error) {
    showLoadingError('Could not start WebGL. Enable hardware acceleration and reload.')
    return
  }

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1000)

  // Set initial camera position using spherical coordinates
  updateCameraPosition()

  try {
    const preference = localStorage.getItem('space.graphics')
    if (['high', 'economy'].includes(preference)) quality = preference
  } catch { /* Storage can be disabled. */ }
  renderQuality(document.getElementById('qualityPicker'), quality, option => {
    quality = option
    frameBudget = new FrameBudget()
    try { localStorage.setItem('space.graphics', option) } catch {}
    setResolution()
  })
  renderer.setClearColor(0x000000, 0)
  document.getElementById('viewport').appendChild(renderer.domElement)
  resizeViewport()

  clock = new THREE.Clock()

  solarGroup = new THREE.Group()
  moonGroup = new THREE.Group()
  scene.add(solarGroup, moonGroup)
  sun = Surfaces.createSun()
  star.mesh = sun
  sun.userData = star.data
  solarGroup.add(sun)
  debris = createDebris(solarGroup, renderer.getPixelRatio())
  createPlanets()
  const sky = createStarField()
  const routes = SpaceRoutes.create()
  const galaxy = routes.add(routes.root, 'Milky Way')
  solarRoutes = routes.addSystem(galaxy, {
    name: 'Solar System', bodies: [star, ...bodies], open: openSolarRoute
  })
  prepareRoute = catalogueLoader(solarRoutes.system.href, ({ createSpaceflight }, catalogues) => {
    voyage = createSpaceflight(routes, galaxy, solarRoutes.system, sky, {
      spaceNav, scene, renderer, camera, selectCameraView, togglePause,
      get paused () { return isPaused },
      leaveSystem () { if (systemHost || inspection) switchSystem(null) },
      resetCamera () { cameraDistance = 56; updateCameraPosition() }
    }, catalogues)
  })
  spaceNav = createNavigation(routes, solarRoutes.system, prepareRoute)
  setupControls()
  setupEventListeners()
  spaceNav.start().then(hideLoadingScreen)

  lastFpsTime = performance.now()
  animate()
}

function updateCameraPosition () {
  const center = new THREE.Vector3()
  let distance = cameraDistance
  let fov = 75
  let offsetY = 0
  if (flight) {
    // Transform the solar scene into local units without moving the host on screen.
    const t = flight.progress
    const ratio = systemHost.radius / solarView.radius
    const start = solarView.distance * ratio
    center.copy(solarView.position).multiplyScalar(-ratio * (1 - t))
    distance = start * Math.pow(cameraDistance / start, t)
    const scale = ratio / Math.max(0.015, 1 - t * t)
    solarGroup.scale.setScalar(scale)
    solarGroup.position.copy(solarView.position).multiplyScalar(-scale)
    moonGroup.scale.setScalar(t)
  }
  if (inspection) {
    const { planet, progress, zoom } = inspection
    const { clientWidth, clientHeight } = renderer.domElement
    const hidden = document.body.classList.contains('controls-hidden')
    const top = hidden ? 0 : 64
    const bottom = hidden ? 0 : document.getElementById('planetView').offsetHeight + 28
    const minorAxis = Math.min(clientHeight, clientWidth)
    const fraction = THREE.MathUtils.clamp((clientHeight - top - bottom) / minorAxis, 0.32, 0.75)
    // Frame the globe in the space between the screen buttons and the caption.
    const clearance = (clientHeight - fraction * minorAxis) / 2
    offsetY = -2 * progress * Math.max(0, bottom - clearance) / clientHeight
    const fit = Math.hypot(1, 1 / (Math.tan(22.5 * radians) * fraction))
    const range = fit * (planet.mesh.userData.ringSize || 1)
    // Keep the lens outside even the equatorial radius and the near clip plane.
    const close = planet.radius * (planet === star || planet === planets[4]
      ? 1 + (range - 1) / zoom : Math.max(1.08, range / zoom))
    center.copy(planet.mesh.position).multiplyScalar(Math.min(1, progress * 1.55))
    distance = THREE.MathUtils.lerp(cameraDistance, close, progress)
    fov = THREE.MathUtils.lerp(75, 45, progress)
  }
  const near = inspection ? inspection.planet.radius * 0.02
    : systemHost ? Math.min(0.05, systemHost.radius * 0.04) : 0.05
  const far = flight ? Math.max(1000, distance * 3) : 1000
  if (camera.fov !== fov || camera.near !== near || camera.far !== far) {
    camera.far = far
    camera.fov = fov
    camera.near = near
    camera.updateProjectionMatrix()
  }
  if (camera.projectionMatrix.elements[9] !== offsetY) {
    camera.projectionMatrix.elements[9] = offsetY
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }
  camera.position.set(
    distance * Math.sin(cameraPhi) * Math.cos(cameraAngle),
    distance * Math.cos(cameraPhi),
    distance * Math.sin(cameraPhi) * Math.sin(cameraAngle)
  ).add(center)
  camera.lookAt(center)
  camera.updateMatrixWorld()
}

function showLoadingError (message) {
  document.querySelector('.loading-content').textContent = message
}

function hideLoadingScreen () {
  const loadingScreen = document.getElementById('loadingScreen')
  loadingScreen.style.opacity = '0'
  setTimeout(() => {
    loadingScreen.style.display = 'none'
  }, 500)
}

function addBodyLabel (state) {
  const label = document.createElement('button')
  label.textContent = state.data.name
  label.title = 'Zoom in on ' + state.data.name
  label.addEventListener('click', () => inspectPlanet(state))
  label.addEventListener('wheel', e => {
    if (e.deltaY < 0 && state === systemHost) zoomBy(1.13)
    else if (e.deltaY < 0) inspectPlanet(state)
    else if (e.deltaY > 0) zoomBy(1 / 1.13)
  })
  planetLabels.appendChild(label)
  state.label = label
}

function createPlanets () {
  addBodyLabel(star)
  const records = [...planetData.map(Appearance.apply), ...Catalog]
  records.forEach(data => {
    const mesh = Surfaces.create(data)
    const minor = ['Asteroid', 'Comet'].includes(data.type)
    const path = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
      color: minor ? data.color : 0x8496ba, transparent: true,
      opacity: data.type === 'Dwarf planet' ? 0.21 : 0.4, depthWrite: false
    }))
    const trailGeometry = new THREE.BufferGeometry()
    const positions = new THREE.BufferAttribute(new Float32Array(trailLength * 3), 3)
    positions.setUsage(THREE.DynamicDrawUsage)
    trailGeometry.setAttribute('position', positions)
    const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({
      color: data.color, transparent: true, opacity: 0.95, depthWrite: false
    }))
    trail.frustumCulled = false
    const group = data.parent ? moonGroup : solarGroup
    group.add(mesh, path, trail)

    const state = { mesh, data, minor, path, trail, days: 0, speedMultiplier: 1 }
    addBodyLabel(state)
    if (data.type === 'Comet') {
      state.tail = createCometTail()
      solarGroup.add(state.tail)
    }
    if (data.type) state.label.className = minor ? 'small-name' : 'world-name'
    else planets.push(state)
    bodies.push(state)
  })
  solarBodies = bodies.filter(body => !body.data.parent)
  solarBodies.forEach(host => {
    host.moons = bodies.filter(body => body.data.parent === host.data.name)
    host.featured = host.moons.filter(moon => !moon.data.simplified)
    host.dense = host.moons.length > 50
    host.showAll = !host.dense
    host.moons.forEach(moon => { moon.host = host })
  })
  activeBodies = solarBodies
  setEpoch(initialEpoch)
}

function setEpoch (timestamp) {
  epoch = timestamp
  simulationTime = 0
  sun.rotation.y = 0
  pendingDate = false
  datePicker.value = new Date(epoch).toISOString().slice(0, 10)
  bodies.forEach(state => {
    const { data } = state
    state.days = 0
    const orbit = data.elements
      ? Orbits.fromElements(data.elements, epoch)
      : Orbits.atDate(data.name, epoch)
    state.orbit = orbit
    state.axisRotation = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 1, 0), orbit.node * radians)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), orbit.tilt * radians))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), data.obliquity * radians))
  })
  setOrbitScale()
  clock.start()
}

function compactMoonAxis (planet, moons) {
  if (moons.length === 1) return 13
  const { host, orbit } = planet
  const index = host.featured.indexOf(planet)
  if (host.dense && index >= 0) return 8 + 16 * index / (host.featured.length - 1)
  const inner = moons[0].orbit.a
  const outer = moons[moons.length - 1].orbit.a
  const fraction = Math.log(orbit.a / inner) / Math.log(outer / inner)
  const axis = 7 + 18 * fraction
  // Keep eccentric orbits clear of the enlarged central body.
  return Math.max(Math.min(axis, 29 / (1 + orbit.e)), (host.radius + planet.data.displayRadius) / (1 - orbit.e))
}

function setOrbitScale () {
  zoomTarget = null
  const compact = document.getElementById('orbitScale').value === 'compact'
  sun.scale.setScalar(compact ? 1.8 : 0.15)
  const moons = systemHost && activeBodies.slice(1)
  const kmScale = moons && 30 / Math.max(...moons.map(({ orbit }) => orbit.a * (1 + orbit.e)))
  activeBodies.forEach(planet => {
    const { orbit, data, mesh, path, trail } = planet
    if (planet === systemHost) {
      planet.axis = 0
      const radiusKm = data.diameter ? data.diameter / 2 : data.equatorial
      const limit = moons[0].orbit.a * kmScale * (data.name === 'Saturn' ? 0.35 : 0.7)
      const size = data.name === 'Saturn' ? (planet.showAll ? 1.95 : 2.8)
        : moons.length <= 2 || data.name === 'Neptune' ? 3.5 : 4.4
      planet.radius = compact ? size : Math.min(size, radiusKm * kmScale * 2, limit)
    } else if (planet.host) {
      planet.axis = compact ? compactMoonAxis(planet, moons) : orbit.a * kmScale
      planet.radius = compact ? data.displayRadius : Math.min(data.displayRadius, planet.axis * 0.048)
    } else {
      planet.axis = compact ? data.compactAxis : orbit.a
      planet.radius = compact ? data.displayRadius : data.displayRadius * Math.min(0.5, orbit.a * 0.1)
    }
    mesh.material.uniforms.localSystem.value = !!systemHost
    mesh.scale.set(1, data.polar / data.equatorial, data.depth ?? 1).multiplyScalar(planet.radius)
    if (planet !== systemHost) {
      const segments = data.simplified ? 96 : 512
      const points = Array.from({ length: segments }, (_, j) =>
        new THREE.Vector3().fromArray(orbit.point(2 * Math.PI * j / segments, planet.axis)))
      path.material.opacity = data.simplified && planet.host.dense ? 0.035 : data.simplified ? 0.17 : path.material.opacity
      path.geometry.dispose()
      path.geometry = new THREE.BufferGeometry().setFromPoints(points)
    }
    trail.geometry.setDrawRange(0, 0)
    updatePlanetPosition(planet)
  })
  if (systemHost) {
    const extent = Math.max(...moons.map(body => body.axis * (1 + body.orbit.e) + body.radius))
    systemDistance = Math.max(41, extent * 1.69)
  }
  if (!inspection) cameraDistance = systemHost ? systemDistance : 56
  updateCameraPosition()
  updateVisibility()
}

const tailAxis = new THREE.Vector3(0, -1, 0)
function loadPositions () {
  if (ephemeris) return
  let loaded = false
  ephemeris = createPositionCache(async page => {
    const url = positionFiles['/.generated/de440-' + page + '.bin']
    const response = await fetch(url)
    if (!response.ok) throw new Error('DE440 HTTP ' + response.status)
    return response.arrayBuffer()
  }, () => {
    const available = !!Ephemeris.sample(ephemeris, planets[2], epoch)
    if (available !== loaded) {
      loaded = available
      Placement.render(document.getElementById('solarPlacement'), Placement.overview(loaded))
    }
    // Reposition even when paused. Do not reset clocks or camera on a data arrival.
    if (!voyage?.active) for (const body of activeBodies) updatePlanetPosition(body)
  })
  for (const body of activeBodies) updatePlanetPosition(body)
}

function orbitPosition (body, axis) {
  const xyz = Ephemeris.sample(ephemeris, body, epoch)
  return xyz ? xyz.map(n => n * axis / body.orbit.a) : body.orbit.position(body.days, axis)
}

function updatePlanetPosition (planet) {
  const { mesh, orbit, days, axis, data, tail } = planet
  if (planet === systemHost) mesh.position.set(0, 0, 0)
  else mesh.position.fromArray(orbitPosition(planet, axis))
  if (tail) {
    const au = mesh.position.length() * orbit.a / axis
    const length = Math.max(0, 3.5 - au) * planet.radius * 9
    tail.position.copy(mesh.position)
    tail.quaternion.setFromUnitVectors(tailAxis, mesh.position.clone().normalize())
    tail.scale.set(length * 0.26, length, length * 0.26)
    tail.visible = mesh.visible && !inspection && length > 0
  }
  if (inspection?.planet !== planet) {
    if (planet === systemHost) mesh.quaternion.identity()
    else mesh.quaternion.copy(planet.axisRotation)
    if (data.spinHours) mesh.rotateY(2 * Math.PI * (days * 24 / data.spinHours % 1))
    else if (planet.host) mesh.rotateY(2 * Math.PI * (days / orbit.period % 1))
  }
}

function updateVisibility () {
  const showOrbits = document.getElementById('showOrbits').checked
  const showTrails = document.getElementById('showTrails').checked
  const dwarfs = document.getElementById('showDwarfs').checked
  const minor = document.getElementById('showMinor').checked
  const extra = document.getElementById('minorLabels').checked
  const showSolar = (!systemHost || !!flight) && !inspection
  // Mercury, Venus and small bodies stay under this group in close-up.
  solarGroup.visible = showSolar || inspection?.planet.mesh.parent === solarGroup
  moonGroup.visible = !!systemHost
  sun.visible = showSolar || inspection?.planet === star
  star.label.hidden = !showSolar || !!flight
  layerButtons.forEach(button => {
    button.setAttribute('aria-pressed', String(document.getElementById(button.dataset.layer).checked))
  })
  debris.show(showSolar, document.getElementById('orbitScale').value === 'compact')
  document.getElementById('systemView').hidden = !systemHost || !!inspection
  const active = new Set(activeBodies)
  bodies.forEach(planet => {
    const enabled = planet.minor ? minor : planet.data.type !== 'Dwarf planet' || dwarfs
    const visible = !inspection && (active.has(planet) ? !!systemHost || enabled : showSolar && !planet.host && enabled)
    const showPath = visible && planet !== systemHost
    const named = !planet.minor || extra || bodyGroup.value === planet.data.type
    planet.mesh.visible = visible || inspection?.planet === planet
    if (planet.mesh.visible) Surfaces.prepare(planet.mesh)
    planet.path.visible = showPath && showOrbits && named
    planet.trail.visible = showPath && showTrails && named
    if (!planet.trail.visible) planet.trail.geometry.setDrawRange(0, 0)
    if (planet.tail) planet.tail.visible = visible && planet.tail.scale.y > 0
    // In crowded systems keep the prominent labels and allow picking any moon.
    const quiet = planet.host?.dense && planet.data.simplified
    planet.named = visible && named && !quiet && !flight
    planet.label.hidden = !planet.named
  })
}

// Project into screen space so labels stay legible even directly overhead.
function positionPlanetLabels () {
  if (planetLabels.hidden || inspection || flight) return
  const { clientWidth: width, clientHeight: height } = renderer.domElement
  const focalLength = height * camera.projectionMatrix.elements[5] / 2
  const point = new THREE.Vector3()
  const sunRadius = sun.scale.x * focalLength / cameraDistance
  const occupied = systemHost ? [] : [{ x: width / 2, y: height / 2, w: sunRadius, h: sunRadius }]
  if (systemHost && !document.body.classList.contains('controls-hidden')) {
    occupied.push({ x: width / 2, y: height, w: width / 2, h: 92 })
    occupied.push({ x: width, y: 0, w: 275, h: 56 })
  }
  const visible = []
  if (!systemHost) {
    star.label.hidden = false
    visible.push({ x: width / 2, y: height / 2, radius: sunRadius, label: star.label, secondary: false })
  }

  // Reserve the projected disks before placing names around them.
  activeBodies.forEach(({ mesh, radius: bodyRadius, label, named, data }) => {
    if (!named && !(mesh.visible && data.model)) return
    point.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse)
    const radius = bodyRadius * focalLength / -point.z
    if (data.model && radius > 10) Surfaces.prepare(mesh, true)
    if (!named) return
    point.applyMatrix4(camera.projectionMatrix)
    label.hidden = Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1
    if (label.hidden) return

    const x = Math.round((point.x + 1) * width / 2)
    const y = Math.round((1 - point.y) * height / 2)
    occupied.push({ x, y, w: radius, h: radius })
    visible.push({ x, y, radius, label, secondary: !!data.simplified && activeBodies.length > 12 })
  })

  visible.sort((a, b) => Number(a.secondary) - Number(b.secondary))
  visible.forEach(({ x, y, radius, label, secondary }) => {
    const halfWidth = label.textContent.length * 4 + 3
    x = Math.max(halfWidth, Math.min(width - halfWidth, x))
    // Favor a nearby side label over a long line across neighboring disks.
    const limit = secondary ? radius + 22 : height
    for (let gap = Math.ceil(radius) + 10; gap < limit; gap += 16) {
      const side = gap + halfWidth - 5
      const slots = [[x, y - gap], [x, y + gap]]
      if (gap < radius + 16) slots.push([x - side, y], [x + side, y])
      for (const [column, row] of slots) {
        if (row < 8 || row > height - 8 || column < halfWidth || column > width - halfWidth) continue
        if (occupied.some(box =>
          Math.abs(box.x - column) < box.w + halfWidth && Math.abs(box.y - row) < box.h + 8
        )) continue

        occupied.push({ x: column, y: row, w: halfWidth, h: 8 })
        label.style.setProperty('--leader', Math.max(0, gap - radius - 10) + 'px')
        label.classList.toggle('below', row > y)
        label.style.transform = `translate(${column}px, ${row}px) translate(-50%, -50%)`
        return
      }
    }
    label.hidden = true
  })
}

function createStarField () {
  const starsGeo = new THREE.BufferGeometry()
  const starVertices = []
  const starColors = []

  for (let i = 0; i < 4600; i++) {
    const star = new THREE.Vector3().setFromSphericalCoords(
      360 + Math.random() * 120, Math.acos(2 * Math.random() - 1), Math.random() * Math.PI * 2
    )
    starVertices.push(star.x, star.y, star.z)

    // Random star colors
    const color = new THREE.Color()
    color.setHSL(Math.random() * 0.2 + 0.5, 0.55, Math.random() * 0.25 + 0.55)
    starColors.push(color.r, color.g, color.b)
  }

  starsGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(starVertices, 3)
  )
  starsGeo.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(starColors, 3)
  )

  const starsMat = new THREE.PointsMaterial({
    size: 1.0,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.8
  })

  const sky = new THREE.Points(starsGeo, starsMat)
  scene.add(sky)
  return sky
}

function browseCatalog () {
  const term = searchBodies.value.trim().toLowerCase()
  const group = bodyGroup.value
  let count = 0
  const aliases = { Sun: 'sol sunspots solar flare photosphere corona', Halley: '1p', '67P': 'churyumov gerasimenko', Moon: 'luna', Hiʻiaka: 'hiiaka hi’iaka hi\'iaka', 'MK 2': 'mk2 s/2015 (136472) 1' }
  for (const { row, data } of [star, ...bodies]) {
    const type = data.type || 'Planet'
    const text = [data.name, type, data.parent, aliases[data.name]].join(' ').toLowerCase()
    const selected = group === data.parent && systemHost && !systemHost.showAll && data.simplified
    const match = text.includes(term) || (term.startsWith('s/') &&
      data.name.toLowerCase().replaceAll(' ', '').includes(term.replaceAll(' ', '')))
    const visible = [type, data.parent, 'all'].includes(group) || (group === 'overview' && (type === 'Star' || type === 'Planet'))
    row.hidden = term ? !match : selected || !visible
    if (!row.hidden) count++
  }
  const inSystem = !term && group === systemHost?.data.name
  document.getElementById('resultCount').textContent = inSystem ? '' : count
  document.querySelector('.control-hint').textContent = inSystem
    ? moonStatus(systemHost) + '. Adjust individual orbit speeds below.'
    : 'Zoom into the Sun to explore a flare. Zoom toward a planet to see its moons.'
  document.getElementById('emptyResults').hidden = count > 0
  updateVisibility()
}

function moonStatus (host) {
  const total = host.data.info.moons ?? host.moons.length
  const noun = total === 1 ? 'moon' : 'moons'
  if (!total) return '0 known moons'
  const count = host.showAll ? host.moons.length : host.featured.length
  const shown = count === total ? 'showing all' : 'showing ' + count + ' selected moons'
  return `${total} known ${noun} · ${shown}`
}

function refreshSystem () {
  const host = systemHost
  const moons = (host.showAll ? host.moons : host.featured).slice().sort((a, b) => a.orbit.a - b.orbit.a)
  activeBodies = [host, ...moons]
  document.getElementById('systemTitle').textContent = host.data.name
  moonSummary.textContent = moonStatus(host)
  moonSelection.hidden = !host.dense
  moonSelection.textContent = host.showAll ? 'Selected only' : 'Show all ' + host.moons.length
  document.getElementById('infoPanel').textContent = host.data.name + ' · ' + moonStatus(host) +
    (host.showAll && host.dense ? '. Only the main moons are labeled. Use search to find any moon.' : '. Select a moon for a close-up.')
  setOrbitScale()
}

function switchSystem (host, animate = false) {
  leaveInspection()
  selectCameraView(null)
  const previous = systemHost
  flight = null
  if (previous) {
    solarGroup.add(previous.mesh)
    systemHost = null
    solarGroup.scale.setScalar(1)
    solarGroup.position.setScalar(0)
    activeBodies = solarBodies
    setOrbitScale()
    cameraDistance = solarView.distance
    cameraAngle = solarView.angle
    cameraPhi = solarView.phi
    Surfaces.inspect(null)
    updateCameraPosition()
  }
  document.body.classList.toggle('moon-system', !!host)
  if (host) {
    solarView = {
      position: host.mesh.position.clone(), radius: host.radius, axis: host.axis,
      angle: cameraAngle, phi: cameraPhi, distance: cameraDistance
    }
    systemHost = host
    scene.add(host.mesh)
    if (animate) flight = { progress: 0, start: performance.now(), entering: true }
    else moonGroup.scale.setScalar(1)
    refreshSystem()
    Surfaces.inspect(host.mesh)
  } else {
    document.getElementById('infoPanel').textContent = 'Choose an object to explore its surface.'
  }
}

function inspectPlanet (body) {
  if (!body) return
  // Zooming through the scene passes the moon system on the way to the body.
  const moons = solarRoutes.moons.get(body)
  spaceNav.go(moons && body !== systemHost ? moons : solarRoutes.objects.get(body))
}

function browseSystem (host, animate = true) {
  spaceNav.go(host ? solarRoutes.moons.get(host) : solarRoutes.system, animate)
}

function returnToSystem () {
  if (inspection) browseSystem(systemHost, false)
}

// Resolve the complete destination before changing the scene. A direct moon
// link needs its host and a surface link must not create an extra history step.
function openSolarRoute (route, animate) {
  loadPositions()
  voyage?.openSolar(route, animate)
  const body = route.body
  const parent = route.host || body?.host
  const host = parent || (body?.moons?.length ? body : null)
  const type = body?.data.type
  const group = route.group || parent?.data.name || (!type || type === 'Star' ? 'overview' : type)
  searchBodies.value = ''
  bodyGroup.value = group
  if (group === 'Dwarf planet') document.getElementById('showDwarfs').checked = true
  if (group === 'Asteroid' || group === 'Comet') document.getElementById('showMinor').checked = true

  if (animate && route === solarRoutes.system && systemHost && !inspection) {
    if (flight && !flight.entering) return
    selectCameraView(null)
    const progress = flight?.progress ?? 1
    flight = { from: progress, progress, start: performance.now(), entering: false, angle: cameraAngle, phi: cameraPhi }
  } else {
    if (body?.host && body.data.simplified) host.showAll = true
    if (host !== systemHost || (flight && !body) || (!host && !body)) {
      switchSystem(host, animate && !body)
    } else {
      leaveInspection()
      if (body?.host && !activeBodies.includes(body)) refreshSystem()
    }
  }
  browseCatalog()
  if (body) showBody(body)
  if (route.group || route.host) {
    // Make a linked list of moons or minor bodies visible on short screens.
    const panel = document.getElementById('mainPanel')
    panel.scrollTop = searchBodies.closest('.control-section').offsetTop - panel.querySelector('.location-bar').offsetHeight - 8
  }
}

function updateFlight () {
  const elapsed = Math.min(1, (performance.now() - flight.start) / 900)
  const progress = easeInOutCubic(elapsed)
  flight.progress = flight.entering ? progress : flight.from * (1 - progress)
  solarView.position.fromArray(orbitPosition(systemHost, solarView.axis))
  for (const body of solarBodies) {
    if (body !== systemHost) updatePlanetPosition(body)
  }
  systemHost.mesh.quaternion.identity().slerp(systemHost.axisRotation, 1 - flight.progress)
  systemHost.mesh.rotateY(2 * Math.PI * (systemHost.days * 24 / systemHost.data.spinHours % 1))
  if (flight.entering) {
    cameraPhi = THREE.MathUtils.lerp(solarView.phi, Math.PI / 3, progress)
  } else {
    cameraAngle = THREE.MathUtils.lerp(flight.angle, solarView.angle, progress)
    cameraPhi = THREE.MathUtils.lerp(flight.phi, solarView.phi, progress)
  }
  if (elapsed === 1) {
    if (!flight.entering) {
      switchSystem(null)
      browseCatalog()
      return
    }
    moonGroup.scale.setScalar(1)
    flight = null
    updateVisibility()
  }
  updateCameraPosition()
}

function setupControls () {
  const container = document.getElementById('planetControls')
  const systems = document.createElement('optgroup')
  systems.label = 'Moons by system'
  bodyGroup.appendChild(systems)

  const objects = [...bodies, star]
  objects.forEach((planet, i) => {
    const { data, moons } = planet
    const div = document.createElement('div')
    div.className = 'planet-control'
    planet.row = div
    const color = data.color.toString(16).padStart(6, '0')
    div.innerHTML = `
      <a class="planet-info" data-planet="${i}" title="Zoom in on ${data.name}" href="${solarRoutes.objects.get(planet).href}">
        <span class="planet-color" style="background-color: #${color}"></span>
        <span class="planet-name">${data.name}</span>
      </a>
    `
    if (moons?.length) {
      systems.appendChild(new Option(data.name + ' moons', data.name))
      const link = document.createElement('a')
      link.className = 'moon-btn'
      link.href = solarRoutes.moons.get(planet).href
      link.textContent = 'Moons'
      link.title = data.name + ' · ' + moons.length + (moons.length === 1 ? ' known moon' : ' known moons')
      link.setAttribute('aria-label', link.title)
      div.appendChild(link)
    }
    if (data.type) {
      const label = document.createElement('span')
      label.className = 'object-kind'
      label.textContent = data.parent || data.type
      div.appendChild(label)
    }
    if (!data.type || data.parent) {
      const speed = document.createElement('div')
      speed.className = 'speed-controls'
      speed.innerHTML = `
        <input type="range" class="speed-slider" id="speed-${i}"
          aria-label="${data.name} orbit speed" min="0" max="5" step="0.1" value="1">
        <div class="speed-value" id="display-${i}">1.0x</div>
      `
      speed.querySelector('input').addEventListener('input', e => {
        planet.speedMultiplier = e.target.valueAsNumber
        document.getElementById(`display-${i}`).textContent = planet.speedMultiplier.toFixed(1) + 'x'
      })
      div.appendChild(speed)
    }
    if (planet === star) container.prepend(div)
    else container.appendChild(div)
    const icon = div.querySelector('.planet-color')
    if (planet === star) icon.classList.add('sun-icon')
    else if (!data.procedural && data.name !== 'Titan') {
      icon.style.backgroundImage = `url(${Surfaces.previewURL(data.name)})`
      if (data.look.levels) icon.style.backgroundBlendMode = 'luminosity'
    }
    if (data.name === 'Titan') icon.style.backgroundImage = 'linear-gradient(#98715b, #f1b45d 50%, #d98d4b 88%, #7daccb)'
    planet.control = div.querySelector('.planet-info')
  })

  searchBodies.addEventListener('input', browseCatalog)
  bodyGroup.addEventListener('change', () => {
    const host = solarBodies.find(body => body.data.name === bodyGroup.value)
    if (host) browseSystem(host)
    else spaceNav.go(solarRoutes.groups.get(bodyGroup.value) || solarRoutes.system)
  })
  browseCatalog()
  layerButtons.forEach(button => {
    button.addEventListener('click', () => document.getElementById(button.dataset.layer).click())
  })
  datePicker.addEventListener('input', () => { pendingDate = true })
  document.getElementById('dateForm').addEventListener('submit', e => {
    e.preventDefault()
    if (!isPaused) togglePause()
    setEpoch(datePicker.valueAsNumber)
  })
  document.getElementById('nowBtn').addEventListener('click', () => setEpoch(Date.now()))
  document.getElementById('layers').addEventListener('change', updateVisibility)
  document.getElementById('backToSolar').addEventListener('click', () => browseSystem(null))
  document.getElementById('systemSurface').addEventListener('click', () => inspectPlanet(systemHost))
  document.getElementById('systemInfo').addEventListener('click', () => showPlanetInfo(systemHost))
  document.getElementById('solarIn').addEventListener('click', () => zoomBy(1.38))
  document.getElementById('solarOut').addEventListener('click', () => zoomBy(1 / 1.38))
  document.getElementById('systemIn').addEventListener('click', () => zoomBy(1.28))
  document.getElementById('systemOut').addEventListener('click', () => zoomBy(1 / 1.28))
  moonSelection.addEventListener('click', () => {
    systemHost.showAll = !systemHost.showAll
    searchBodies.value = ''
    bodyGroup.value = systemHost.data.name
    refreshSystem()
    browseCatalog()
  })

  document.getElementById('moonSpeed').addEventListener('input', e => {
    moonSpeed = e.target.valueAsNumber
    document.getElementById('moonSpeedValue').textContent = moonSpeed + '×'
  })
  document.getElementById('moonSpin').addEventListener('input', e => {
    moonSpin = e.target.valueAsNumber
    document.getElementById('moonSpinValue').textContent = moonSpin + '×'
    if (inspection?.planet.host) setSpin(moonSpin > 0)
  })

  // Global speed control
  document.getElementById('globalSpeed').addEventListener('input', e => {
    globalSpeedMultiplier = e.target.valueAsNumber
    document.getElementById('globalSpeedValue').textContent =
      globalSpeedMultiplier.toFixed(1) + 'x'
  })
}

function setupEventListeners () {
  // Keep Space available after a pointer click, while preserving Tab focus.
  document.addEventListener('click', e => {
    if (e.detail > 0) e.target.closest('button')?.blur()
  }, true)

  // Main control buttons
  document.getElementById('pauseBtn').addEventListener('click', togglePause)
  document.getElementById('resetBtn').addEventListener('click', resetSimulation)

  // View controls
  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => setCameraView(btn.dataset.view))
  })

  document.getElementById('orbitScale').addEventListener('change', setOrbitScale)
  document.getElementById('backToSystem').addEventListener('click', returnToSystem)
  for (const button of document.querySelectorAll('[data-solar]')) {
    button.addEventListener('click', () => Solar.select(button.dataset.solar))
  }
  JupiterWeather.setup()
  document.getElementById('stormFocus').addEventListener('click', () => focusStorm(!inspection.focused))
  document.getElementById('solarFocus').addEventListener('click', () => focusSun(!inspection.focused))
  document.getElementById('pauseSolar').addEventListener('click', Solar.toggleMotion)
  document.getElementById('solarSpeed').addEventListener('input', Solar.setSpeed)
  document.getElementById('triggerSolar').addEventListener('click', () => {
    focusSun(inspection.zoom > 1.6)
    Solar.trigger()
  })
  document.getElementById('playFlare').addEventListener('click', () => {
    // A replay belongs to the Earth-facing hemisphere, even after a spin.
    if (!inspection.transition && !inspection.focused) focusSun(inspection.zoom > 1.6)
    Solar.play()
  })
  document.getElementById('solarFrame').addEventListener('input', e => Solar.select('flare', e.target.valueAsNumber))
  document.getElementById('titanVisible').addEventListener('click', () => Surfaces.titanView(false))
  document.getElementById('titanInfrared').addEventListener('click', () => Surfaces.titanView(true))
  document.getElementById('planetDetails').addEventListener('click', () => showPlanetInfo(inspection.planet))
  document.getElementById('zoomIn').addEventListener('click', () => zoomBy(1.28))
  document.getElementById('zoomOut').addEventListener('click', () => zoomBy(1 / 1.28))
  document.getElementById('spinPlanet').addEventListener('click', () => setSpin(!inspection.spin))

  // Display options
  document
    .getElementById('showOrbits')
    .addEventListener('change', updateVisibility)
  document
    .getElementById('showNames')
    .addEventListener('change', togglePlanetNames)
  document
    .getElementById('showTrails')
    .addEventListener('change', toggleOrbitTrails)

  setupScreenControls()
  setupPointerControls()

  // Keyboard controls
  document.addEventListener('keydown', handleKeyboard)

  document.addEventListener('visibilitychange', () => clock.start())

  renderer.domElement.addEventListener('webglcontextrestored', () => clock.start())

  // The canvas also changes size when the panel is toggled.
  new ResizeObserver(resizeViewport).observe(document.getElementById('viewport'))

  // Modal controls
  document.querySelector('.close').addEventListener('click', closePlanetModal)
  window.addEventListener('click', e => {
    if (e.target === document.getElementById('planetModal')) {
      closePlanetModal()
    }
  })
}

function setupScreenControls () {
  const controls = document.getElementById('toggleControls')
  const fullscreen = document.getElementById('fullscreenBtn')
  const message = document.getElementById('fullscreenMessage')
  const root = document.documentElement
  const enter = root.requestFullscreen || root.webkitRequestFullscreen
  const exit = document.exitFullscreen || document.webkitExitFullscreen
  let messageTimer
  let idleTimer

  function revealControls () {
    if (!document.body.classList.contains('controls-hidden')) return
    document.body.classList.add('awake')
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => document.body.classList.remove('awake'), 2500)
  }
  document.addEventListener('pointermove', revealControls, { passive: true })
  document.addEventListener('pointerdown', revealControls, { passive: true })

  controls.addEventListener('click', () => {
    hideTooltip()
    const hidden = document.body.classList.toggle('controls-hidden')
    clearTimeout(idleTimer)
    document.body.classList.remove('awake')
    if (hidden) controls.blur()
    const label = hidden ? 'Show controls' : 'Hide controls'
    controls.setAttribute('aria-expanded', String(!hidden))
    controls.querySelector('span').textContent = label
    controls.title = label + ' (H)'
  })

  function isFullscreen () {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement)
  }

  function syncFullscreen () {
    const active = isFullscreen()
    fullscreen.classList.toggle('active', active)
    fullscreen.querySelector('span').textContent = active ? 'Exit fullscreen' : 'Fullscreen'
    fullscreen.title = active ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'
    message.textContent = ''
  }

  function showFullscreenError () {
    message.textContent = 'Fullscreen is unavailable in this browser or window.'
    clearTimeout(messageTimer)
    messageTimer = setTimeout(() => { message.textContent = '' }, 4000)
  }

  fullscreen.addEventListener('click', async () => {
    hideTooltip()
    if (!enter || !exit) return showFullscreenError()
    try {
      if (isFullscreen()) await exit.call(document)
      else await enter.call(root)
    } catch {
      showFullscreenError()
    }
  })

  // Native exits, including Escape, must update the button as well.
  document.addEventListener('fullscreenchange', syncFullscreen)
  document.addEventListener('webkitfullscreenchange', syncFullscreen)
  document.addEventListener('webkitfullscreenerror', showFullscreenError)
  syncFullscreen()
}

function showBody (planet) {
  selectCameraView(null)
  if (flight) {
    flight = null
    moonGroup.scale.setScalar(1)
    updateCameraPosition()
  }
  const { name, obliquity, surface } = planet.data
  // Start on the better imaged hemisphere for spacecraft mosaics with gaps.
  const longitude = {
    Sun: 0, Earth: -2.24, Mars: -1.5, Pluto: 1.66, Eros: 0,
    Haumea: 0, '67P': 0, Phobos: -0.7, Deimos: 0, Halley: 0, Nix: 0
  }[name] ?? (planet.data.procedural && !planet.data.model ? 0.16 : -1.57)
  const latitude = planet.data.parent === 'Uranus' && !planet.data.procedural ? -1.15
    : { Sun: 0, Pluto: 0.37, Triton: -0.78, Charon: 0.64, Saturn: 0.4, Haumea: 0.25, Titan: 0.21 }[name] ?? 0.12
  inspection = {
    planet,
    progress: 0,
    started: performance.now(),
    zoom: 1,
    orientation: new THREE.Quaternion().setFromEuler(new THREE.Euler(
      latitude, longitude, name === 'Pluto' ? 0 : -obliquity * radians, 'ZXY'
    ))
  }
  setSpin(!!planet.host && moonSpin > 0)
  document.getElementById('moonSpinControl').hidden = !planet.host
  document.getElementById('titanSpectrum').hidden = name !== 'Titan'
  document.getElementById('jupiterTools').hidden = name !== 'Jupiter'
  if (name === 'Jupiter') {
    setFeatureFocus(false)
    // Preserve the incoming hemisphere, then turn toward the storm as we zoom.
    inspection.arrival = camera.quaternion.clone().invert().multiply(planet.mesh.quaternion)
    inspection.trackStorm = true
  }
  document.body.classList.add('inspecting')
  document.getElementById('planetView').hidden = false
  document.getElementById('focusName').textContent = name
  document.getElementById('surfaceType').textContent = surface || ''
  document.getElementById('focusMoons').textContent = planet.moons?.length ? moonStatus(planet) : ''
  document.getElementById('backToSystem').textContent = systemHost ? '← Moons' : '← System'
  document.getElementById('backToSystem').title = 'Back to ' + (systemHost?.data.name || 'solar system') + ' (Esc)'
  document.getElementById('infoPanel').textContent = planet.data.info.facts
  planet.control.setAttribute('aria-current', 'page')
  if (planet === star) {
    setFeatureFocus(false)
    Solar.enter(sun, Surfaces.base)
  } else Surfaces.inspect(planet.mesh)
  updateVisibility()
  updateInspection(0)
}

function setFeatureFocus (active) {
  inspection.focused = active
  if (inspection.planet === planets[4]) {
    const button = document.getElementById('stormFocus')
    button.textContent = active ? 'Full Jupiter' : 'Great Red Spot'
    button.title = active ? 'Restore the full disk' : 'Zoom to the Great Red Spot'
    return
  }
  const button = document.getElementById('solarFocus')
  button.textContent = active ? 'Full Sun' : 'Find spot'
  button.title = active ? 'Restore the full disk' : 'Center active region 3842'
}

function focusStorm (active) {
  inspection.trackStorm = true
  const angles = JupiterWeather.orientation(inspection.planet.data, active ? 5 : 1)
  const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles, 'ZXY'))
  focusFeature(active, target)
}

function focusSun (active) {
  // AR 3842, measured relative to disk center in the aligned SDO exposures.
  const region = Solar.spotDirection()
  const target = new THREE.Quaternion()
  if (active) target.setFromUnitVectors(region, new THREE.Vector3(0, 0, 1))
  focusFeature(active, target)
}

function focusFeature (active, target) {
  const view = inspection
  view.zoomGoal = null
  setSpin(false)
  setFeatureFocus(active)
  view.transition = {
    start: performance.now(), from: view.orientation.clone(), target,
    zoom: view.zoom, end: active ? 5 : 1
  }
}

function setSpin (spin) {
  if (spin) {
    inspection.trackStorm = false
    inspection.transition = null
    if (inspection.focused) setFeatureFocus(false)
  }
  inspection.spin = spin
  document.getElementById('spinPlanet').setAttribute('aria-pressed', String(spin))
}

function updateInspection (seconds) {
  const view = inspection
  if (view.zoomGoal != null) {
    view.zoom = easeZoom(view.zoom, view.zoomGoal, seconds)
    if (view.zoom === view.zoomGoal) view.zoomGoal = null
  }
  const elapsed = (performance.now() - view.started) / 850
  view.progress = easeInOutCubic(Math.min(1, elapsed))
  if (view.transition) {
    const change = view.transition
    const t = easeInOutCubic(Math.min(1, (performance.now() - change.start) / 670))
    view.orientation.copy(change.from).slerp(change.target, t)
    view.zoom = change.zoom * Math.pow(change.end / change.zoom, t)
    if (t === 1) view.transition = null
  } else if (view.trackStorm && view.trackedZoom !== view.zoom) {
    const angles = JupiterWeather.orientation(view.planet.data, view.zoom)
    view.orientation.setFromEuler(new THREE.Euler(...angles, 'ZXY'))
    if (view.progress < 1) view.orientation.slerp(view.arrival, 1 - view.progress)
    else view.trackedZoom = view.zoom
    if (view.focused !== (view.zoom >= 4)) setFeatureFocus(view.zoom >= 4)
  }
  if (view.planet === star) Solar.advance(seconds, view.spin ? seconds * 0.16 : 0)
  if (view.spin) {
    const rate = view.planet.host ? moonSpin : 1
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), seconds * 0.16 * rate)
    view.orientation.multiply(turn)
  }
  updateCameraPosition()
  view.planet.mesh.quaternion.copy(camera.quaternion).multiply(view.orientation)
}

function rotatePlanet (dx, dy) {
  inspection.trackStorm = false
  inspection.transition = null
  if (inspection.focused) setFeatureFocus(false)
  const { clientWidth, clientHeight } = renderer.domElement
  const speed = 3 / (Math.min(clientWidth, clientHeight) * inspection.zoom)
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(dy * speed, dx * speed, 0))
  inspection.orientation.premultiply(turn).normalize()
  setSpin(false)
}

function leaveInspection () {
  if (!inspection) return
  const { planet } = inspection
  inspection = null
  planet.control.removeAttribute('aria-current')
  Surfaces.inspect(systemHost?.mesh)
  document.body.classList.remove('inspecting')
  document.getElementById('planetView').hidden = true
  if (planet === star) {
    Solar.leave()
    sun.rotation.set(0, simulationTime * 2 * Math.PI / 25, 0)
  } else updatePlanetPosition(planet)
  updateVisibility()
  updateCameraPosition()
}

function zoomBy (factor) {
  if (voyage?.active) return voyage.zoom(factor)
  if (inspection) {
    inspection.transition = null
    const max = inspection.planet === star || inspection.planet === planets[4] ? 12 : inspection.planet.data.ringSize ? 7.5 : 3.25
    const next = (inspection.zoomGoal ?? inspection.zoom) * factor
    if (!systemHost && next < 0.55) return returnToSystem()
    if (systemHost && next < 0.55) {
      if (inspection.planet === systemHost) {
        // Preserve apparent size when leaving the 45-degree surface lens.
        const r = systemHost.radius
        const distance = camera.position.length()
        const lensRatio = Math.tan(22.5 * radians) / Math.tan(37.5 * radians)
        cameraDistance = Math.hypot(r, Math.sqrt(Math.max(0, distance ** 2 - r ** 2)) * lensRatio)
      }
      return returnToSystem()
    }
    inspection.zoomGoal = THREE.MathUtils.clamp(next, 0.55, max)
    if (reducedMotion.matches) inspection.zoom = inspection.zoomGoal
  } else {
    const start = zoomTarget ?? cameraDistance
    selectCameraView(null)
    const min = document.getElementById('orbitScale').value === 'au' ? 0.6 : 4
    const next = start / factor
    const limit = document.getElementById('orbitScale').value === 'au' ? 222 : 120
    if (!systemHost && !voyage && factor < 1 && next > limit * .74) {
      prepareRoute(solarRoutes.system.parent.href)?.catch(() => {})
    }
    if (!systemHost && factor < 1 && next > limit) {
      return spaceNav.go(solarRoutes.system.parent)
    }
    // Carry the approach into the cloud view when Jupiter fills the frame.
    if (systemHost === planets[4] && !flight && factor > 1 && next < systemHost.radius * 2.05) {
      return inspectPlanet(systemHost)
    }
    if (systemHost && factor < 1 && next > systemDistance * 1.2) {
      browseSystem(null)
      return
    }
    zoomTarget = THREE.MathUtils.clamp(next, systemHost ? systemHost.radius * 1.1 : min, 255)
    return
  }
  updateCameraPosition()
}

function setupPointerControls () {
  const canvas = renderer.domElement
  const pointer = new THREE.Vector2()
  const raycaster = new THREE.Raycaster()
  let drag = null
  let pendingSelection = null
  const touches = new Map()
  let pinchDistance = 0
  let pinchCenter = null
  let pinchRoute

  function touchDistance () {
    const [a, b] = touches.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  function bodyAt (event) {
    if (voyage?.active) return voyage.pick(event)
    const rect = canvas.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = 1 - ((event.clientY - rect.top) / rect.height) * 2
    raycaster.setFromCamera(pointer, camera)
    const targets = activeBodies.map(planet => planet.mesh).filter(mesh => mesh.visible)
    if (sun.visible) targets.push(sun)
    return raycaster.intersectObjects(targets, false)[0]?.object
  }

  function inspectMesh (target) {
    if (voyage?.active) return voyage.activate(target)
    inspectPlanet(target === sun ? star : activeBodies.find(planet => planet.mesh === target))
  }

  function zoomAt (event, factor) {
    if (voyage?.active) return voyage.zoom(factor, event)
    if (!inspection && !flight && factor > 1) {
      const target = bodyAt(event)
      if (target && target !== systemHost?.mesh) {
        inspectMesh(target)
        return
      }
    }
    zoomBy(factor)
  }

  function endDrag () {
    drag = null
    document.body.classList.remove('grabbing')
  }

  function startTouch (e) {
    if (e.pointerType !== 'touch') return false
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size < 2) return false
    pendingSelection = null
    endDrag()
    const [a, b] = touches.values()
    pinchCenter = { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }
    pinchDistance = touchDistance()
    pinchRoute = document.body.classList.contains('deep-view') ? location.hash : null
    // A pinch may straddle a planet name and the canvas. Keep both fingers
    // captured even when the label disappears during the flight.
    for (const id of touches.keys()) canvas.setPointerCapture(id)
    return true
  }

  const stellarLabels = document.getElementById('stellarLabels')
  stellarLabels.addEventListener('pointerdown', startTouch)
  stellarLabels.addEventListener('pointerup', e => touches.delete(e.pointerId))
  stellarLabels.addEventListener('pointercancel', e => touches.delete(e.pointerId))
  planetLabels.addEventListener('pointerdown', startTouch)
  planetLabels.addEventListener('pointerup', e => touches.delete(e.pointerId))
  planetLabels.addEventListener('pointercancel', e => touches.delete(e.pointerId))

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || startTouch(e)) return
    if (!e.isPrimary) return
    pendingSelection = null
    hideTooltip()
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  })

  canvas.addEventListener('pointermove', e => {
    if (touches.has(e.pointerId) && touches.size >= 2) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const distance = touchDistance()
      if (distance && pinchDistance) {
        // A continuous pinch should not activate another destination as
        // soon as the first one opens, even with reduced motion enabled.
        if (pinchRoute && pinchRoute !== location.hash) return
        if (pinchCenter) zoomAt(pinchCenter, distance / pinchDistance)
        else zoomBy(distance / pinchDistance)
        if (!pinchRoute) pinchCenter = null
      }
      pinchDistance = distance
      return
    }
    if (!drag) {
      if (voyage?.active) {
        canvas.style.cursor = voyage.pick(e) ? 'zoom-in' : ''
      } else if (!inspection && e.pointerType === 'mouse') {
        canvas.style.cursor = ''
        updateTooltip(e, bodyAt(e))
      }
      return
    }
    if (drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return
      drag.moved = true
      document.body.classList.add('grabbing')
      selectCameraView(null)
    }
    if (voyage?.active) {
      voyage.rotate(dx, dy)
    } else if (inspection) {
      rotatePlanet(dx, dy)
    } else {
      cameraAngle -= dx * 0.01
      cameraPhi = Math.max(0.1, Math.min(Math.PI - 0.1, cameraPhi - dy * 0.01))
      updateCameraPosition()
    }
    drag.x = e.clientX
    drag.y = e.clientY
  })

  canvas.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return
    if (!inspection && !drag.moved) pendingSelection = bodyAt(e)
    endDrag()
  })

  // Consume the click before exposing any close-up controls under the pointer.
  canvas.addEventListener('click', () => {
    const body = pendingSelection
    pendingSelection = null
    if (body) inspectMesh(body)
  })

  canvas.addEventListener('lostpointercapture', e => {
    touches.delete(e.pointerId)
    if (drag?.id === e.pointerId) endDrag()
  })
  window.addEventListener('blur', () => {
    touches.clear()
    endDrag()
  })
  canvas.addEventListener('pointerleave', hideTooltip)

  canvas.addEventListener('wheel', e => {
    e.preventDefault()
    if (!e.deltaY) return
    zoomAt(e, 1.13 ** wheelStep(e))
  }, { passive: false })
}

function hideTooltip () {
  document.getElementById('tooltip').style.display = 'none'
}

function updateTooltip (e, object) {
  if (!object) return hideTooltip()
  const tooltip = document.getElementById('tooltip')
  tooltip.querySelector('.tooltip-title').textContent = object.name
  tooltip.querySelector('.tooltip-details').textContent = object === sun
    ? 'Our star · Zoom in for sunspots and the X9.0 flare'
    : object.userData.type
      ? [object.userData.type, object.userData.parent, object.userData.info.diameter].filter(Boolean).join(' • ')
      : `Distance: ${object.userData.info.distance} • Day: ${object.userData.info.day}`
  tooltip.style.display = 'block'
  const x = Math.min(e.clientX + 15, window.innerWidth - tooltip.offsetWidth - 8)
  const y = Math.min(e.clientY + 15, window.innerHeight - tooltip.offsetHeight - 8)
  tooltip.style.left = x + 'px'
  tooltip.style.top = y + 'px'
}

function handleKeyboard (e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (e.target === searchBodies || e.target === datePicker || e.target.id === 'starSearch' || e.target.id === 'holeSearch') return
  if (document.querySelector('dialog[open]')) return
  if (e.code === 'Space') {
    if (e.target.matches?.('input[type="checkbox"], button, select')) return
    e.preventDefault()
    if (!e.repeat) {
      if (voyage?.exploring) voyage.toggle()
      else togglePause()
    }
    return
  }
  if (['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'].includes(e.code)) {
    zoomBy(['Equal', 'NumpadAdd'].includes(e.code) ? 1.15 : 1 / 1.15)
    return
  }
  if (e.repeat) return
  if (voyage?.exploring && !['KeyH', 'KeyF'].includes(e.code)) {
    if (e.code === 'Escape') voyage.back()
    else if (e.code === 'KeyR') resetSimulation()
    return
  }
  switch (e.code) {
    case 'Escape':
      if (inspection) returnToSystem()
      else if (systemHost) browseSystem(null)
      break
    case 'KeyH':
      document.getElementById('toggleControls').click()
      break
    case 'KeyF':
      document.getElementById('fullscreenBtn').click()
      break
    case 'KeyR':
      resetSimulation()
      break
    case 'Digit1':
      setCameraView('default')
      break
    case 'Digit2':
      setCameraView('top')
      break
    case 'Digit3':
      setCameraView('side')
      break
  }
}

function togglePause () {
  isPaused = !isPaused
  if (!isPaused) clock.start()
  const btn = document.getElementById('pauseBtn')
  if (isPaused) {
    btn.innerHTML =
      '<span class="btn-icon">▶️</span><span class="btn-text">Resume</span>'
    btn.classList.add('pause')
  } else {
    btn.innerHTML =
      '<span class="btn-icon">⏸️</span><span class="btn-text">Pause</span>'
    btn.classList.remove('pause')
  }
}

function resetSimulation () {
  browseSystem(null, false)
  moonSpeed = moonSpin = 1
  for (const id of ['moonSpeed', 'moonSpin']) {
    document.getElementById(id).value = 1
    document.getElementById(id + 'Value').textContent = '1×'
  }
  bodies.forEach((planet, i) => {
    if (planet.dense) planet.showAll = false
    if (planet.data.type && !planet.host) return
    planet.speedMultiplier = 1
    document.getElementById(`speed-${i}`).value = 1
    document.getElementById(`display-${i}`).textContent = '1.0x'
  })
  globalSpeedMultiplier = 1.0
  document.getElementById('globalSpeed').value = 1.0
  document.getElementById('globalSpeedValue').textContent = '1.0x'
  setEpoch(initialEpoch)
}

function selectCameraView (view) {
  zoomTarget = null
  hideTooltip()
  if (cameraAnimation !== null) {
    cancelAnimationFrame(cameraAnimation)
    cameraAnimation = null
  }
  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view)
  })
}

function setCameraView (view) {
  returnToSystem()
  selectCameraView(view)
  const duration = 1000 // Animation duration in ms
  let targetDistance, targetAngle, targetPhi

  switch (view) {
    case 'fit': {
      const farthest = Math.max(...activeBodies.filter(body => body.mesh.visible)
        .map(body => body.axis * (1 + body.orbit.e) + body.radius))
      targetDistance = Math.max(12, farthest * 1.77)
      targetAngle = cameraAngle
      targetPhi = cameraPhi
      break
    }
    case 'top':
      targetDistance = 60
      targetAngle = cameraAngle // Keep current horizontal angle
      targetPhi = 0.1 // Almost straight down
      break
    case 'side':
      targetDistance = 60
      targetAngle = cameraAngle // Keep current horizontal angle
      targetPhi = Math.PI / 2 // Side view
      break
    default: // Slight angle for nice default view
      targetDistance = systemHost ? systemDistance : 56
      targetAngle = 0.5
      targetPhi = Math.PI / 3 // 60 degrees from top
  }

  // Store initial values
  const startDistance = cameraDistance
  const startAngle = cameraAngle
  const startPhi = cameraPhi
  const turn = targetAngle - startAngle
  const shortestTurn = Math.atan2(Math.sin(turn), Math.cos(turn))

  // Smooth camera transition
  const startTime = performance.now()
  function animateCamera () {
    const elapsed = performance.now() - startTime
    const progress = Math.min(elapsed / duration, 1)
    const eased = easeInOutCubic(progress)

    // Interpolate spherical coordinates
    cameraDistance = startDistance + (targetDistance - startDistance) * eased
    cameraAngle = startAngle + shortestTurn * eased
    cameraPhi = startPhi + (targetPhi - startPhi) * eased

    // Update camera position using spherical coordinates
    updateCameraPosition()

    cameraAnimation = progress < 1 ? requestAnimationFrame(animateCamera) : null
  }
  animateCamera()
}

function easeInOutCubic (t) {
  return t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1
}

function togglePlanetNames () {
  planetLabels.hidden = !document.getElementById('showNames').checked
}

function toggleOrbitTrails () {
  updateVisibility()
  activeBodies.forEach(({ trail }) => {
    // Start a fresh segment after any gap in recording.
    trail.geometry.setDrawRange(0, 0)
  })
}

function showPlanetInfo (planet) {
  const { data, orbit } = planet
  const modal = document.getElementById('planetModal')
  const title = document.getElementById('modalTitle')
  const body = document.getElementById('modalBody')

  const { name, info, obliquity } = data
  title.textContent = name
  const solar = planet === star ? Solar.details() : null
  if (solar) {
    body.innerHTML = `
      <div class="planet-facts">
        <div>Diameter · ${info.diameter}<br>Photosphere · ≈ 5,500 °C</div>
        <div>Equatorial rotation · ≈ 25 days<br>Polar rotation · ≈ 36 days</div>
      </div>
      <p>${solar.explanation}</p>
      <p>The front shows October 3, 2024. To make a rotating globe, the sides blend in images from September 24 and October 12. Features change between observations. The globe approximates the depth of atmospheric structures.</p>
    `
  } else if (data.elements) {
    const distance = value => data.parent
      ? Math.round(value).toLocaleString('en-US') + ' km'
      : value.toFixed(3) + ' AU'
    const center = data.parent || 'Sun'
    body.innerHTML = `
      <div class="planet-facts">
        <div>
          <strong>${data.type} · orbits ${center}</strong><br>
          ${data.look.dimensions ? 'Approx. dimensions · ' + data.look.dimensions + ' km'
            : data.diameter ? 'Mean diameter · ' + info.diameter : 'Diameter unavailable'}<br>
          ${data.type === 'Dwarf planet' ? moonStatus(planet) + '<br>' : ''}
          Orbital period · ${orbit.period.toLocaleString('en-US', { maximumFractionDigits: 5 })} days<br>
          Semimajor axis · ${distance(orbit.a)}<br>
          ${data.spinHours ? 'Rotation · ' + data.spinHours.toFixed(2) + ' hours' : ''}
        </div>
        <div>
          Nearest · ${distance(orbit.a * (1 - orbit.e))}<br>
          Farthest · ${distance(orbit.a * (1 + orbit.e))}<br>
          Eccentricity · ${orbit.e.toFixed(5)}<br>
          Inclination · ${orbit.tilt.toFixed(2)}° (${data.plane || 'ecliptic'})
        </div>
      </div>
      <p>${info.facts}</p>
    `
  } else {
    body.innerHTML = `
      <div class="planet-facts">
        <div>
          <strong>Diameter:</strong> ${info.diameter}<br>
          <strong>Rotation period:</strong> ${info.day}<br>
          <strong>Axial tilt:</strong> ${obliquity}°<br>
          <strong>${moonStatus(planet)}</strong>
        </div>
        <div>
          <strong>Orbital period:</strong> ${info.year}<br>
          <strong>Semimajor axis:</strong> ${orbit.a.toFixed(4)} AU<br>
          <strong>Eccentricity:</strong> ${orbit.e.toFixed(5)}<br>
          <strong>Inclination:</strong> ${Math.abs(orbit.tilt).toFixed(3)}°
        </div>
      </div>
      <p><strong>Mean distance:</strong> ${info.distance}<br>${info.facts}</p>
    `
  }

  if (planet === planets[4]) {
    const explanation = document.createElement('p')
    explanation.textContent = 'Cloud bands move east and west relative to Jupiter’s rotation. The model blends measured jet speeds between latitudes. The Great Red Spot spins counterclockwise, with a faster rim and slower core. At 1×, one second represents eight Earth hours and the rim turns once in about 13.5 seconds. The colors and motion are simulated using historical observations.'
    body.appendChild(explanation)
  }
  const details = document.createElement('small')
  details.textContent = solar ? 'Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.' : (planet.mesh.material.uniforms.seeThrough?.value
    ? 'Near-infrared brightness at 938 nm, separate from visible color' : data.surface)
  for (const [label, href] of solar?.sources || Appearance.sources(data)) {
    const link = document.createElement('a')
    link.textContent = label
    link.href = href
    link.target = '_blank'
    link.rel = 'noopener'
    details.append(' · ', link)
  }
  const placement = document.createElement('div')
  Placement.render(placement, Placement.solar(planet, epoch, document.getElementById('orbitScale').value === 'compact', ephemeris))
  body.append(placement, details)
  hideTooltip()
  modal.showModal()
  modal.scrollTop = 0

  // Update info panel
  document.getElementById('infoPanel').innerHTML = `
    <strong>${name}</strong><br>
    ${info.facts}
  `
}

function closePlanetModal () {
  document.getElementById('planetModal').close()
}

function updateStats () {
  frameCount++
  const now = performance.now()

  if (now >= lastFpsTime + 1000) {
    currentFps = Math.round((frameCount * 1000) / (now - lastFpsTime))
    document.getElementById('fpsCounter').textContent = currentFps
    frameCount = 0
    lastFpsTime = now
  }

  const day = Math.floor(epoch / 86400000 + simulationTime)
  if (day !== lastDay) {
    lastDay = day
    const iso = new Date(day * 86400000).toISOString().slice(0, 10)
    document.getElementById('currentDate').textContent = iso
    if (!pendingDate && document.activeElement !== datePicker) datePicker.value = iso
  }
  const elapsed = Math.floor(simulationTime) + ' d'
  const counter = document.getElementById('timeCounter')
  if (counter.textContent !== elapsed) counter.textContent = elapsed
}

function updateOrbitTrail (planet) {
  const geometry = planet.trail.geometry
  const positions = geometry.getAttribute('position')
  let count = geometry.drawRange.count
  if (count === positions.count) {
    positions.array.copyWithin(0, 3)
    count--
  }
  const { x, y, z } = planet.mesh.position
  positions.setXYZ(count, x, y, z)
  positions.needsUpdate = true
  geometry.setDrawRange(0, count + 1)
}

function setResolution () {
  const { clientWidth: w, clientHeight: h } = renderer.domElement
  const ratio = pixelRatio(w, h, devicePixelRatio || 1, quality, frameBudget.level)
  if (Math.abs(ratio - renderer.getPixelRatio()) < .005) return
  renderer.setPixelRatio(ratio)
  debris?.resolution(ratio)
  voyage?.resize()
}

function resizeViewport () {
  const { clientWidth: width, clientHeight: height } = renderer.domElement
  if (!width || !height) return
  hideTooltip()
  camera.aspect = width / height
  camera.zoom = Math.min(1, camera.aspect)
  camera.updateProjectionMatrix()
  setResolution()
  renderer.setSize(width, height, false)
  voyage?.resize()
  updateCameraPosition()
}

function animate () {
  requestAnimationFrame(animate)

  const seconds = clock.getDelta()
  if (document.hidden) return
  if (quality === 'auto' && frameBudget.sample(seconds * 1000)) setResolution()
  if (voyage?.active) {
    voyage.draw(seconds)
    return
  }
  const delta = seconds * globalSpeedMultiplier
  if (!isPaused && !document.hidden && delta > 0) {
    simulationTime += delta
    if (inspection?.planet !== star) sun.rotation.y += delta * 2 * Math.PI / 25
    for (const body of bodies) body.days += delta * body.speedMultiplier * (body.host ? moonSpeed : 1)
    for (const planet of activeBodies) {
      if (planet.speedMultiplier === 0 || (planet.host && moonSpeed === 0)) continue
      updatePlanetPosition(planet)
      if (planet.trail.visible) updateOrbitTrail(planet)
    }
  }
  if (zoomTarget !== null) {
    cameraDistance = reducedMotion.matches ? zoomTarget : easeZoom(cameraDistance, zoomTarget, seconds)
    if (Math.abs(cameraDistance - zoomTarget) < 0.001) {
      cameraDistance = zoomTarget
      zoomTarget = null
    }
    updateCameraPosition()
  }
  if (flight) updateFlight()
  if (sun.visible && !inspection) {
    if (!isPaused && !document.hidden) {
      sun.material.uniforms.seconds.value += Math.min(seconds, .1)
    }
    const jupiter = systemHost === planets[4] ? solarView.position : planets[4].mesh.position
    debris.update((epoch - initialEpoch) / 86400000 + simulationTime, jupiter)
  }
  if (!document.hidden && systemHost === planets[4] && systemHost.mesh.visible) {
    JupiterWeather.advance(systemHost.mesh.material.uniforms, seconds)
  }
  if (inspection) updateInspection(seconds)

  updateStats()
  renderer.render(scene, camera)
  positionPlanetLabels()
}

init()
