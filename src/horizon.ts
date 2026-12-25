import { skyStatus } from './view.ts'
import type { AtlasNode, View, Open, Mark } from './atlas.ts'
import type { Routes } from './routes.ts'
import * as THREE from 'three'
import { Surfaces } from './surfaces.ts'

// Distances in present-day light-years. Astropy Planck18 (flat ΛCDM,
// H0 = 67.66, Om0 = 0.30966, Tcmb0 = 2.7255 K, including neutrinos).
// Integrate c/(a² H(a)) from 0 to 1 for the particle horizon and from
// 1/(1+1089.92) to 1 for photon decoupling. Rounding is for display.
const Horizon = (() => {
  const radius = 46.200596e9
  const surface = 45.284873e9
  const width = 3072, height = 1536, quasars = 125000
  const pi = Math.PI
  const clamp = (n: number) => Math.min(1, Math.max(-1, n))

  function build (routes: Routes, open: Open, center: THREE.Vector3) {
    const view = { center, span: 120e9, yaw: 1.15, tilt: 1.16, outer: 0, fade: 0, horizon: 1 }
    const globe = { name: 'Observable universe', horizon: true, view } as AtlasNode
    const sky = { name: 'Cosmic microwave background', short: 'Microwave sky', collection: true,
      horizon: true, color: '#ffcb88', view: { ...view, skyMap: 1, skyZoom: 1, yaw: 0, tilt: pi / 2 } } as unknown as AtlasNode
    globe.route = routes.add(routes.root, globe.name, { open, target: globe })
    sky.route = routes.add(globe.route, sky.name, { open, target: sky })
    return { globe, sky }
  }

  // Invert the equal-area Mollweide projection. The central direction can
  // be changed without splitting at the Galactic longitude wrap.
  function locate (camera: Pick<View, 'skyZoom' | 'yaw' | 'tilt'>, x: number, y: number, w: number, h: number) {
    const half = Math.min(w, 2 * Math.max(h - 124, h * .61)) * .46 * (camera.skyZoom ?? 1)
    const u = (x - w / 2) / half, v = (h / 2 - y) * 2 / half
    if (u * u + v * v > 1) return
    const theta = Math.asin(v)
    const a = -pi * u / Math.max(1e-7, Math.cos(theta))
    const b = Math.asin(clamp((2 * theta + Math.sin(2 * theta)) / pi))
    const f = Math.cos(b) * Math.cos(a), n = Math.sin(b), e = Math.cos(b) * Math.sin(a)
    const c = Math.sin(camera.tilt), s = Math.cos(camera.tilt)
    return { yaw: camera.yaw + Math.atan2(e, f * c - n * s), tilt: Math.acos(clamp(f * s + n * c)) }
  }
  function sample (pixels: Uint8Array, yaw: number, tilt: number) {
    const x = ((yaw / (2 * pi)) % 1 + 1) % 1 * width - .5
    const y = Math.max(0, Math.min(height - 1, (1 - tilt / pi) * height - .5))
    const i = (Math.floor(x) + width) % width, j = Math.floor(y)
    const t = x - Math.floor(x)
    const row = (k: number) => pixels[k * width + i] * (1 - t) + pixels[k * width + (i + 1) % width] * t
    return Math.round(3 * (row(j) + (row(Math.min(j + 1, height - 1)) - row(j)) * (y - j) - 128))
  }
  return { build, locate, sample, radius, surface, width, height, quasars }
})()

