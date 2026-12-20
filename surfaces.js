// One small overview map per planet, plus a single detailed map for inspection.
const Surfaces = window.THREE && (() => {
  const base = location.protocol === 'file:'
    ? 'https://arjsr33.github.io/3dPlanets/textures/'
    : 'textures/'
  const loader = new THREE.TextureLoader()
  const sphere = new THREE.SphereGeometry(1, 48, 32)
  const globe = new THREE.SphereGeometry(1, 192, 128)
  let detailed = null

  function map (path, ready, failed) {
    const texture = loader.load(base + path, ready, undefined, failed)
    texture.wrapS = THREE.RepeatWrapping
    texture.anisotropy = 4
    return texture
  }

  const vertexShader = `
    varying vec2 coords;
    varying vec3 normalV, eyeV, sunV;
    void main() {
      coords = uv;
      vec4 vertex = modelViewMatrix * vec4(position, 1.0);
      normalV = normalMatrix * normal;
      eyeV = -vertex.xyz;
      sunV = mat3(viewMatrix) * -modelMatrix[3].xyz;
      gl_Position = projectionMatrix * vertex;
    }
  `

  // In the overview the Sun lights each planet. In inspection mode a fixed
  // light lets the viewer turn any feature onto the illuminated hemisphere.
  const fragmentShader = `
    varying vec2 coords;
    varying vec3 normalV, eyeV, sunV;
    uniform sampler2D surface;
    uniform bool inspecting;
    uniform vec3 haze;
    #ifdef EARTH
      uniform sampler2D clouds, night;
    #endif
    void main() {
      vec3 n = normalize(normalV);
      vec3 eye = normalize(eyeV);
      vec3 light = inspecting ? normalize(vec3(-0.77, 0.4, 0.98)) : normalize(sunV);
      float incidence = dot(n, light);
      float day = smoothstep(-0.11, 0.13, incidence);
      float diffuse = pow(max(incidence, 0.0), 0.54);
      float rim = pow(1.0 - max(0.0, dot(n, eye)), 3.2);
      vec3 albedo = texture2D(surface, coords).rgb;
      vec3 color = albedo * ((inspecting ? 0.095 : 0.28) + diffuse * 1.03);
      #ifdef EARTH
        float cloud = smoothstep(0.025, 0.96, texture2D(clouds, coords).r);
        float ocean = smoothstep(0.02, 0.18, albedo.b - albedo.r);
        float glint = pow(max(dot(reflect(-light, n), eye), 0.0), 36.0);
        color += vec3(0.58, 0.72, 0.86) * ocean * glint * 0.55;
        color += texture2D(night, coords).rgb * (1.0 - day) * 0.86;
        color = mix(color, vec3(0.065 + diffuse * 1.04), cloud * 0.86);
        color += vec3(0.02, 0.085, 0.18) * day;
      #endif
      color += haze * rim * (0.12 + day * 0.88);
      gl_FragColor = vec4(color, 1.0);
    }
  `

  function saturnRings () {
    const inner = 1.11
    const outer = 2.32
    const geometry = new THREE.RingGeometry(inner, outer, 192)
    const { position, uv } = geometry.attributes
    // The ring map runs radially along its horizontal axis.
    for (let i = 0; i < position.count; i++) {
      const r = Math.hypot(position.getX(i), position.getY(i))
      uv.setXY(i, (r - inner) / (outer - inner), 0.5)
    }
    const material = new THREE.MeshBasicMaterial({
      map: map('saturn-ring.png'),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    })
    const rings = new THREE.Mesh(geometry, material)
    rings.rotation.x = Math.PI / 2
    return rings
  }

  function create (data) {
    const preview = map('preview/' + data.name.toLowerCase() + '.webp')
    const earth = data.name === 'Earth'
    const uniforms = {
      surface: { value: preview },
      inspecting: { value: false },
      haze: { value: new THREE.Color(earth ? 0x4485da : 0x11141a) }
    }
    if (earth) {
      uniforms.clouds = { value: map('earth_clouds.webp') }
      uniforms.night = { value: map('earth_nightmap.webp') }
    }
    const mesh = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, defines: earth ? { EARTH: 1 } : {}
    }))
    mesh.name = data.name
    mesh.userData = data
    if (data.name === 'Saturn') mesh.add(saturnRings())
    return mesh
  }

  function inspect (mesh) {
    if (detailed) {
      detailed.mesh.geometry = sphere
      detailed.uniforms.surface.value = detailed.preview
      detailed.uniforms.inspecting.value = false
      detailed.texture.dispose()
      detailed = null
    }
    const status = document.getElementById('textureStatus')
    status.textContent = ''
    if (!mesh) return
    const uniforms = mesh.material.uniforms
    mesh.geometry = globe
    uniforms.inspecting.value = true
    status.textContent = 'Loading surface…'
    const texture = map(mesh.name.toLowerCase() + '.webp', loaded => {
      if (detailed?.texture !== loaded) return
      uniforms.surface.value = loaded
      status.textContent = ''
    }, () => {
      if (detailed?.texture === texture) status.textContent = 'Showing preview'
    })
    detailed = { mesh, uniforms, preview: uniforms.surface.value, texture }
  }

  function createSun () {
    const sun = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ map: map('sun.webp') }))
    sun.name = 'Sun'
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    gradient.addColorStop(0.12, 'rgba(255,218,134,0.86)')
    gradient.addColorStop(0.22, 'rgba(255,161,57,0.42)')
    gradient.addColorStop(0.48, 'rgba(255,119,35,0.10)')
    gradient.addColorStop(1, 'rgba(255,129,18,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 256, 256)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(canvas),
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }))
    glow.scale.setScalar(10)
    sun.add(glow)
    return sun
  }

  const previewURL = name => base + 'preview/' + name.toLowerCase() + '.webp'
  return { create, inspect, createSun, previewURL }
})()
