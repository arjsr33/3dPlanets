// Enhanced Solar System Simulator
let scene, camera, renderer, sun, clock
let planets = []
let isPaused = false
let globalSpeedMultiplier = 1.0
let cameraAngle = 0.5 // Horizontal rotation angle
let cameraPhi = Math.PI / 3 // Vertical angle (60 degrees from top)
let cameraDistance = 50
let cameraAnimation = null
const trailLength = 200
const planetLabels = document.getElementById('planetLabels')
let frameCount = 0
let lastFpsTime = 0
let currentFps = 60
let simulationTime = 0

// Enhanced planet data with real astronomical information
const planetData = [
  {
    name: 'Mercury',
    size: 0.4,
    distance: 6,
    speed: 4.74,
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
    size: 0.6,
    distance: 8,
    speed: 3.5,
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
    size: 0.6,
    distance: 10,
    speed: 2.98,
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
    size: 0.5,
    distance: 12,
    speed: 2.41,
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
    size: 1.2,
    distance: 16,
    speed: 1.31,
    color: 0xd8ca9d,
    info: {
      diameter: '142,984 km',
      distance: '778.5 million km from Sun',
      day: '9.9 hours',
      year: '11.8 Earth years',
      moons: 95,
      facts: 'Largest planet with a Great Red Spot storm larger than Earth.'
    }
  },
  {
    name: 'Saturn',
    size: 1.0,
    distance: 20,
    speed: 0.97,
    color: 0xfad5a5,
    info: {
      diameter: '120,536 km',
      distance: '1.43 billion km from Sun',
      day: '10.7 hours',
      year: '29.4 Earth years',
      moons: 146,
      facts: 'Famous for its spectacular ring system made of ice and rock.'
    }
  },
  {
    name: 'Uranus',
    size: 0.8,
    distance: 24,
    speed: 0.68,
    color: 0x4fd0e7,
    info: {
      diameter: '51,118 km',
      distance: '2.87 billion km from Sun',
      day: '17.2 hours',
      year: '84 Earth years',
      moons: 27,
      facts: 'Tilted on its side and rotates like a rolling ball.'
    }
  },
  {
    name: 'Neptune',
    size: 0.8,
    distance: 28,
    speed: 0.54,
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
  camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000)

  // Set initial camera position using spherical coordinates
  updateCameraPosition()

  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(0x000000, 0)
  document.getElementById('viewport').appendChild(renderer.domElement)
  resizeViewport()

  clock = new THREE.Clock()

  // Enhanced lighting
  scene.add(new THREE.AmbientLight(0xffffff, 0.3))

  const sunLight = new THREE.PointLight(0xffffff, 2, 100)
  sunLight.position.set(0, 0, 0)
  sunLight.castShadow = true
  // Point lights pack six shadow views into one large texture.
  sunLight.shadow.mapSize.set(256, 256)
  scene.add(sunLight)

  createSun()
  createPlanets()
  createStarField()
  setupControls()
  setupEventListeners()

  lastFpsTime = performance.now()
  animate()
  hideLoadingScreen()
}

function updateCameraPosition () {
  camera.position.x =
    cameraDistance * Math.sin(cameraPhi) * Math.cos(cameraAngle)
  camera.position.y = cameraDistance * Math.cos(cameraPhi)
  camera.position.z =
    cameraDistance * Math.sin(cameraPhi) * Math.sin(cameraAngle)
  camera.lookAt(0, 0, 0)
  // A pointer event can pick a planet before the next render.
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

function createSun () {
  const sunGeo = new THREE.SphereGeometry(2, 32, 32)
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xffdd44 })
  sun = new THREE.Mesh(sunGeo, sunMat)
  sun.name = 'Sun'
  scene.add(sun)

  // Sun glow effect
  const glowGeo = new THREE.SphereGeometry(2.5, 32, 32)
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xffdd44,
    transparent: true,
    opacity: 0.3
  })
  const sunGlow = new THREE.Mesh(glowGeo, glowMat)
  sun.add(sunGlow)
}