function createHorizon (context: THREE.WebGLRenderer, globe: AtlasNode, sky: AtlasNode, web: AtlasNode, invalidate: ()=>void) {
  const { radius, surface, width, height, quasars } = Horizon
  const scene = new THREE.Scene()
  const options = { grid: false, points: true, cutaway: true, range: 300 }
  const uniforms = {
    temperatures: { value: null as THREE.Texture | null }, basis: { value: new THREE.Matrix3() },
    screen: { value: new THREE.Vector2() }, direction: { value: new THREE.Vector2() },
    skySize: { value: 1 }, eye: { value: 1 }, fov: { value: 1 },
    limit: { value: radius / surface }, opacity: { value: 0 }, skyMap: { value: 0 },
    cutaway: { value: 1 }, grid: { value: 0 }, contrast: { value: 1 },
    intensity: { value: 0 }, pointSize: { value: 1 }, ready: { value: 0 }
  }
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    extensions: { derivatives: true },
    vertexShader: `
      varying vec2 xy;
      void main() { xy = position.xy; gl_Position = vec4(xy, 0., 1.); }`,
    fragmentShader: `
      const float PI = 3.14159265359;
      uniform sampler2D temperatures;
      uniform mat3 basis;
      uniform vec2 screen, direction;
      uniform float skySize, eye, fov, limit, opacity, skyMap, cutaway, grid, contrast, ready;
      varying vec2 xy;

      // False color, with a cream midpoint and the same scale as the key.
      vec3 thermal(float t) {
        t = clamp(t * contrast, -1., 1.);
        vec3 c = mix(vec3(.025,.063,.29), vec3(.09,.4,.76), smoothstep(-1.,-.52,t));
        c = mix(c, vec3(.48,.84,.94), smoothstep(-.60,-.15,t));
        c = mix(c, vec3(1.,.953,.77), smoothstep(-.2,.02,t));
        c = mix(c, vec3(1.,.59,.15), smoothstep(.0,.37,t));
        c = mix(c, vec3(.88,.21,.063), smoothstep(.3,.69,t));
        return mix(c, vec3(.42,.02,.09), smoothstep(.65,1.,t));
      }
      vec3 lookup(vec2 lb) {
        vec2 coord = vec2(lb.x*.5, lb.y) / PI + vec2(0.,.5);
        float t = (texture2D(temperatures,coord).r*255.-128.)*3.;
        vec3 c = mix(vec3(.07,.11,.2), thermal(t), ready);
        vec2 edges = abs(fract(lb * (6./PI) + .5) - .5);
        vec2 aa = max(fwidth(lb) * (6./PI), vec2(.001));
        float line = 1. - smoothstep(.0,1.2,min(edges.x/aa.x,edges.y/aa.y));
        return mix(c, vec3(.035,.08,.18), line * grid * .62);
      }
      vec3 galactic(vec3 p) {
        vec3 d = normalize(basis * p);
        return lookup(vec2(atan(-d.x,-d.z), asin(clamp(d.y,-1.,1.))));
      }
      vec4 shell(vec2 p) {
        vec3 ray = normalize(vec3(p * fov, -1.));
        float impact = eye * length(ray.xy);
        float delta = abs(impact - limit);
        float px = max(.0001, fwidth(impact));
        float halo = exp(-abs(impact-1.) * 40.)*.52;
        float boundary = 1.-smoothstep(.22*px,1.28*px,delta);
        vec3 c = vec3(.32,.72,1.) * boundary + vec3(.37,.55,1.) * halo;
        float alpha = max(halo, boundary);
        if (impact < 1.) {
          float root = sqrt(1. - impact*impact);
          vec3 mid = vec3(0.,0.,eye) - eye * ray.z * ray;
          vec3 nearSide = mid - ray*root;
          vec3 farSide = mid + ray*root;
          // Open a circular cap facing the camera to reveal the survey volume.
          float facing = dot(nearSide, normalize(vec3(.055,.105,1.)));
          float edge = .834;
          float opening = smoothstep(edge-.004,edge+.004,facing)*cutaway;
          vec3 farColor = galactic(farSide) * (.029 + .095*pow(impact,3.)) + vec3(.005,.016,.044);
          vec3 front = galactic(nearSide);
          front *= .5 + .48*sqrt(root);
          front += vec3(.36,.62,.95)*pow(1.-root,3.);
          c += mix(front, farColor, opening);
          c += vec3(.91,.72,.43)*exp(-abs(facing-edge)*160.)*cutaway;
          alpha = 1.;
        }
        float fade = smoothstep(.52,1.18,eye);
        return vec4(c,alpha*fade);
      }
      vec4 allSky(vec2 p) {
        vec2 q = p * vec2(1.,2.) / skySize;
        float r = length(q);
        if (r > 1.) return vec4(0.);
        float theta = asin(q.y);
        float l = -PI*q.x/max(.00001,cos(theta));
        float b = asin(clamp((2.*theta+sin(2.*theta))/PI,-1.,1.));
        float f = cos(b)*cos(l), n = sin(b), e = cos(b)*sin(l);
        float c = sin(direction.y), s = cos(direction.y);
        vec2 lb = vec2(direction.x + atan(e,f*c-n*s), asin(clamp(f*s+n*c,-1.,1.)));
        vec3 col = lookup(lb);
        float px = length(p);
        float cursor = smoothstep(6.,7.,px) - smoothstep(8.,9.,px);
        col = mix(col,vec3(.02,.04,.1),cursor*.92);
        col += vec3(.95)*(smoothstep(8.,9.,px)-smoothstep(9.,10.,px));
        return vec4(col,1.);
      }
      void main() {
        vec2 p = .5 * screen * xy;
        vec4 a = vec4(0.);
        if (skyMap < 1.) a = shell(p/min(screen.x,screen.y));
        if (skyMap > 0.) a = mix(a, allSky(p), skyMap);
        gl_FragColor = vec4(a.rgb, opacity * a.a);
      }`
  })
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  canvas.frustumCulled = false
  canvas.renderOrder = 1
  scene.add(canvas)

  let map: Uint8Array<ArrayBuffer>, points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  // DR16Q, VizieR VII/289/dr16q (Lyke et al. 2020). Random sample
  // without replacement (NumPy PCG64 seed 2018) from z > 0. Galactic
  // Cartesian coordinates follow Stellar.position, int16 LE in Mly.
  function setQuasars (buffer: ArrayBuffer) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Int16Array(buffer), 3))
    const pointMaterial = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float pointSize, intensity;
        varying vec4 colorQ;
        void main() {
          vec4 p = modelViewMatrix * vec4(position,1.);
          float r = length(position) / 28000.;
          vec3 c = mix(vec3(.3,.88,1.),vec3(.53,.51,1.),smoothstep(.18,.68,r));
          c = mix(c,vec3(1.,.62,.36),smoothstep(.66,.94,r));
          colorQ = vec4(c, intensity*(.118+.31*r*r));
          gl_PointSize = pointSize * (1.6 + 1.5*r);
          gl_Position = projectionMatrix*p;
        }`,
      fragmentShader: `
        varying vec4 colorQ;
        void main() {
          vec2 p = gl_PointCoord - .5;
          gl_FragColor = vec4(colorQ.rgb,colorQ.a*exp(-17.*dot(p,p)));
        }`
    })
    points = new THREE.Points(geometry, pointMaterial)
    points.scale.setScalar(1e6)
    points.position.copy(globe.view.center)
    points.renderOrder = 2
    scene.add(points)
  }

  // PR3 SMICA I_STOKES, Galactic HEALPix NESTED via CDS HiPS order 1
  // (NSIDE 512). Bilinear sampling at cell centers, south to north,
  // l increasing from 0. Store 3 µK per byte step with a bias of 128.
  function setSky (buffer: ArrayBuffer, preview = false) {
    if (preview && map) return
    const data = new Uint8Array(buffer)
    if (!preview) map = data
    const texture = new THREE.DataTexture(data, preview ? width / 8 : width, preview ? height / 8 : height,
      context.capabilities.isWebGL2 ? THREE.RedFormat : THREE.LuminanceFormat)
    if (context.capabilities.isWebGL2) texture.wrapS = THREE.RepeatWrapping
    texture.minFilter = texture.magFilter = THREE.LinearFilter
    texture.needsUpdate = true
    uniforms.temperatures.value?.dispose()
    uniforms.temperatures.value = texture
    uniforms.ready.value = 1
  }

  const pending = new Set<string>(), failed = new Set<string>()
  function load (includePoints = true) {
    if (!map && !uniforms.temperatures.value && !pending.has('Planck map')) {
      const files = import.meta.glob<string>('/.generated/sky-preview.bin', { eager: true, query: '?url', import: 'default' })
      fetch(files['/.generated/sky-preview.bin']).then(async response => {
        if (!response.ok || map) return
        const buffer = await response.arrayBuffer()
        if (buffer.byteLength === width * height / 64) {
          setSky(buffer, true)
          invalidate()
        }
      }).catch(() => {}) // Optional transition layer. The full map loads independently.
    }
    function request (name: string, url: string, bytes: number, receive: (data:ArrayBuffer)=>void) {
      if (pending.has(name)) return
      pending.add(name)
      failed.delete(name)
      fetch(Surfaces.base + url + '?v=17').then(response => {
        if (!response.ok) throw Error(String(response.status))
        return response.arrayBuffer()
      }).then(data => {
        if (data.byteLength !== bytes) throw Error('Incomplete data')
        receive(data)
      }).catch(() => failed.add(name)).finally(() => {
        pending.delete(name)
        invalidate()
      })
    }
    if (!map) request('Planck map', 'planck-smica.bin', width * height, setSky)
    if (!points && includePoints) request('Quasars', 'dr16q.bin', 6 * quasars, setQuasars)
  }
  function draw (renderer: THREE.WebGLRenderer, lens: THREE.PerspectiveCamera, camera: View, depth: number, w: number, h: number) {
    const problem = [...failed].filter(name => name === 'Planck map' || !(camera.skyMap ?? 0))
    skyStatus.update({ horizon: map && (camera.skyMap || points) ? ''
      : problem.length ? problem.join(' · ') + ' unavailable · Retry' : map ? 'Loading quasars…' : 'Loading Planck sky…' })
    const u = uniforms
    u.screen.value.set(w, h)
    u.basis.value.setFromMatrix4(lens.matrixWorld)
    u.eye.value = depth / surface
    u.fov.value = camera.span / depth
    u.skyMap.value = (camera.skyMap ?? 0) || 0
    u.skySize.value = Math.min(w, 2 * Math.max(h - 124, h * .61)) * .46 * ((camera.skyZoom ?? 1) || 1)
    u.direction.value.set(camera.yaw, camera.tilt)
    u.grid.value = +options.grid
    u.opacity.value = (camera.horizon ?? 0)
    u.contrast.value = 1 / options.range
    u.cutaway.value = +options.cutaway
    if (points) {
      u.intensity.value = (camera.horizon ?? 0) * (1 - u.skyMap.value) * THREE.MathUtils.smoothstep(camera.span, 5e9, 30e9)
      u.pointSize.value = renderer.getPixelRatio() * THREE.MathUtils.clamp(Math.min(w, h) / 800, .57, 1.2)
      points.visible = options.points && options.cutaway && u.intensity.value > .01
    }
    if (camera.skyMap && map) {
      const t = Horizon.sample(map, camera.yaw, camera.tilt)
      const l = ((camera.yaw * 180 / Math.PI) % 360 + 360) % 360
      const b = 90 - camera.tilt * 180 / Math.PI
      skyStatus.update({ reading: 'ℓ ' + l.toFixed(1) + '°   b ' + b.toFixed(1) + '°   ' + (t > 0 ? '+' : '') + t + ' µK' })
    }
    const clear = renderer.autoClear
    renderer.autoClear = false
    renderer.render(scene, lens)
    renderer.autoClear = clear
  }
  function pins (ctx: CanvasRenderingContext2D, camera: View, w: number, h: number, depth: number, mark: Mark) {
    if ((camera.horizon ?? 0) < .8 || (camera.skyMap ?? 0) > .1) return
    const short = Math.min(w, h)
    function spot (item: AtlasNode, x: number, y: number, r: number) {
      ctx.globalAlpha = (camera.horizon ?? 0)
      ctx.strokeStyle = ctx.shadowColor = item.color
      ctx.shadowBlur = 8
      ctx.lineWidth = 1.6
      ctx.fillStyle = '#071023a8'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, 2 * Math.PI)
      ctx.fill()
      ctx.stroke()
      ctx.shadowBlur = 0
      ctx.fillStyle = item.color
      ctx.beginPath()
      ctx.arc(x, y, 2.8, 0, 2 * Math.PI)
      ctx.fill()
      mark(item, { x, y }, r + 13, r + 6)
    }
    if (options.cutaway || camera.span < 48e9) spot(web, w / 2, h / 2, 12)
    if (camera.span > 98e9) {
      const r = short * surface / camera.span / Math.sqrt(1 - (surface / depth) ** 2)
      spot(sky, w / 2 + r * .61, h / 2 - r * .61, 9)
    }
  }
  return { options, draw, pins, load }
}

export { Horizon, createHorizon }
