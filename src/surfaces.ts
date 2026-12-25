import { surfaceLevel } from './detail.ts'
import type { Surface, BodyData, Uniforms } from './bodies.ts'
import { focus } from './view.ts'
import * as THREE from 'three'
import { JupiterWeather } from './jupiter.ts'

interface Detail {
  mesh: Surface
  uniforms: Uniforms
  preview: THREE.Texture | null
  requestIR?: boolean
  irMap?: THREE.Texture | null
  stormMap?: THREE.Texture
  texture?: THREE.Texture
}

// One small overview map per planet, plus a single detailed map for inspection.
const Surfaces = (() => {
  const base = 'textures/'
  const loader = new THREE.TextureLoader()
  const sphere = new THREE.SphereGeometry(1, 48, 32)
  const smallMoon = new THREE.SphereGeometry(1, 10, 7)
  const globe = new THREE.SphereGeometry(1, 192, 128)
  const levels = [new THREE.SphereGeometry(1, 16, 12), sphere, new THREE.SphereGeometry(1, 96, 64), globe]
  let detailed: Detail | null = null

  function map (path: string, ready?: (texture:THREE.Texture)=>void, failed?: ()=>void) {
    const texture = loader.load(base + path, ready, undefined, failed)
    texture.wrapS = THREE.RepeatWrapping
    texture.anisotropy = 4
    return texture
  }

  // A 512 px equirectangular preview has about one texel per screen
  // pixel at a projected radius of 512 / (2π). Keep it until the swap.
  const previews = new WeakMap<THREE.Texture, string>()
  const retry = new WeakMap<THREE.Texture, number>()
  function overview (file: string) {
    const texture = map('preview/' + file)
    previews.set(texture, file)
    return { value: texture }
  }

  function upgrade (uniform: THREE.IUniform) {
    const preview = uniform.value
    const file = previews.get(preview)
    if (!file || (retry.get(preview) || 0) > performance.now()) return
    previews.delete(preview)
    map(file, loaded => {
      uniform.value = loaded
      preview.dispose()
    }, () => {
      retry.set(preview, performance.now() + 30000)
      if (uniform.value === preview) previews.set(preview, file)
    })
  }

  function refineSun (uniforms: Uniforms, radius: number) {
    if (radius > 80) upgrade(uniforms.disk)
  }

  // VTAD, NAIF and DAMIT geometry, packed as vertex count, XYZ, UV and triangle indices.
  // Positions are normalized to a bounding radius of one for safe zoom limits.
  function loadShape (mesh: Surface) {
    const loader = new THREE.FileLoader().setResponseType('arraybuffer')
    loader.load(base + 'shapes/' + mesh.name.toLowerCase() + '.bin', buffer => {
      if (typeof buffer === 'string') return
      const count = new Uint32Array(buffer, 0, 1)[0]
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buffer, 4, count * 3), 3))
      geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buffer, 4 + count * 12, count * 2), 2))
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, 4 + count * 20), 1))
      geometry.computeVertexNormals()
      mesh.geometry = geometry
    }, undefined, () => {
      if (detailed?.mesh === mesh) focus.update({ loading: 'Shape unavailable' })
    })
  }

  function rock (data: BodyData) {
    const geometry = new THREE.SphereGeometry(1, 64, 40)
    const points = geometry.attributes.position
    const phase = data.look.seed * 2 * Math.PI
    const smooth = data.name === 'Methone'
    const lobes = data.name === 'Kerberos'
    const roughness = smooth ? 0.002 : data.look.ridge ? 0.017 : data.depth === 1 ? 0.013 : 0.055
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i)
      const y = points.getY(i)
      const z = points.getZ(i)
      const r = 1 + roughness * (
        Math.cos(4 * x + phase) * Math.sin(5 * y + 3 * z) + 0.35 * Math.cos(11 * z - 8 * x + phase)
      )
      // Ring material forms a narrow equatorial skirt on Pan and Atlas.
      const width = data.name === 'Atlas' ? 0.25 : 0.13
      const height = data.name === 'Daphnis' ? 0.07 : 0.18
      const ridge = data.look.ridge ? 1 - height * (1 - Math.exp(-((y / width) ** 2))) : 1
      const neck = lobes ? 1 - 0.58 * Math.exp(-22 * (x - 0.13) ** 2) : 1
      points.setXYZ(i, r * x * ridge, r * (y * neck + (lobes ? 0.18 * x : 0)), r * z * neck * ridge)
    }
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    const scale = 1 / (geometry.boundingSphere!.radius + geometry.boundingSphere!.center.length())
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
    varying vec3 local;
    uniform vec3 tint, levels;
    #ifdef TITAN
      uniform bool seeThrough;
      uniform sampler2D infrared;
    #endif
    #ifdef ROCK
      uniform float seed, roughness;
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
      // Craters and fine relief are restricted to illustrative surfaces.
      float crater(vec3 p) {
        vec3 cell = floor(p);
        float h = hash(cell);
        vec3 center = vec3(h, hash(cell + 6.4), hash(cell + 12.4));
        float r = length(fract(p) - (0.33 + 0.34 * center)) / (0.08 + 0.17 * h);
        float rim = 1.0 - smoothstep(0., 0.24, abs(r - 1.));
        float bowl = 1.0 - smoothstep(0.1, 1.0, r);
        return 0.31 * rim - 0.74 * bowl;
      }
      float stone(vec3 p) {
        float value = 0.0;
        float weight = 0.47;
        for (int j = 0; j < 7; j++) {
          value += weight * (noise(p) - 0.5);
          p = p.yzx * 2.23 + 5.33;
          weight *= 0.61;
        }
        return value;
      }
    #endif
    uniform bool inspecting;
    uniform vec3 haze;
    #ifdef JUPITER
      ${JupiterWeather.shader}
    #endif
    #ifdef EARTH
      uniform sampler2D clouds, night;
    #endif
    void main() {
      vec3 n = normalize(normalV);
      vec3 eye = normalize(eyeV);
      vec3 light = inspecting || localSystem ? normalize(vec3(-0.77, 0.4, 0.98)) : normalize(sunV);
      vec3 albedo;
      #ifdef ROCK
        vec3 p = normalize(local);
        vec3 offset = vec3(seed, seed * 0.53, seed * 1.79);
        float detail = stone(p * 4. + offset);
        float relief = 0.30 * crater(p * 1.8 + offset)
                     + 0.14 * crater(p * 5.7 + offset)
                     + 0.055 * crater(p * 16. + offset) + 0.15 * detail;
        // Screen-space slopes are scaled by the local footprint so they stay
        // consistent as the camera approaches the surface.
        vec3 tx = dFdx(-eyeV), ty = dFdy(-eyeV);
        vec3 slope = normalize(tx) * dFdx(relief) / max(length(dFdx(local)), 0.0001)
                   + normalize(ty) * dFdy(relief) / max(length(dFdy(local)), 0.0001);
        n = normalize(n - 0.092 * roughness * slope);
        albedo = tint * max(0.08, 1.0 + roughness * (detail * 0.78 + relief * 0.74));
        #ifdef NIX
          float mark = distance(p, normalize(vec3(0.24, 0.15, 1.0)));
          albedo *= mix(vec3(0.83,0.52,0.40), vec3(1.), smoothstep(0.11,0.27,mark + detail*0.2));
        #endif
      #else
        vec2 uvMap = coords;
        #ifdef PHOEBE
          // Cassini PIA07775. Sample just the 2880 x 1440 map inside its graticule.
          uvMap = (vec2(189.,278.) + coords * vec2(2880.,1440.)) / vec2(3228.,1900.);
        #endif
        #ifdef JUPITER
          vec3 texel = inspecting ? weather(uvMap) : texture2D(surface, uvMap).rgb;
        #else
          vec3 texel = texture2D(surface, uvMap).rgb;
        #endif
        float luma = dot(texel, vec3(0.213, 0.715, 0.072));
        albedo = texel;
        if (levels.x > 0.) {
          albedo = tint + (luma - levels.x) * levels.y + (texel - luma) * levels.z;
        }
        #ifdef PHOEBE
          if (luma < 0.012) albedo = tint * 0.58;
        #endif
        #ifdef HAUMEA
          float spot = length((normalize(local) - normalize(vec3(0.38,0.04,1.0))) * vec3(0.76,1.5,1.0));
          albedo *= mix(vec3(0.84,0.63,0.56), vec3(1.), smoothstep(0.08,0.51,spot + (luma - 0.39) * 0.76));
        #endif
      #endif
      float incidence = dot(n, light);
      float day = smoothstep(-0.11, 0.13, incidence);
      float diffuse = pow(max(incidence, 0.0), 0.54);
      float facing = clamp(dot(n, eye), 0.0, 1.0);
      float rim = pow(1.0 - facing, 3.2);
      vec3 color = clamp(albedo, 0.0, 1.0) * ((inspecting ? 0.095 : 0.28) + diffuse * 1.03);
      #ifdef TITAN
        if (seeThrough) {
          float signal = texture2D(infrared, coords).r;
          color = vec3(signal * (0.67 + 0.33 * diffuse));
        } else {
          // Cassini natural-color views show optically thick orange haze,
          // a north-south brightness difference and a thin blue upper limb.
          float lat = normalize(local).y;
          float north = smoothstep(-0.35, 0.72, lat);
          float cap = smoothstep(0.76, 0.995, lat);
          vec3 air = mix(vec3(0.935,0.690,0.348), vec3(0.81,0.48,0.225), north);
          air = mix(air, vec3(0.58,0.46,0.37), cap * 0.74);
          air += 0.48 * (luma - 0.62) + 0.009 * sin(21. * lat);
          float twilight = smoothstep(-0.28, 0.24, incidence);
          float scattering = pow(max(0., 0.12 + 0.88 * max(incidence, 0.)), 0.48) * twilight;
          color = air * (0.12 + 0.96 * scattering);
          color = mix(color, vec3(0.40,0.65,0.88) * (0.26 + 0.68 * day), 0.67 * pow(1.-facing, 8.));
        }
      #endif
      #ifdef EARTH
        float cloud = smoothstep(0.025, 0.96, texture2D(clouds, coords).r);
        float ocean = smoothstep(0.02, 0.18, albedo.b - albedo.r);
        float glint = pow(max(dot(reflect(-light, n), eye), 0.0), 36.0);
        color += vec3(0.58, 0.72, 0.86) * ocean * glint * 0.55;
        // Preserve mip selection at the terminator. On the fully lit side
        // the coefficient is exactly zero, so skip the night map fetch.
        #if __VERSION__ >= 300
          vec2 dx = dFdx(coords), dy = dFdy(coords);
          if (day < 1.0) color += textureGrad(night, coords, dx, dy).rgb * (1.0 - day) * 0.86;
        #else
          color += texture2D(night, coords).rgb * (1.0 - day) * 0.86;
        #endif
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

  function titanAtmosphere () {
    // The solid disk occludes the back faces except in the outer annulus.
    const layer = new THREE.Mesh(globe, new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: `
        varying vec3 normalV, eyeV;
        void main() {
          float depth = max(0., -dot(normalize(normalV), normalize(eyeV)));
          float sunlight = smoothstep(-0.65, 0.5, dot(normalize(normalV), vec3(-0.77,0.4,0.98)));
          gl_FragColor = vec4(0.39, 0.63, 0.91, smoothstep(0., 0.22, depth) * (0.08 + 0.27 * sunlight));
        }
      `,
      transparent: true, side: THREE.BackSide, depthWrite: false
    }))
    layer.name = 'Upper haze'
    layer.scale.setScalar(1.019)
    return layer
  }

  function haumeaRing () {
    // Ortiz et al. (2017). Radius 2287 km, width about 70 km.
    const geometry = new THREE.RingGeometry((2287 - 35) / 1161, (2287 + 35) / 1161, 256)
    const ring = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: 0xc2bdb5, transparent: true, opacity: 0.48,
      side: THREE.DoubleSide, depthWrite: false
    }))
    ring.rotation.x = Math.PI / 2
    return ring
  }

  function create (data: BodyData) {
    // Defer moon maps and shape buffers until their system becomes visible.
    const earth = data.name === 'Earth'
    const [midpoint, contrast, chroma] = data.look.levels || [0, 1, 1]
    const defines: Record<string, number> = {}
    const atmospheric: Record<string, number> = { Earth: 0x4485da, Venus: 0x4a3c28, Neptune: 0x284e6c, Uranus: 0x28555c, Pluto: 0x203c61 }
    const uniforms: Uniforms = {
      surface: { value: null },
      inspecting: { value: false },
      localSystem: { value: false },
      haze: { value: new THREE.Color(atmospheric[data.name] ?? 0x030406) },
      levels: { value: new THREE.Vector3(midpoint / 255, contrast, chroma) },
      tint: { value: new THREE.Color(data.color) }
    }
    if (data.name === 'Jupiter') {
      defines.JUPITER = 1
      Object.assign(uniforms, JupiterWeather.uniforms(data))
    }
    if (earth) {
      defines.EARTH = 1
      uniforms.clouds = overview('earth_clouds.webp')
      uniforms.night = overview('earth_nightmap.webp')
    }
    if (data.procedural) {
      defines.ROCK = 1
      uniforms.seed = { value: data.look.seed * 93 }
      uniforms.roughness = { value: data.name === 'Methone' ? 0.1 : data.look.ridge ? 0.38 : 1 }
    }
    if (data.name === 'Titan') {
      defines.TITAN = 1
      uniforms.infrared = { value: null }
      uniforms.seeThrough = { value: false }
    }
    if (['Nix', 'Phoebe', 'Haumea'].includes(data.name)) defines[data.name.toUpperCase()] = 1
    const geometry = data.simplified ? smallMoon : data.procedural && !data.model ? rock(data) : sphere
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, defines, extensions: { derivatives: !!data.procedural }
    }))
    mesh.name = data.name
    mesh.userData = data
    if (data.name === 'Titan') mesh.add(titanAtmosphere())
    if (data.name === 'Saturn' || data.name === 'Haumea') {
      data.ringSize = data.name === 'Saturn' ? 2.2 : 2.05
      mesh.add(data.name === 'Saturn' ? saturnRings() : haumeaRing())
    }
    return mesh as Surface
  }

  function titanView (infrared: boolean) {
    if (detailed?.mesh.name !== 'Titan') return
    const view = detailed
    function show (active: boolean) {
      view.uniforms.seeThrough.value = active
      view.mesh.getObjectByName('Upper haze')!.visible = !active
      focus.update({ infrared: active, surface: active ? 'Cassini · 938 nm surface brightness' : view.mesh.userData.surface })
    }
    view.requestIR = infrared
    if (!infrared || view.uniforms.infrared.value) {
      focus.update({ loading: '' })
      return show(infrared)
    }
    if (view.irMap) return
    focus.update({ loading: 'Loading Cassini mosaic…' })
    view.irMap = map('titan-938nm.webp', loaded => {
      if (detailed !== view) return
      view.uniforms.infrared.value = loaded
      if (!view.requestIR) return
      show(true)
      focus.update({ loading: '' })
    }, () => {
      view.irMap?.dispose()
      view.irMap = null
      if (detailed === view && view.requestIR) {
        show(false)
        focus.update({ loading: 'Infrared unavailable · try again' })
      }
    })
  }

  const models = new WeakSet<Surface>()
  function prepare (mesh: Surface, detail = false) {
    const data = mesh.userData
    const surface = mesh.material.uniforms.surface
    if (detail && data.name === 'Earth') {
      upgrade(mesh.material.uniforms.clouds)
      upgrade(mesh.material.uniforms.night)
    }
    if (detail && data.model && !models.has(mesh)) {
      models.add(mesh)
      loadShape(mesh)
    }
    if (surface && !surface.value && !data.procedural) surface.value = map('preview/' + data.name.toLowerCase() + '.webp')
  }

  function refine (mesh: Surface, radius: number) {
    const data = mesh.userData
    if (radius > 80 && data.name === 'Earth') prepare(mesh, true)
    if (data.model) {
      if (radius >= 10) prepare(mesh, true)
      return
    }
    // Preserve measured shapes and the irregular procedural silhouettes.
    if (data.procedural || data.simplified) return
    const current = levels.indexOf(mesh.geometry as THREE.SphereGeometry)
    const next = surfaceLevel(radius, current)
    if (next !== current) mesh.geometry = levels[next]
  }

  // Only the largest visible non-inspected disk can retain an additional
  // full map. The existing preview stays bound until decoding succeeds.
  let approaching: Detail | undefined
  function approach (mesh?: Surface) {
    if (approaching?.mesh === mesh) return
    if (approaching) {
      approaching.uniforms.surface.value = approaching.preview
      approaching.texture?.dispose()
      approaching = undefined
    }
    if (!mesh || detailed?.mesh === mesh || mesh.userData.procedural) return
    const uniforms = mesh.material.uniforms
    const view: Detail = { mesh, uniforms, preview: uniforms.surface.value }
    approaching = view
    view.texture = map(mesh.name.toLowerCase() + '.webp', loaded => {
      if (approaching === view || detailed?.texture === loaded) {
        uniforms.surface.value = loaded
        if (detailed?.texture === loaded) focus.update({ loading: '' })
      }
    }, () => {
      if (approaching === view) view.texture = undefined
      else if (detailed?.mesh === mesh && detailed.texture === view.texture) focus.update({ loading: 'Showing preview' })
    })
  }

  function inspect (mesh?: Surface | null) {
    if (mesh) prepare(mesh, true)
    if (mesh && detailed?.mesh === mesh) return
    const incoming = mesh && approaching?.mesh === mesh && approaching.texture && mesh.name !== 'Titan'
      ? approaching : undefined
    if (incoming) approaching = undefined
    else approach()
    if (detailed) {
      if (detailed.mesh.userData.simplified) {
        detailed.mesh.geometry.dispose()
        detailed.mesh.geometry = smallMoon
      } else if (detailed.mesh.geometry === globe) detailed.mesh.geometry = sphere
      detailed.uniforms.surface.value = detailed.preview
      detailed.uniforms.inspecting.value = false
      if (detailed.mesh.name === 'Titan') {
        detailed.uniforms.seeThrough.value = false
        detailed.mesh.getObjectByName('Upper haze')!.visible = true
        detailed.uniforms.infrared.value = null
        detailed.irMap?.dispose()
      }
      if (detailed.stormMap) {
        detailed.uniforms.stormMap.value = null
        detailed.uniforms.hasStormMap.value = false
        detailed.stormMap.dispose()
      }
      detailed.texture?.dispose()
      detailed = null
    }
    focus.update({ loading: '' })
    if (!mesh) return
    const uniforms = mesh.material.uniforms
    if (mesh.userData.simplified) mesh.geometry = rock(mesh.userData)
    else if (!mesh.userData.model && !mesh.userData.procedural) mesh.geometry = globe
    uniforms.inspecting.value = true
    detailed = incoming ?? { mesh, uniforms, preview: uniforms.surface.value }
    if (mesh.userData.procedural) return
    if (mesh.name === 'Titan') {
      titanView(false)
      return
    }
    if (mesh.name === 'Jupiter') {
      // A missing Galileo tile falls back to the base map's own storm.
      const view = detailed
      view.stormMap = loader.load(base + 'jupiter-grs.jpg', loaded => {
        if (view !== detailed) return
        uniforms.stormMap.value = loaded
        uniforms.hasStormMap.value = true
      })
    }
    if (incoming) {
      if (uniforms.surface.value !== incoming.texture) focus.update({ loading: 'Loading surface…' })
      return
    }
    focus.update({ loading: 'Loading surface…' })
    const texture = map(mesh.name.toLowerCase() + '.webp', loaded => {
      if (detailed?.texture !== loaded) return
      uniforms.surface.value = loaded
      focus.update({ loading: '' })
    }, () => {
      if (detailed?.texture === texture) focus.update({ loading: 'Showing preview' })
    })
    detailed.texture = texture
  }

  function createSun () {
    const sun = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
      vertexShader,
      uniforms: { disk: overview('sun.webp'), seconds: { value: 0 } },
      fragmentShader: `
        varying vec2 coords;
        varying vec3 normalV, eyeV;
        uniform sampler2D disk;
        uniform float seconds;
        void main() {
          vec2 drift = vec2(.004, .002) * seconds;
          float detail = texture2D(disk, coords).g;
          float convection = texture2D(disk, coords * 2. + drift).r;
          float driftLight = .55 + .45*sin(seconds*1.7 + convection*14. + detail*9.);
          float mu = max(0., dot(normalize(normalV), normalize(eyeV)));
          vec3 light = vec3(1.32,1.04,0.69) * (.57 + .59*detail + .18*driftLight) * (.52 + .48*pow(mu,.61));
          gl_FragColor = vec4(light, 1.);
        }
      `
    }))
    sun.name = 'Sun'
    // A smaller shader for the orbit view keeps the changing limb visible
    // without allocating the detailed globe or strand geometry on startup.
    const glow = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
      vertexShader, uniforms: sun.material.uniforms,
      fragmentShader: `
        varying vec3 normalV, eyeV;
        uniform float seconds;
        void main() {
          vec3 n = normalize(normalV);
          float m = dot(n, normalize(eyeV));
          float r = 2.7 * sqrt(max(0.,1. - m*m));
          float h = max(0., r - 1.);
          float phi = atan(n.y,n.x);
          float t = seconds;
          float streams = .5 + .24*sin(11.*phi + t) + .16*sin(23.*phi - 1.3*t)
                             + .10*sin(41.*phi + t*2.3);
          float jets = exp(-h / (.036 + .13*streams*streams));
          float halo = .43 * exp(-h*2.9) * (1.-smoothstep(1.,1.65,h));
          vec3 color = vec3(1.,.27,.035)*halo + vec3(1.,.57,.18)*jets;
          gl_FragColor = vec4(color, min(1.,jets+halo));
        }
      `,
      transparent: true, side: THREE.BackSide, depthWrite: false,
      premultipliedAlpha: true, blending: THREE.AdditiveBlending
    }))
    glow.scale.setScalar(2.7)
    sun.add(glow)
    return sun
  }

  const previewURL = (name: string) => base + 'preview/' + name.toLowerCase() + '.webp'
  return { create, prepare, refine, approach, inspect, createSun, refineSun, previewURL, titanView, base }
})()

export { Surfaces }
