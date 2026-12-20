// One small overview map per planet, plus a single detailed map for inspection.
const Surfaces = window.THREE && (() => {
  const base = location.protocol === 'file:'
    ? 'https://arjsr33.github.io/3dPlanets/textures/'
    : 'textures/'
  const loader = new THREE.TextureLoader()
  const sphere = new THREE.SphereGeometry(1, 48, 32)
  const smallMoon = new THREE.SphereGeometry(1, 10, 7)
  const globe = new THREE.SphereGeometry(1, 192, 128)
  let detailed = null

  function map (path, ready, failed) {
    const texture = loader.load(base + path, ready, undefined, failed)
    texture.wrapS = THREE.RepeatWrapping
    texture.anisotropy = 4
    return texture
  }

  // NASA VTAD geometry, packed as vertex count, XYZ, UV and triangle indices.
  // Positions are normalized to a bounding radius of one for safe zoom limits.
  function loadShape (mesh) {
    const loader = new THREE.FileLoader().setResponseType('arraybuffer')
    loader.load(base + 'shapes/' + mesh.name.toLowerCase() + '.bin', buffer => {
      const count = new Uint32Array(buffer, 0, 1)[0]
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buffer, 4, count * 3), 3))
      geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buffer, 4 + count * 12, count * 2), 2))
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, 4 + count * 20), 1))
      geometry.computeVertexNormals()
      mesh.geometry = geometry
    }, undefined, () => {
      if (detailed?.mesh === mesh) document.getElementById('textureStatus').textContent = 'Shape unavailable'
    })
  }

  function rock (data) {
    const geometry = new THREE.SphereGeometry(1, 64, 40)
    const points = geometry.attributes.position
    const phase = (data.diameter || data.elements.a) % 6
    const irregular = data.depth !== 1 || data.simplified
    const lobes = ['67P', 'Kerberos'].includes(data.name)
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i)
      const y = points.getY(i)
      const z = points.getZ(i)
      const r = 1 + (irregular ? 0.055 : 0.015) * (
        Math.cos(4 * x + phase) * Math.sin(5 * y + 3 * z) + 0.35 * Math.cos(11 * z - 8 * x + phase)
      )
      const neck = lobes ? 1 - 0.52 * Math.exp(-18 * (x - 0.15) ** 2) : 1
      points.setXYZ(i, r * x, r * (y * neck + (lobes ? 0.3 * x : 0)), r * z * neck)
    }
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    const scale = 1 / (geometry.boundingSphere.radius + geometry.boundingSphere.center.length())
    return geometry.scale(scale, scale, scale)
  }

  const vertexShader = `
    varying vec2 coords;
    varying vec3 local;
    varying vec3 normalV, eyeV, sunV;
    void main() {
      coords = uv;
      local = position;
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
    uniform bool localSystem;
    #ifdef ROCK
      varying vec3 local;
      uniform vec3 tint;
      uniform float seed;
      float hash(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float noise(vec3 p) {
        vec3 cell = floor(p);
        vec3 f = smoothstep(0., 1., fract(p));
        vec3 o = vec3(1., 0., 1.);
        return mix(
          mix(mix(hash(cell), hash(cell + o.xyy), f.x),
              mix(hash(cell + o.yxy), hash(cell + o.xxy), f.x), f.y),
          mix(mix(hash(cell + o.yyx), hash(cell + o.xyx), f.x),
              mix(hash(cell + o.yxx), hash(cell + o.xxx), f.x), f.y), f.z);
      }
      float stone(vec3 p) {
        float value = 0.0;
        float weight = 0.52;
        for (int i = 0; i < 7; i++) {
          value += weight * abs(noise(p) - 0.52);
          p = p.yzx * 2.37 + 5.33;
          weight *= 0.78;
        }
        return 0.47 + value;
      }
    #endif
    uniform bool inspecting;
    uniform vec3 haze;
    #ifdef EARTH
      uniform sampler2D clouds, night;
    #endif
    void main() {
      vec3 n = normalize(normalV);
      vec3 eye = normalize(eyeV);
      vec3 light = inspecting || localSystem ? normalize(vec3(-0.77, 0.4, 0.98)) : normalize(sunV);
      float incidence = dot(n, light);
      float day = smoothstep(-0.11, 0.13, incidence);
      float diffuse = pow(max(incidence, 0.0), 0.54);
      float rim = pow(1.0 - max(0.0, dot(n, eye)), 3.2);
      #ifdef ROCK
        vec3 albedo = tint * stone(local * 5.0 + seed);
      #else
        vec3 albedo = texture2D(surface, coords).rgb;
      #endif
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
    const preview = data.procedural ? null : map('preview/' + data.name.toLowerCase() + '.webp')
    const earth = data.name === 'Earth'
    const uniforms = {
      surface: { value: preview },
      inspecting: { value: false },
      localSystem: { value: false },
      haze: { value: new THREE.Color(earth ? 0x4485da : 0x11141a) }
    }
    if (earth) {
      uniforms.clouds = { value: map('earth_clouds.webp') }
      uniforms.night = { value: map('earth_nightmap.webp') }
    }
    if (data.procedural) {
      uniforms.tint = { value: new THREE.Color(data.color) }
      uniforms.seed = { value: (data.diameter || data.elements.a) % 19 }
    }
    const defines = earth ? { EARTH: 1 } : data.procedural ? { ROCK: 1 } : {}
    const geometry = data.simplified ? smallMoon : data.procedural ? rock(data) : sphere
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, defines
    }))
    mesh.name = data.name
    mesh.userData = data
    if (data.model) loadShape(mesh)
    if (data.name === 'Saturn') mesh.add(saturnRings())
    return mesh
  }

  function inspect (mesh) {
    if (mesh && detailed?.mesh === mesh) return
    if (detailed) {
      if (detailed.mesh.userData.simplified) {
        detailed.mesh.geometry.dispose()
        detailed.mesh.geometry = smallMoon
      } else if (detailed.mesh.geometry === globe) detailed.mesh.geometry = sphere
      detailed.uniforms.surface.value = detailed.preview
      detailed.uniforms.inspecting.value = false
      detailed.texture?.dispose()
      detailed = null
    }
    const status = document.getElementById('textureStatus')
    status.textContent = ''
    if (!mesh) return
    const uniforms = mesh.material.uniforms
    if (mesh.userData.simplified) mesh.geometry = rock(mesh.userData)
    else if (!mesh.userData.model && !mesh.userData.procedural) mesh.geometry = globe
    uniforms.inspecting.value = true
    detailed = { mesh, uniforms, preview: uniforms.surface.value }
    if (mesh.userData.procedural) return
    status.textContent = 'Loading surface…'
    const texture = map(mesh.name.toLowerCase() + '.webp', loaded => {
      if (detailed?.texture !== loaded) return
      uniforms.surface.value = loaded
      status.textContent = ''
    }, () => {
      if (detailed?.texture === texture) status.textContent = 'Showing preview'
    })
    detailed.texture = texture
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