function createPlanets () {
  planetData.forEach(data => {
    const geo = new THREE.SphereGeometry(data.size, 32, 32)
    const mat = new THREE.MeshLambertMaterial({ color: data.color })
    const planet = new THREE.Mesh(geo, mat)

    planet.name = data.name
    planet.userData = data
    planet.castShadow = true
    planet.receiveShadow = true
    scene.add(planet)

    // Create orbit line
    createOrbitLine(data.distance)

    // Create orbit trail
    const trailGeometry = new THREE.BufferGeometry()
    const positions = new THREE.BufferAttribute(new Float32Array(trailLength * 3), 3)
    positions.setUsage(THREE.DynamicDrawUsage)
    trailGeometry.setAttribute('position', positions)
    trailGeometry.setDrawRange(0, 0)
    trailGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), data.distance)
    const trailMaterial = new THREE.LineBasicMaterial({
      color: data.color,
      transparent: true,
      opacity: 0.3
    })
    const trail = new THREE.Line(trailGeometry, trailMaterial)
    trail.visible = document.getElementById('showTrails').checked
    scene.add(trail)

    const label = document.createElement('span')
    label.textContent = data.name
    planetLabels.appendChild(label)

    const initialAngle = Math.random() * Math.PI * 2
    const state = {
      mesh: planet,
      data,
      trail,
      label,
      orbitRate: data.speed * 0.01,
      speedMultiplier: 1,
      angle: initialAngle,
      initialAngle
    }
    updatePlanetPosition(state)
    planets.push(state)

    // Saturn rings
    if (data.name === 'Saturn') {
      const ringGeo = new THREE.RingGeometry(1.2, 1.8, 64)
      const ringMat = new THREE.MeshLambertMaterial({
        color: 0xcccccc,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide
      })
      const rings = new THREE.Mesh(ringGeo, ringMat)
      rings.rotation.x = Math.PI / 2
      planet.add(rings)
    }
  })
}

function updatePlanetPosition (planet) {
  planet.mesh.position.set(
    Math.cos(planet.angle) * planet.data.distance,
    0,
    Math.sin(planet.angle) * planet.data.distance
  )
}

function createOrbitLine (distance) {
  const circle = new THREE.EllipseCurve(0, 0, distance, distance)
  const orbitGeo = new THREE.BufferGeometry().setFromPoints(circle.getPoints(192))
  const orbitMat = new THREE.LineBasicMaterial({
    color: 0x737b9c,
    transparent: true,
    opacity: 0.35,
    depthWrite: false
  })
  const orbit = new THREE.Line(orbitGeo, orbitMat)
  orbit.rotation.x = Math.PI / 2
  orbit.userData = { isOrbitLine: true }
  scene.add(orbit)
}

