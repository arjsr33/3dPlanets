// Enhanced Solar System Simulator
let scene, camera, renderer, sun, clock
const planets = []
const bodies = []
let solarBodies, activeBodies, debris
let systemHost = null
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
  if (!window.THREE) {
    showLoadingError('Could not load Three.js. Check your connection and reload.')
    return
  }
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

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  document.getElementById('viewport').appendChild(renderer.domElement)
  resizeViewport()

  clock = new THREE.Clock()

  sun = Surfaces.createSun()
  scene.add(sun)
  debris = createDebris(scene, renderer.getPixelRatio())
  createPlanets()
  createStarField()
  setupControls()
  setupEventListeners()

  lastFpsTime = performance.now()
  animate()
  hideLoadingScreen()
}

function updateCameraPosition () {
  const center = new THREE.Vector3()
  let distance = cameraDistance
  let fov = 75
  if (inspection) {
    const { planet, progress, zoom } = inspection
    const { clientWidth, clientHeight } = renderer.domElement
    const fraction = THREE.MathUtils.clamp((clientHeight - 155) /
      Math.min(clientHeight, clientWidth), 0.44, 0.75)
    const fit = Math.hypot(1, 1 / (Math.tan(22.5 * radians) * fraction))
    const range = fit * (planet.data.name === 'Saturn' ? 2.2 : 1)
    // Keep the lens outside even the equatorial radius and the near clip plane.
    const close = planet.radius * Math.max(1.08, range / zoom)
    center.copy(planet.mesh.position).multiplyScalar(Math.min(1, progress * 1.55))
    distance = THREE.MathUtils.lerp(cameraDistance, close, progress)
    fov = THREE.MathUtils.lerp(75, 45, progress)
  }
  const near = inspection ? inspection.planet.radius * 0.02 : 0.05
  if (camera.fov !== fov || camera.near !== near) {
    camera.fov = fov
    camera.near = near
    camera.updateProjectionMatrix()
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

function createPlanets () {
  const records = [...planetData, ...Catalog]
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
    scene.add(mesh, path, trail)

    const label = document.createElement('button')
    label.textContent = data.name
    label.title = 'Zoom in on ' + data.name
    planetLabels.appendChild(label)
    const state = { mesh, data, minor, path, trail, label, days: 0, speedMultiplier: 1 }
    if (data.type === 'Comet') {
      state.tail = createCometTail()
      scene.add(state.tail)
    }
    if (data.type) label.className = minor ? 'small-name' : 'world-name'
    else planets.push(state)
    bodies.push(state)
    label.addEventListener('click', () => inspectPlanet(state))
    label.addEventListener('wheel', e => {
      if (e.deltaY < 0) inspectPlanet(state)
      else if (e.deltaY > 0) zoomBy(1 / 1.13)
    })
  })
  solarBodies = bodies.filter(body => !body.data.parent)
  solarBodies.forEach(host => {
    host.moons = bodies.filter(body => body.data.parent === host.data.name)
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

function setOrbitScale () {
  const compact = document.getElementById('orbitScale').value === 'compact'
  sun.scale.setScalar(compact ? 1.8 : 0.15)
  const moons = systemHost?.moons
  const kmScale = moons && 30 / Math.max(...moons.map(({ orbit }) => orbit.a * (1 + orbit.e)))
  activeBodies.forEach((planet, index) => {
    const { orbit, data, mesh, path, trail } = planet
    if (planet === systemHost) {
      planet.axis = 0
      const radiusKm = data.diameter ? data.diameter / 2 : data.equatorial
      const limit = moons[0].orbit.a * kmScale * (data.name === 'Saturn' ? 0.35 : 0.7)
      planet.radius = compact ? 2.6 : Math.min(2.6, radiusKm * kmScale * 2, limit)
    } else if (planet.host) {
      const compactAxis = moons.length === 1 ? 16 : 8 + 21 * (index - 1) / (moons.length - 1)
      planet.axis = compact ? compactAxis : orbit.a * kmScale
      planet.radius = compact ? data.displayRadius : Math.min(data.displayRadius, planet.axis * 0.048)
    } else {
      planet.axis = compact ? data.compactAxis : orbit.a
      planet.radius = compact ? data.displayRadius : data.displayRadius * Math.min(0.5, orbit.a * 0.1)
    }
    mesh.material.uniforms.localSystem.value = !!systemHost
    mesh.scale.set(1, data.polar / data.equatorial, data.depth ?? 1).multiplyScalar(planet.radius)
    if (planet !== systemHost) {
      const points = Array.from({ length: 512 }, (_, j) =>
        new THREE.Vector3().fromArray(orbit.point(2 * Math.PI * j / 512, planet.axis)))
      path.geometry.dispose()
      path.geometry = new THREE.BufferGeometry().setFromPoints(points)
    }
    trail.geometry.setDrawRange(0, 0)
    updatePlanetPosition(planet)
  })
  if (!inspection) cameraDistance = systemHost ? 46 : 56
  updateCameraPosition()
  updateVisibility()
}

const tailAxis = new THREE.Vector3(0, -1, 0)
function updatePlanetPosition (planet) {
  const { mesh, orbit, days, axis, data, tail } = planet
  if (planet === systemHost) mesh.position.set(0, 0, 0)
  else mesh.position.fromArray(orbit.position(days, axis))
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
  sun.visible = !systemHost && !inspection
  layerButtons.forEach(button => {
    button.setAttribute('aria-pressed', String(document.getElementById(button.dataset.layer).checked))
  })
  debris.show(sun.visible, document.getElementById('orbitScale').value === 'compact')
  document.getElementById('systemView').hidden = !systemHost || !!inspection
  bodies.forEach(planet => {
    const enabled = systemHost || (planet.minor ? minor : planet.data.type !== 'Dwarf planet' || dwarfs)
    const visible = !inspection && activeBodies.includes(planet) && !!enabled
    const showPath = visible && planet !== systemHost
    const named = !planet.minor || extra || bodyGroup.value === planet.data.type
    planet.mesh.visible = visible || inspection?.planet === planet
    planet.path.visible = showPath && showOrbits && named
    planet.trail.visible = showPath && showTrails && named
    if (!planet.trail.visible) planet.trail.geometry.setDrawRange(0, 0)
    if (planet.tail) planet.tail.visible = visible && planet.tail.scale.y > 0
    planet.named = visible && named
    planet.label.hidden = !planet.named
  })
}

// Project into screen space so labels stay legible even directly overhead.
function positionPlanetLabels () {
  if (planetLabels.hidden || inspection) return
  const { clientWidth: width, clientHeight: height } = renderer.domElement
  const focalLength = height * camera.projectionMatrix.elements[5] / 2
  const point = new THREE.Vector3()
  const sunRadius = sun.scale.x * focalLength / cameraDistance
  const occupied = systemHost ? [] : [{ x: width / 2, y: height / 2, w: sunRadius, h: sunRadius }]
  const visible = []

  // Reserve the projected disks before placing names around them.
  activeBodies.forEach(({ mesh, radius: bodyRadius, label, named }) => {
    if (!named) return
    point.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse)
    const radius = bodyRadius * focalLength / -point.z
    point.applyMatrix4(camera.projectionMatrix)
    label.hidden = Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1
    if (label.hidden) return

    const x = Math.round((point.x + 1) * width / 2)
    const y = Math.round((1 - point.y) * height / 2)
    occupied.push({ x, y, w: radius, h: radius })
    visible.push({ x, y, radius, label })
  })

  visible.forEach(({ x, y, radius, label }) => {
    const halfWidth = label.textContent.length * 4 + 3
    x = Math.max(halfWidth, Math.min(width - halfWidth, x))
    // Favor a nearby side label over a long line across neighboring disks.
    for (let gap = Math.ceil(radius) + 10; gap < height; gap += 16) {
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

  scene.add(new THREE.Points(starsGeo, starsMat))
}

function browseCatalog () {
  const term = searchBodies.value.trim().toLowerCase()
  const group = bodyGroup.value
  let count = 0
  const aliases = { Halley: '1p', '67P': 'churyumov gerasimenko', Moon: 'luna' }
  for (const { row, data } of bodies) {
    const type = data.type || 'Planet'
    const text = [data.name, type, data.parent, aliases[data.name]].join(' ').toLowerCase()
    row.hidden = term ? !text.includes(term) : ![type, data.parent, 'all'].includes(group)
    if (!row.hidden) count++
  }
  document.getElementById('resultCount').textContent = count
  document.getElementById('emptyResults').hidden = count > 0
  updateVisibility()
}

function switchSystem (host) {
  returnToSystem()
  selectCameraView('default')
  systemHost = host
  activeBodies = host ? [host, ...host.moons] : solarBodies
  cameraAngle = 0.5
  cameraPhi = Math.PI / 3
  document.body.classList.toggle('moon-system', !!host)
  if (host) {
    const count = host.moons.length
    document.getElementById('systemTitle').textContent =
      host.data.name + ' · ' + count + (count === 1 ? ' moon' : ' moons')
  }
  setOrbitScale()
}

function browseSystem (host) {
  switchSystem(host)
  searchBodies.value = ''
  bodyGroup.value = host ? host.data.name : 'Planet'
  browseCatalog()
  document.getElementById('infoPanel').textContent = host
    ? 'Showing selected moons of ' + host.data.name + '. Drag to change the viewing angle.'
    : 'Choose an object to explore its surface.'
}

function setupControls () {
  const container = document.getElementById('planetControls')
  const systems = document.createElement('optgroup')
  systems.label = 'Moons by system'
  bodyGroup.appendChild(systems)

  bodies.forEach((planet, i) => {
    const { data, moons } = planet
    const div = document.createElement('div')
    div.className = 'planet-control'
    planet.row = div
    const color = data.color.toString(16).padStart(6, '0')
    div.innerHTML = `
      <button class="planet-info" data-planet="${i}" title="Zoom in on ${data.name}">
        <span class="planet-color" style="background-color: #${color}"></span>
        <span class="planet-name">${data.name}</span>
      </button>
    `
    if (moons?.length) {
      systems.appendChild(new Option(data.name + ' moons', data.name))
      const button = document.createElement('button')
      button.className = 'moon-btn'
      button.textContent = 'Moons'
      button.title = 'Explore the moons of ' + data.name
      button.setAttribute('aria-label', button.title)
      button.addEventListener('click', () => browseSystem(planet))
      div.appendChild(button)
    }
    if (data.type) {
      const label = document.createElement('span')
      label.className = 'object-kind'
      label.textContent = data.parent || data.type
      div.appendChild(label)
    } else {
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
    container.appendChild(div)
    if (!data.procedural) {
      const icon = div.querySelector('.planet-color')
      icon.style.backgroundImage = `url(${Surfaces.previewURL(data.name)})`
    }
    planet.control = div.querySelector('.planet-info')
    planet.control.addEventListener('click', () => inspectPlanet(planet))
  })

  searchBodies.addEventListener('input', browseCatalog)
  bodyGroup.addEventListener('change', () => {
    searchBodies.value = ''
    const host = solarBodies.find(body => body.data.name === bodyGroup.value)
    if (host) switchSystem(host)
    else if (systemHost || inspection) switchSystem(null)
    browseCatalog()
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
  document.getElementById('openMoons').addEventListener('click', () => browseSystem(inspection.planet))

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

function inspectPlanet (planet) {
  selectCameraView(null)
  if (inspection) returnToSystem()
  if (!activeBodies.includes(planet)) switchSystem(planet.host || null)
  const { name, obliquity, surface } = planet.data
  // Start on the better imaged hemisphere for spacecraft mosaics with gaps.
  const longitude = { Earth: -2.24, Jupiter: -1.04, Mars: -1.5, Pluto: 1.66, Eros: 0, Haumea: 0, '67P': 0 }[name] ?? -1.57
  const latitude = planet.data.parent === 'Uranus' ? -1.15
    : { Pluto: 0.37, Triton: -0.78, Charon: 0.64, Saturn: 0.4 }[name] ?? 0.12
  inspection = {
    planet,
    progress: 0,
    started: performance.now(),
    zoom: 1,
    orientation: new THREE.Quaternion().setFromEuler(new THREE.Euler(
      latitude, longitude, name === 'Pluto' ? 0 : -obliquity * radians, 'ZXY'
    ))
  }
  setSpin(false)
  document.body.classList.add('inspecting')
  document.getElementById('planetView').hidden = false
  document.getElementById('focusName').textContent = name
  document.getElementById('surfaceType').textContent = surface || ''
  document.getElementById('openMoons').hidden = !planet.moons?.length || !!systemHost
  document.getElementById('backToSystem').title = 'Back to ' + (systemHost?.data.name || 'solar system') + ' (Esc)'
  document.getElementById('infoPanel').textContent = planet.data.info.facts
  planet.control.setAttribute('aria-pressed', 'true')
  Surfaces.inspect(planet.mesh)
  updateVisibility()
  updateInspection(0)
}

function setSpin (spin) {
  inspection.spin = spin
  document.getElementById('spinPlanet').setAttribute('aria-pressed', String(spin))
}

function updateInspection (seconds) {
  const view = inspection
  const elapsed = (performance.now() - view.started) / 850
  view.progress = easeInOutCubic(Math.min(1, elapsed))
  if (view.spin) {
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), seconds * 0.16)
    view.orientation.multiply(turn)
  }
  updateCameraPosition()
  view.planet.mesh.quaternion.copy(camera.quaternion).multiply(view.orientation)
}

function rotatePlanet (dx, dy) {
  const { clientWidth, clientHeight } = renderer.domElement
  const speed = 3 / (Math.min(clientWidth, clientHeight) * inspection.zoom)
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(dy * speed, dx * speed, 0))
  inspection.orientation.premultiply(turn).normalize()
  setSpin(false)
}

function returnToSystem () {
  if (!inspection) return
  const { planet } = inspection
  inspection = null
  planet.control.setAttribute('aria-pressed', 'false')
  Surfaces.inspect(null)
  document.body.classList.remove('inspecting')
  document.getElementById('planetView').hidden = true
  updatePlanetPosition(planet)
  updateVisibility()
  updateCameraPosition()
}

function zoomBy (factor) {
  if (inspection) {
    const max = inspection.planet.data.name === 'Saturn' ? 7.5 : 3.25
    inspection.zoom = THREE.MathUtils.clamp(inspection.zoom * factor, 0.55, max)
  } else {
    selectCameraView(null)
    const min = document.getElementById('orbitScale').value === 'au' ? 0.6 : 4
    cameraDistance = THREE.MathUtils.clamp(cameraDistance / factor, systemHost ? Math.max(min, systemHost.radius * 1.1) : min, 255)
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

  function touchDistance () {
    const [a, b] = touches.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  function bodyAt (event) {
    const rect = canvas.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = 1 - ((event.clientY - rect.top) / rect.height) * 2
    raycaster.setFromCamera(pointer, camera)
    const targets = activeBodies.map(planet => planet.mesh).filter(mesh => mesh.visible)
    if (sun.visible) targets.push(sun)
    return raycaster.intersectObjects(targets, false)[0]?.object
  }

  function endDrag () {
    drag = null
    document.body.classList.remove('grabbing')
  }

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.size === 2) {
        endDrag()
        pinchDistance = touchDistance()
        canvas.setPointerCapture(e.pointerId)
      }
    }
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
      if (distance && pinchDistance) zoomBy(distance / pinchDistance)
      pinchDistance = distance
      return
    }
    if (!drag) {
      if (!inspection && e.pointerType === 'mouse') updateTooltip(e, bodyAt(e))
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
    if (inspection) {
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
    if (body && body !== sun) inspectPlanet(activeBodies.find(planet => planet.mesh === body))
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
    if (!inspection && e.deltaY < 0) {
      const target = bodyAt(e)
      if (target && target !== sun) {
        inspectPlanet(activeBodies.find(planet => planet.mesh === target))
        return
      }
    }
    zoomBy(e.deltaY > 0 ? 1 / 1.13 : 1.13)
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
    ? 'Our star • Diameter: 1.39 million km • Surface temp: 5,778 K'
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
  if (e.target === searchBodies || e.target === datePicker) return
  if (document.getElementById('planetModal').open) return
  if (e.code === 'Space') {
    if (e.target.matches?.('input[type="checkbox"], button, select')) return
    e.preventDefault()
    if (!e.repeat) togglePause()
    return
  }
  if (inspection && ['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'].includes(e.code)) {
    zoomBy(['Equal', 'NumpadAdd'].includes(e.code) ? 1.15 : 1 / 1.15)
    return
  }
  if (e.repeat) return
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
  browseSystem(null)
  planets.forEach((planet, i) => {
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
      targetDistance = 56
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

function showPlanetInfo ({ data, orbit }) {
  const modal = document.getElementById('planetModal')
  const title = document.getElementById('modalTitle')
  const body = document.getElementById('modalBody')

  const { name, info, obliquity } = data
  title.textContent = name
  if (data.elements) {
    const distance = value => data.parent
      ? Math.round(value).toLocaleString('en-US') + ' km'
      : value.toFixed(3) + ' AU'
    const center = data.parent || 'Sun'
    const source = data.procedural ? 'Illustrative model' : name === 'Moon'
      ? '<a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener">Solar System Scope</a>'
      : `<a href="https://science.nasa.gov/resource/${name.toLowerCase()}-3d-model/" target="_blank" rel="noopener">NASA VTAD</a>`
    body.innerHTML = `
      <div class="planet-facts">
        <div>
          <strong>${data.type} · orbits ${center}</strong><br>
          Mean diameter · ${info.diameter}<br>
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
      <small>${data.surface} · ${source}</small>
    `
  } else {
    body.innerHTML = `
      <div class="planet-facts">
        <div>
          <strong>Diameter:</strong> ${info.diameter}<br>
          <strong>Rotation period:</strong> ${info.day}<br>
          <strong>Axial tilt:</strong> ${obliquity}°<br>
          <strong>Known moons:</strong> ${info.moons}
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
  document.getElementById('timeCounter').textContent =
    Math.floor(simulationTime) + ' d'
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

function resizeViewport () {
  const { clientWidth: width, clientHeight: height } = renderer.domElement
  if (!width || !height) return
  hideTooltip()
  camera.aspect = width / height
  camera.zoom = Math.min(1, camera.aspect)
  camera.updateProjectionMatrix()
  renderer.setSize(width, height, false)
  updateCameraPosition()
}

function animate () {
  requestAnimationFrame(animate)

  const seconds = clock.getDelta()
  const delta = seconds * globalSpeedMultiplier
  if (!isPaused && !document.hidden && delta > 0) {
    simulationTime += delta
    sun.rotation.y += delta * 2 * Math.PI / 25
    for (const body of bodies) body.days += delta * body.speedMultiplier
    for (const planet of activeBodies) {
      if (planet.speedMultiplier === 0) continue
      updatePlanetPosition(planet)
      if (planet.trail.visible) updateOrbitTrail(planet)
    }
  }
  if (sun.visible) debris.update((epoch - initialEpoch) / 86400000 + simulationTime, planets[4].mesh.position)
  if (inspection) updateInspection(seconds)

  updateStats()
  renderer.render(scene, camera)
  positionPlanetLabels()
}

// Initialize when page loads
window.addEventListener('load', init)
