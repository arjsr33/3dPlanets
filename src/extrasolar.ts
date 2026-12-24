import type { Surface } from './bodies.ts'
import type { AtlasNode, Sky } from './atlas.ts'
import * as THREE from 'three'
import { Orbits } from './orbits.ts'
import { Stellar } from './stellar.ts'

interface Orbiter {
  item: AtlasNode
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  radius: number
  at?: (day: number) => THREE.Vector3
}

function createStarMaterials () {
  const bytes = new Uint8Array(256 * 256 * 4)
  let seed = 91821
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    bytes[i] = seed >>> 24
  }
  const noise = new THREE.DataTexture(bytes, 256, 256, THREE.RGBAFormat)
  noise.minFilter = noise.magFilter = THREE.LinearFilter
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.needsUpdate = true
  const surface = new THREE.ShaderMaterial({
    uniforms: {
      grain: { value: noise }, tint: { value: new THREE.Color() },
      star: { value: false }, gas: { value: false }, time: { value: 0 }
    },
    vertexShader: `
      varying vec3 local, facing, eye;
      void main() {
        local = position;
        facing = normalMatrix * normal;
        vec4 mv = modelViewMatrix * vec4(position,1.);
        eye = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 local, facing, eye;
      uniform sampler2D grain;
      uniform vec3 tint;
      uniform bool star, gas;
      uniform float time;
      float noiseAt(vec3 p) {
        float z = floor(p.z);
        vec2 xy = p.xy + z * vec2(37., 17.) + .5;
        return mix(texture2D(grain, xy / 256.).r, texture2D(grain, (xy + vec2(37.,17.))/256.).r, smoothstep(0.,1.,fract(p.z)));
      }
      float cloud(vec3 p) {
        return .5 * noiseAt(p) + .28 * noiseAt(p*2.1) + .15 * noiseAt(p*4.3) + .07 * noiseAt(p*9.2);
      }
      void main() {
        vec3 p = normalize(local);
        vec3 n = normalize(facing);
        float mu = max(0.,dot(n,normalize(eye)));
        if (star) {
          float t = time * .16;
          float cell = cloud(38.*p + t) + .27 * noiseAt(225.*p-t);
          vec3 sun = tint * (.78+.64*cell) + .2 * smoothstep(.53,.96,cell);
          gl_FragColor = vec4(sun * (.55 + .52*pow(mu,.6)),1.);
          return;
        }
        float f = cloud(6.*p);
        vec3 color;
        if (gas) {
          float lat = p.y + .06*(f-.5);
          float band = cloud(vec3(lat*23.,p.x,p.z)) + .14*sin(lat*100.+f*6.);
          color = mix(tint*.49, vec3(1.,.94,.89), clamp(band*1.35-.18,0.,1.));
          color += .19 * (cloud(p*68.)-.5);
        } else {
          float terrain = cloud(p*28.+4.*f);
          color = tint * (.52+.66*f) + .27*(terrain-.5) + .15*(cloud(p*135.)-.5);
          color *= .67 + .38*smoothstep(.39,.47,f+terrain*.1);
          color += vec3(.23,.22,.17)*smoothstep(.54,.72,f+terrain*.1);
        }
        float lit = max(0.,dot(n,normalize(vec3(-.76,.43,.98))));
        float rim = pow(1.-mu,3.);
        gl_FragColor = vec4(color * (.105+.98*sqrt(lit)) + rim*vec3(.17,.24,.30)*lit,1.);
      }`
  })
  const glow = new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color() } },
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 facing, eye;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position,1.);
        eye = -mv.xyz;
        facing = normalMatrix * normal;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying vec3 facing, eye;
      void main() {
        float mu = dot(normalize(facing), normalize(eye));
        float h = max(0.,sqrt(max(0.,1.-mu*mu))*2.8-1.);
        gl_FragColor = vec4(tint, (.17*exp(-2.5*h)+.42*exp(-11.*h)) * (1.-smoothstep(.95,1.8,h)));
      }`
  })

  return { noise, surface, glow }
}

// Sizes and orbital periods come from the archive. Surface patterns are illustrative.
// Share the sphere and noise field between all catalogued systems.
function createExosystem (sky: Sky) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(48, 1, .005, 1500)
  const background = sky.clone()
  background.material = sky.material.clone()
  scene.add(background)
  const sphere = new THREE.SphereGeometry(1, 96, 64)
  const group = new THREE.Group()
  scene.add(group)
  const raycaster = new THREE.Raycaster()
  const center = new THREE.Vector3()
  const point = new THREE.Vector3()
  const { noise, surface, glow } = createStarMaterials()
  const palette = [0x91b8bd, 0xb88068, 0xd1a77b, 0xafac9e, 0x7399bc, 0xc2a090, 0xc4af88]
  let host: AtlasNode, bodies: Orbiter[] = [], days: number, rate: number, time = 0
  let selected: Orbiter | undefined, distance: number, zoom: number, yaw: number, tilt: number, focus: number
  function load (next: AtlasNode) {
    if (host === next) return
    host = next
    for (const child of [...group.children]) {
      if (child instanceof THREE.Line) child.geometry.dispose()
      if (child instanceof THREE.Line || child instanceof THREE.Mesh) child.material.dispose()
      group.remove(child)
    }
    days = 0
    const periods = host.worlds.map(p => p.period).filter(Boolean)
    rate = periods.length ? Math.min(...periods) / 45 : 0
    const extents = host.worlds.filter(p => p.axis).flatMap(p =>
      [p.axis * (1 - (p.e ?? 0)), p.axis * (1 + (p.e ?? 0))])
    const near = extents.length ? Math.min(...extents) : 1
    const range = extents.length ? Math.log(Math.max(...extents) / near) : 0
    bodies = [host, ...host.worlds].map((item, index) => {
      const mat = surface.clone()
      mat.uniforms.grain.value = noise
      mat.uniforms.star.value = !index
      mat.uniforms.gas.value = item.radius >= 4
      mat.uniforms.tint.value.setHex(index ? palette[(host.name.charCodeAt(0) + index) % palette.length] : host.color)
      const mesh = new THREE.Mesh(sphere, mat)
      const radius = index ? .22 + .12 * Math.cbrt(item.radius || 1) : 1.25
      mesh.scale.setScalar(radius)
      group.add(mesh)
      if (!index) {
        const halo = new THREE.Mesh(sphere, glow)
        glow.uniforms.tint.value.setHex(host.color)
        halo.scale.setScalar(2.8)
        mesh.add(halo)
        return { item, mesh, radius }
      }
      const orbit = Orbits.fromElements({
        a: item.axis || 1, e: item.e || 0, period: item.period || 1,
        ...Stellar.layout(index)
      })
      // Compress the range in AU, preserving the direction and timing of
      // Kepler motion. Separate very similar orbits a little for readability.
      function compact (xyz: number[]) {
        const r = Math.hypot(...xyz)
        const rank = host.worlds.length === 1 ? .66 : (index - 1) / (host.worlds.length - 1)
        const scale = item.axis && range > .01 ? Math.log(r / near) / range : rank
        return new THREE.Vector3(...xyz).multiplyScalar((4 + 12 * (.68 * scale + .32 * rank)) / r)
      }
      if (item.axis) {
        const points = Array.from({ length: 192 }, (_, i) => compact(orbit.point(i * Math.PI / 96)))
        const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),
          new THREE.LineBasicMaterial({ color: 0x94badc, opacity: .32, transparent: true }))
        group.add(line)
      }
      return { item, mesh, radius, at: (d: number) => compact(orbit.position(item.period ? d : 0)) }
    })
    distance = 46
    center.set(0, 0, 0)
    yaw = .35
    tilt = .78
    focus = 0
  }

  function select (item: AtlasNode|null, instant: boolean) {
    selected = bodies.find(body => body.item === item)
    zoom = 1
    if (instant) focus = selected ? 1 : 0
  }

  function draw (renderer: THREE.WebGLRenderer, dt: number, speed: number, pullback: number, instant: boolean) {
    time += dt * Math.min(speed, 1)
    days += rate * speed * dt
    const { clientWidth: w, clientHeight: h } = renderer.domElement
    const lerp = instant ? 1 : 1 - Math.exp(-dt * 7)
    focus = THREE.MathUtils.lerp(focus, selected ? 1 : 0, lerp)
    for (const body of bodies) {
      const { mesh, at } = body
      mesh.material.uniforms.time.value = time
      mesh.rotation.y = time * .066
      if (at) mesh.position.copy(at(days))
    }
    // Follow a moving target exactly once close. On exit keep its last
    // position as the starting point for the pullback.
    if (selected) center.lerp(selected.mesh.position, lerp + (1 - lerp) * focus)
    else center.multiplyScalar(1 - lerp)
    for (const child of group.children) {
      if (child instanceof THREE.Line) child.material.opacity = .32 * (1 - focus)
    }
    const targetDistance = selected ? selected.radius * (1 + 2.95 / zoom) : 46 / zoom
    distance = THREE.MathUtils.lerp(distance, targetDistance, lerp)
    const d = distance * pullback
    camera.aspect = w / h
    camera.zoom = Math.min(1, camera.aspect)
    camera.near = d * .001
    camera.far = d + 750
    camera.position.setFromSphericalCoords(d, tilt, yaw).add(center)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    background.position.copy(camera.position)
    background.material.opacity = .7 / pullback
    renderer.render(scene, camera)
    const labels = []
    if (focus < .08 && pullback <= 1) {
      for (const { mesh, item } of bodies) {
        point.copy(mesh.position).project(camera)
        if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue
        labels.push({ star: item, x: (1 + point.x) * w / 2, y: (1 - point.y) * h / 2, radius: mesh.scale.x * Math.min(w,h) / d })
      }
    }
    return labels
  }

  function pick (x: number, y: number, w: number, h: number) {
    if (selected) return null
    raycaster.setFromCamera(new THREE.Vector2(x * 2 / w - 1, 1 - y * 2 / h), camera)
    const hit = raycaster.intersectObjects(bodies.map(body => body.mesh), false)[0]
    return hit && bodies.find(b => b.mesh === hit.object)?.item
  }
  function rotate (dx: number, dy: number) {
    yaw -= dx * .008 / zoom
    tilt = THREE.MathUtils.clamp(tilt - dy * .008 / zoom, .025, Math.PI - .025)
  }

  return {
    load, select, draw, rotate, pick,
    get rate () { return rate },
    get zoom () { return zoom },
    set zoom (value) { zoom = value }
  }
}

export { createStarMaterials, createExosystem }