// Project into screen space so labels stay legible even directly overhead.
function positionPlanetLabels () {
  if (planetLabels.hidden) return
  const { width, height } = renderer.domElement
  const focalLength = height * camera.projectionMatrix.elements[5] / 2
  const point = new THREE.Vector3()
  const sunRadius = 2.5 * focalLength / cameraDistance
  const occupied = [{ x: width / 2, y: height / 2, w: sunRadius, h: sunRadius }]
  const visible = []

  // Reserve the projected disks before placing names around them.
  planets.forEach(({ mesh, data, label }) => {
    point.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse)
    const radius = data.size * focalLength / -point.z
    point.applyMatrix4(camera.projectionMatrix)
    label.hidden = Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1
    if (label.hidden) return

    const x = Math.round((point.x + 1) * width / 2)
    const y = Math.round((1 - point.y) * height / 2)
    occupied.push({ x, y, w: radius, h: radius })
    visible.push({ x, y, radius, label })
  })

  visible.forEach(({ x, y, radius, label }) => {
    const halfWidth = label.textContent.length * 4 + 2
    x = Math.max(halfWidth, Math.min(width - halfWidth, x))
    // Try the nearest free row above or below, including in side view.
    for (let offset = Math.ceil(radius) + 10; offset < height; offset += 16) {
      for (const row of [y - offset, y + offset]) {
        if (row < 8 || row > height - 8) continue
        if (occupied.some(box =>
          Math.abs(box.x - x) < box.w + halfWidth && Math.abs(box.y - row) < box.h + 8
        )) continue

        occupied.push({ x, y: row, w: halfWidth, h: 8 })
        label.style.transform = `translate(${x}px, ${row}px) translate(-50%, -50%)`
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

  for (let i = 0; i < 1000; i++) {
    starVertices.push(
      (Math.random() - 0.5) * 400,
      (Math.random() - 0.5) * 400,
      (Math.random() - 0.5) * 400
    )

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

function setupControls () {
  const container = document.getElementById('planetControls')

  planets.forEach((planet, i) => {
    const div = document.createElement('div')
    div.className = 'planet-control'
    const color = planet.data.color.toString(16).padStart(6, '0')
    div.innerHTML = `
      <button class="planet-info" data-planet="${i}">
        <span class="planet-color" style="background-color: #${color}"></span>
        <span class="planet-name">${planet.data.name}</span>
      </button>
      <div class="speed-controls">
        <input type="range" class="speed-slider" id="speed-${i}"
          aria-label="${planet.data.name} orbit speed" min="0" max="5" step="0.1" value="1">
        <div class="speed-value" id="display-${i}">1.0x</div>
      </div>
    `
    container.appendChild(div)

    // Speed slider event
    document.getElementById(`speed-${i}`).addEventListener('input', e => {
      planet.speedMultiplier = e.target.valueAsNumber
      document.getElementById(`display-${i}`).textContent =
        planet.speedMultiplier.toFixed(1) + 'x'
    })

    // Planet info click event
    div.querySelector('.planet-info').addEventListener('click', () => {
      showPlanetInfo(planet.data)
    })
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

  // Display options
  document
    .getElementById('showOrbits')
    .addEventListener('change', toggleOrbitLines)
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

  controls.addEventListener('click', () => {
    hideTooltip()
    const hidden = document.body.classList.toggle('controls-hidden')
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

function setupPointerControls () {
  const canvas = renderer.domElement
  const pointer = new THREE.Vector2()
  const raycaster = new THREE.Raycaster()
  const bodies = [sun, ...planets.map(planet => planet.mesh)]
  let drag = null
  let pendingSelection = null

  function bodyAt (event) {
    const rect = canvas.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = 1 - ((event.clientY - rect.top) / rect.height) * 2
    raycaster.setFromCamera(pointer, camera)
    return raycaster.intersectObjects(bodies, false)[0]?.object
  }

  function endDrag () {
    drag = null
    document.body.classList.remove('grabbing')
  }

  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return
    pendingSelection = null
    hideTooltip()
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  })

  canvas.addEventListener('pointermove', e => {
    if (!drag) {
      if (e.pointerType === 'mouse') updateTooltip(e, bodyAt(e))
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
    cameraAngle -= dx * 0.01
    cameraPhi = Math.max(0.1, Math.min(Math.PI - 0.1, cameraPhi - dy * 0.01))
    updateCameraPosition()
    drag.x = e.clientX
    drag.y = e.clientY
  })

  canvas.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return
    if (!drag.moved) pendingSelection = bodyAt(e)
    endDrag()
  })

  // Opening on pointerup lets the same tap click the new dialog's backdrop.
  canvas.addEventListener('click', () => {
    const body = pendingSelection
    pendingSelection = null
    if (body && body !== sun) showPlanetInfo(body.userData)
  })

  canvas.addEventListener('lostpointercapture', e => {
    if (drag?.id === e.pointerId) endDrag()
  })
  window.addEventListener('blur', endDrag)
  canvas.addEventListener('pointerleave', hideTooltip)

  canvas.addEventListener('wheel', e => {
    e.preventDefault()
    if (!e.deltaY) return
    selectCameraView(null)
    cameraDistance *= e.deltaY > 0 ? 1.1 : 0.9
    cameraDistance = Math.max(15, Math.min(100, cameraDistance))
    updateCameraPosition()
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
    : `Distance: ${object.userData.info.distance} • Day: ${object.userData.info.day}`
  tooltip.style.display = 'block'
  const x = Math.min(e.clientX + 15, window.innerWidth - tooltip.offsetWidth - 8)
  const y = Math.min(e.clientY + 15, window.innerHeight - tooltip.offsetHeight - 8)
  tooltip.style.left = x + 'px'
  tooltip.style.top = y + 'px'
}

function handleKeyboard (e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (document.getElementById('planetModal').open) return
  if (e.code === 'Space') {
    if (e.target.matches?.('input[type="checkbox"], button')) return
    e.preventDefault()
    if (!e.repeat) togglePause()
    return
  }
  if (e.repeat) return
  switch (e.code) {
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
  planets.forEach((planet, i) => {
    planet.speedMultiplier = 1
    planet.angle = planet.initialAngle
    planet.mesh.rotation.y = 0
    updatePlanetPosition(planet)
    planet.trail.geometry.setDrawRange(0, 0)
    document.getElementById(`speed-${i}`).value = 1
    document.getElementById(`display-${i}`).textContent = '1.0x'
  })

  globalSpeedMultiplier = 1.0
  document.getElementById('globalSpeed').value = 1.0
  document.getElementById('globalSpeedValue').textContent = '1.0x'

  simulationTime = 0
  sun.rotation.y = 0
  clock.start()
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
  selectCameraView(view)
  const duration = 1000 // Animation duration in ms
  let targetDistance, targetAngle, targetPhi

  switch (view) {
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
      targetDistance = 50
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

function toggleOrbitLines () {
  const show = document.getElementById('showOrbits').checked
  scene.children.forEach(child => {
    if (child.userData && child.userData.isOrbitLine) {
      child.visible = show
    }
  })
}

function togglePlanetNames () {
  planetLabels.hidden = !document.getElementById('showNames').checked
}

function toggleOrbitTrails () {
  const show = document.getElementById('showTrails').checked
  planets.forEach(({ trail }) => {
    trail.visible = show
    // Start a fresh segment after any gap in recording.
    trail.geometry.setDrawRange(0, 0)
  })
}

function showPlanetInfo (planetData) {
  const modal = document.getElementById('planetModal')
  const title = document.getElementById('modalTitle')
  const body = document.getElementById('modalBody')

  const { name, info, color } = planetData
  const hexColor = '#' + color.toString(16).padStart(6, '0')
  title.textContent = name
  body.innerHTML = `
    <div class="planet-facts">
      <div>
        <strong>Diameter:</strong> ${info.diameter}<br>
        <strong>Distance:</strong> ${info.distance}<br>
        <strong>Day Length:</strong> ${info.day}
      </div>
      <div>
        <strong>Year Length:</strong> ${info.year}<br>
        <strong>Moons:</strong> ${info.moons}<br>
        <strong>Color:</strong> <span style="color: ${hexColor}">${hexColor}</span>
      </div>
    </div>
    <div style="margin-top: 20px;">
      <strong>Interesting Facts:</strong><br>
      ${info.facts}
    </div>
  `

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

  document.getElementById('timeCounter').textContent =
    Math.floor(simulationTime) + 's'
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
}

function animate () {
  requestAnimationFrame(animate)

  const delta = clock.getDelta() * globalSpeedMultiplier
  if (!isPaused && !document.hidden && delta > 0) {
    simulationTime += delta
    sun.rotation.y += delta * 0.5
    planets.forEach(planet => {
      planet.mesh.rotation.y += delta * 2
      if (planet.speedMultiplier === 0) return
      planet.angle += delta * planet.orbitRate * planet.speedMultiplier
      updatePlanetPosition(planet)
      if (planet.trail.visible) updateOrbitTrail(planet)
    })
  }

  updateStats()
  renderer.render(scene, camera)
  positionPlanetLabels()
}

// Initialize when page loads
window.addEventListener('load', init)
