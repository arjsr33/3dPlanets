import type { Uniforms } from './bodies.ts'
import * as THREE from 'three'

// Accelerated illustration of solar activity. Only the sunspot positions
// and background intensity come from HMI. The replay uses a separate material.
const SolarMotion = (() => {
  const region = [0.064, -0.391, 0.918]
  const polarLag = 1 - 25 / 36
  const rates = [0.25, 0.5, 1, 2, 4]
  const lag = (angle: number, y: number) => angle * polarLag * y * y

  function randomSequence (seed: number) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
  }

  // Build a small periodic field once, instead of searching neighboring
  // convection cells at every fragment of a zoomed-in high DPI screen.
  let cachedField: { pixels: Uint8Array<ArrayBuffer>, size: number } | undefined
  function cellField () {
    if (cachedField) return cachedField
    const random = randomSequence(3842)
    const count = 16
    const size = 512
    const pixels = new Uint8Array(size * size * 4)
    const points = Array.from({ length: count * count }, () =>
      [0.08 + random() * 0.84, 0.08 + random() * 0.84, random(), random()])
    const at = (x: number, y: number) => points[((y + count) % count) * count + (x + count) % count]
    const smooth = (t: number) => t * t * (3 - 2 * t)
    for (let i = 0; i < pixels.length; i += 4) {
      const u = ((i / 4) % size + 0.5) * count / size
      const v = (Math.floor(i / (size * 4)) + 0.5) * count / size
      const x = Math.floor(u)
      const y = Math.floor(v)
      const fx = smooth(u - x)
      const fy = smooth(v - y)
      for (let k = 2; k < 4; k++) {
        const top = at(x, y)[k] * (1 - fx) + at(x + 1, y)[k] * fx
        const bottom = at(x, y + 1)[k] * (1 - fx) + at(x + 1, y + 1)[k] * fx
        pixels[i + k - 2] = 255 * (top * (1 - fy) + bottom * fy)
      }
      // Break up polygonal edges with seamless ripples below a cell's scale.
      const a = u * Math.PI * 2 / count, b = v * Math.PI * 2 / count
      const px = u + .047 * Math.sin(26*b + Math.sin(19*a + 15*b)) + .019*Math.sin(69*b - 50*a)
      const py = v + .051 * Math.cos(23*a + Math.cos(14*b - 20*a)) + .018*Math.sin(62*a + 43*b)
      let d1 = Infinity
      let d2 = Infinity
      let energy = 0
      for (let j = y - 1; j <= y + 1; j++) {
        for (let l = x - 1; l <= x + 1; l++) {
          const point = at(l, j)
          const d = (l + point[0] - px) ** 2 + (j + point[1] - py) ** 2
          if (d < d1) {
            d2 = d1
            d1 = d
            energy = point[2]
          } else if (d < d2) d2 = d
        }
      }
      // Cool lanes occur where two expanding cells meet.
      const edge = Math.sqrt(d2) - Math.sqrt(d1)
      pixels[i + 2] = 255 * (1 - Math.exp(-7 * edge))
      pixels[i + 3] = 255 * energy
    }
    cachedField = { pixels, size }
    return cachedField
  }

  // Inverse of the extra longitudinal drift used to place a loop's feet.
  const rotation = `
    uniform float shear;
    vec3 advect(vec3 p, float angle) {
      float c = cos(angle), s = sin(angle);
      return vec3(c*p.x + s*p.z, p.y, c*p.z - s*p.x);
    }
  `

  const surface = `
    ${rotation}
    uniform sampler2D cells;
    uniform float seconds, flash, afterglow;
    uniform vec3 activeCenter;
    // Triplanar sampling keeps the pattern attached through arbitrary turns
    // without seams at the equator or pinching near the poles.
    vec4 field(vec3 p, vec3 w) {
      return texture2D(cells, p.yz) * w.x
           + texture2D(cells, p.zx) * w.y
           + texture2D(cells, p.xy) * w.z;
    }
    vec3 weights(vec3 p) {
      vec3 q = p * p;
      q *= q;
      return q / (q.x + q.y + q.z);
    }
    vec3 plasma(vec3 p, vec3 base, float mu) {
      vec3 w = weights(p);
      float t = seconds;
      vec3 flow = field(p * 1.45 + vec3(.006,-.008,.004)*t, w).rgb - .5;
      vec4 network = field(p * 3.8 + .17*flow + vec3(-.006,.012,.004)*t, w);
      vec3 drift = .065 * (network.rgb - .5) + .17 * flow;
      vec4 medium = field(p*9.1 + drift + t*vec3(.012,.009,-.006), w);
      // Neighboring hot upflows expand and fade on independent cycles.
      float age = .5 + .5 * sin(1.68*t + network.g*8. + flow.x*5.);
      vec3 small = p * 34. + 1.95*drift + .039 * medium.rga;
      vec4 grain = mix(field(small + t*vec3(.009,-.007,.015), w),
                       field(small.zxy*1.19 - t*vec3(.008,.011,.005),w.zxy),
                       smoothstep(.12,.88,age));
      float convection = .235*(medium.b-.69) + .125*(medium.a-.5)
                       + .49*(grain.b-.69) + .22*(grain.a-.5)
                       + .14*(network.r-.5) + .105*flow.x;
      float strength = .72 + .08*flow.x + .026*sin(.54*t + network.r*4.);
      float spot = smoothstep(.15, strength, base.g);
      float heat = (.72 + convection + (base.g-.77)*.6) * (.14+.86*spot);
      // Compressed dynamic range leaves room for hot flare kernels.
      heat = clamp(heat, .02, 1.14) * (.48 + .52 * pow(mu,.65));
      vec3 color = vec3(smoothstep(.015,.55,heat), pow(heat,1.38), .54*pow(heat,2.9));
      color *= .38 + .62*spot;
      color += vec3(1., .31, .035) * exp(-mu*8.) * (.23 + network.r);
      float distanceToRegion = distance(p, activeCenter);
      float bright = (.32 + network.r) * exp(-distanceToRegion * 24.);
      color += vec3(1.,.49,.10) * bright * (.38 + .96*afterglow);
      // A fast rise, then a wider, slower cooling envelope.
      color += vec3(1.,.96,.72) * flash * bright * (1.8 + 2.4*medium.r);
      return color;
    }

    vec3 atmosphere(vec3 direction, float r) {
      vec3 w = weights(direction);
      float h = max(0., r - 1.);
      float t = seconds;
      // A diffuse corona and many short, evolving chromospheric jets.
      vec3 drift = vec3(.008, -.011, .006);
      float cloud = field(direction*.91 + drift*t,w).r;
      vec3 column = direction + vec3(.15,-.07,.12)*h*(cloud-.5);
      float ray = field(column*4.5 - .007*t + h*.36, w).g;
      float spray = field(column*24. + drift*t*1.9 - h*1.3,w).r;
      float lengthScale = .004 + .028*spray*spray + .02*ray*ray;
      float jet = exp(-h/lengthScale) * (.52 + spray);
      float veil = (.135 + .65*cloud*cloud + .23*ray) * exp(-h*(12.-6.*cloud));
      return vec3(1.,.43,.065)*jet + vec3(1.,.26,.03)*veil;
    }
  `

  // Strands share a magnetic region, with slightly different footpoints,
  // inclinations and radii. Each is a continuous strip in solar coordinates.
  const arcVertex = `
    ${rotation}
    uniform float seconds, flash, afterglow;
    attribute vec3 across;
    attribute vec4 arch, timing;
    varying vec4 light;
    varying vec2 strip;
    void main() {
      float t = seconds, s = uv.x, seed = timing.x;
      float phase = t * timing.z + timing.y;
      float rise = .5 - .5 * cos(phase);
      float energy = smoothstep(.10,.89,rise);
      float burst = afterglow * timing.w;
      float angle = s * 3.14159265;
      float arc = sin(angle);
      vec3 axis = normalize(cross(position, across));
      float twist = seed + 4.*angle + .68*t;
      float threads = .04*sin(twist) + .016*sin(3.*twist + t) + .009*cos(angle*31. + seed);
      float width = arch.x;
      float height = arch.y * (.58 + .55*energy + .60*burst);
      // A prominence swells, lifts and thins while the lower arcade persists.
      float liftPhase = fract(t * .059 + .27 + .006*sin(seed));
      float plume = step(.139, arch.y) * smoothstep(.04, .71, liftPhase);
      height += .155*plume;
      energy *= 1. - .96*plume*smoothstep(.54, .91, liftPhase);
      vec3 dir = position + across * width * (cos(angle) + arc*(.28*sin(phase) + 1.2*plume + threads))
               + axis * width * arc * (arch.z + threads + .11*sin(phase + angle));
      float lift = height * arc * (1. + threads + .065*sin(2.*angle + phase));
      vec3 path = normalize(dir) * (.998 + lift);
      path = advect(path, -shear * position.y * position.y);
      // Widen in the camera plane perpendicular to the local arch tangent.
      vec3 lean = across * (.28*sin(phase) + 1.2*plume) + axis * (arch.z + .11*sin(phase + angle));
      vec3 slope = -across * width * arc + (height * position + width * lean) * cos(angle);
      slope = advect(slope, -shear * position.y * position.y);
      vec4 point = modelViewMatrix * vec4(path,1.);
      vec3 projected = mat3(modelViewMatrix) * slope;
      // Taper strands viewed end-on so a turn through the line of sight
      // does not unfold into a triangular fan of overexposed pixels.
      vec3 side = cross(normalize(projected), normalize(point.xyz));
      side /= max(length(side), .52);
      float taper = .58 + .42*smoothstep(0.,.44,arc);
      point.xyz += side * uv.y * arch.w * length(modelViewMatrix[0].xyz) * taper;
      gl_Position = projectionMatrix * point;
      float hot = timing.w*flash;
      float lifetime = step(.139, arch.y) * (1. - smoothstep(.0,.08,liftPhase) + smoothstep(.84,.995,liftPhase));
      float emission = (.12 + .88*energy + 1.6*burst) * (.52 + .48*sin(seed*38.41)*sin(seed*38.41));
      light = vec4(emission * (1.-lifetime), hot, seed, timing.z);
      strip = uv;
    }
  `
  const arcFragment = `
    uniform float seconds;
    varying vec4 light;
    varying vec2 strip;
    void main() {
      float s = strip.x, v = strip.y, seed = light.z;
      float core = exp(-80. * v * v);
      float sheath = exp(-4.2 * v * v);
      // Streams drain from the apex toward either foot and accelerate
      // as they descend. A second, finer flow breaks up the bright threads.
      float travel = sqrt(abs(s-.5) + .007);
      float phase = travel * 34. - seconds * light.w * 7. + seed;
      float rain = pow(.5 + .5*cos(phase + .65*sin(phase*.6 + seed)), 5.);
      float fine = .5 + .5*sin(129.*s - seconds*5.6 + seed*7.);
      float feet = exp(-min(s, 1.-s)*10.);
      float strength = light.x * (.22 + .62*rain + .13*fine + .42*feet) + light.y*.56;
      vec3 color = vec3(1.,.19,.025)*sheath*.25 + vec3(1.,.54,.095)*core*.82;
      color += vec3(.26,.45,.44)*core*(rain + light.y);
      gl_FragColor = vec4(color*min(1.,strength), min(1.,strength*sheath));
    }
  `

  // Approximate centers of active regions in the initial HMI view, then
  // additional illustrative groups at the limb and over the far hemisphere.
  // Entries are direction, half-span, height, bearing, number of strands.
  const regions = [
    [...region, .077, .076, -.40, 21],
    [.32, -.39, .86, .059, .048, .44, 9],
    [.28, .14, .95, .048, .053, .37, 10],
    [-.879, .18, .44, .065, .078, 1.08, 12],
    [-.92, .27, .28, .127, .166, 1.08, 27],
    [.88, -.38, .28, .109, .138, 1.88, 23],
    [.90, .32, .28, .068, .086, 1.44, 13],
    [-.78, -.56, .27, .061, .074, 2.26, 10],
    [.26, .91, .32, .044, .067, -.17, 10],
    [-.31, -.88, .36, .058, .052, -.33, 8],
    [-.99, -.07, -.09, .11, .115, 1.53, 16],
    [.99, .01, -.09, .06, .085, 1.37, 12],
    [.71, -.13, -.69, .095, .119, .5, 18],
    [.52, .45, -.72, .09, .16, -.3, 17],
    [-.75, -.27, -.61, .118, .13, -.5, 16],
    [-.67, .63, -.4, .07, .09, .5, 11],
    [.03, .4, -.92, .075, .18, 1.32, 19],
    [-.09, -.55, -.83, .113, .084, .18, 13]
  ]

  function arcGeometry () {
    const steps = 56
    const random = randomSequence(2141)
    const positions: number[] = [], axes: number[] = [], arches: number[] = [], times: number[] = [], uvs: number[] = [], indices: number[] = []
    regions.forEach(([x, y, z, width, height, bearing, count], index) => {
      const center = new THREE.Vector3(x, y, z).normalize()
      const east = new THREE.Vector3(z, 0, -x).normalize()
      const north = new THREE.Vector3().crossVectors(center, east)
      const delay = index === 4 ? 2.2 : random() * 2 * Math.PI
      const frequency = .4 + random() * .46
      for (let i = 0; i < count; i++) {
        const scale = .49 + random() * .64
        const angle = bearing + (random() - .5)*.53
        const axis = east.clone().multiplyScalar(Math.cos(angle)).addScaledVector(north, Math.sin(angle))
        const root = center.clone().addScaledVector(east, width*(random()-.5)*.54)
          .addScaledVector(north, width*(random()-.5)*.4).normalize()
        const shape = [width*scale, height*scale*(.77+.35*random()), random()*.74-.37,
          (.012+.029*random()) * Math.sqrt(width / .10)]
        const pulse = [random()*17, delay + random()*1.85, frequency * (.89+random()*.22), index === 0 ? 1 : 0]
        for (let j = 0; j <= steps; j++) {
          const n = positions.length / 3
          if (j) indices.push(n-2, n-1, n, n, n-1, n+1)
          for (const side of [-1, 1]) {
            positions.push(root.x, root.y, root.z)
            axes.push(axis.x, axis.y, axis.z)
            arches.push(...shape)
            times.push(...pulse)
            uvs.push(j / steps, side)
          }
        }
      }
    })
    const geometry = new THREE.BufferGeometry()
    for (const [name, values, size] of [
      ['position', positions, 3], ['across', axes, 3], ['arch', arches, 4], ['timing', times, 4], ['uv', uvs, 2]
    ] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
    geometry.setIndex(indices)
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.35)
    return geometry
  }

  function envelope (age: number) {
    if (age < 0) return { flash: 0, afterglow: 0 }
    return {
      flash: (1 - Math.exp(-age * 5)) * Math.exp(-age * .91),
      afterglow: (1 - Math.exp(-age * 1.55)) * Math.exp(-age * .36)
    }
  }

  function create (uniforms: Uniforms) {
    const { pixels, size } = cellField()
    const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.generateMipmaps = true
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.needsUpdate = true
    Object.assign(uniforms, {
      cells: { value: texture }, simulation: { value: false },
      seconds: { value: 0 }, shear: { value: 0 },
      activeCenter: { value: new THREE.Vector3(...region).normalize() },
      flash: { value: 0 }, afterglow: { value: 0 }
    })
    const arcs = new THREE.Mesh(arcGeometry(), new THREE.ShaderMaterial({
      uniforms, vertexShader: arcVertex, fragmentShader: arcFragment,
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      premultipliedAlpha: true, blending: THREE.AdditiveBlending
    }))
    arcs.visible = false
    let rotation = 0
    let nextFlare = 2.4
    let elapsed = -1
    let interval = 18
    const trigger = () => {
      elapsed = 0
      interval = 21 + Math.sin(interval * 2.713) * 6
      nextFlare = uniforms.seconds.value + interval
    }
    function step (delta: number, turn: number) {
      if (!uniforms.simulation.value) return
      rotation += turn
      uniforms.shear.value = lag(rotation, 1)
      uniforms.seconds.value += delta
      if (uniforms.seconds.value >= nextFlare) trigger()
      if (elapsed >= 0) elapsed += delta
      const burst = envelope(elapsed)
      uniforms.flash.value = burst.flash
      uniforms.afterglow.value = burst.afterglow
    }
    function dispose () {
      arcs.geometry.dispose()
      arcs.material.dispose()
      texture.dispose()
    }
    return { arcs, step, trigger, dispose, get rotation () { return rotation } }
  }

  return { surface, create, rates, region, lag, cellField, envelope }
})()

export { SolarMotion }
