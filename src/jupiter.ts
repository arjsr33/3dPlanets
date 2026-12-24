import type { BodyData, Uniforms } from './bodies.ts'
import { byId } from './dom.ts'
import * as THREE from 'three'

// Cloud motion in a frame rotating with Jupiter's magnetic field (System III).
const JupiterWeather = (() => {
  // Planetographic latitude, eastward m/s. HST 1995–98, plus Voyager at
  // the two southernmost jets. https://britastro.org/jupiter/guide/P2_Jetstreams.pdf
  const jets = [
    [-66.6, 25], [-61.2, 28.6], [-52.4, 44.8], [-42.9, 45.6], [-36.3, 40.2],
    [-32.3, -11.6], [-26.4, 56.8], [-19, -51.3], [-7.2, 153.6], [0, 76.7],
    [6.5, 105], [16.6, -15.2], [23.5, 135.4], [30.7, -14.7], [34.7, 39.7],
    [39, -16], [42.3, 26.4], [46.5, 18.9], [55.3, 24.1], [63.5, 21.6], [68.1, 34.7]
  ]
  // Estimated lulls between high-latitude eastward jets. Fade out at the poles.
  const lulls = [-90, -73, -64, -57, -48, -39.5, 44.5, 51, 59, 66, 74, 90]
  const profile = jets.concat(lulls.map(lat => [lat, 0])).sort((a, b) => a[0] - b[0])
  const tau = 2 * Math.PI
  const cycle = 3072
  const period = 4.5 // Earth days per turn of the collar, Rogers (2008), 2006 observations.
  const hoursPerSecond = 8
  // Center and semi-axes of the oval on the 4096 x 2048 cylindrical base map.
  const center = [1499 / 4096, 1 - 1249 / 2048]
  const radii = [94 / 4096, 55 / 2048]

  function orientation (data: Pick<BodyData, 'equatorial' | 'polar' | 'obliquity'>, zoom: number): [number, number, number] {
    const lat = (center[1] - 0.5) * Math.PI
    // The polar scaling of the mesh changes the direction to the storm.
    const pitch = Math.atan(Math.tan(lat) * data.polar / data.equatorial)
    const t = Math.max(0, Math.min(1, (zoom - 1) / 3))
    return [-0.14 + (pitch + 0.14) * t, tau * (0.25 - center[0]), -data.obliquity * tau / 360]
  }

  function windRows ({ equatorial, polar }: Pick<BodyData, 'equatorial' | 'polar'>, size = 1024) {
    // Convert geographic to parametric latitude on the oblate mesh. Encode
    // whole turns per cycle so even a long-running animation can wrap its clock.
    const bands = profile.map(([lat, speed]) => {
      const angle = Math.atan(Math.tan(lat * tau / 360) * polar / equatorial)
      const circumference = tau * equatorial * 1000 * Math.cos(angle)
      return { v: 0.5 + angle / Math.PI, turns: Math.round(speed * 86400 * cycle / circumference) }
    })
    const rows = new Uint8Array(size * 4)
    let i = 0
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) / size
      while (v > bands[i + 1].v) i++
      const a = bands[i]
      const b = bands[i + 1]
      const t = (v - a.v) / (b.v - a.v)
      // Keep each jet in the same channel through its peak. The other
      // channel can then change speed while its opacity is zero.
      rows[y * 4 + (i % 2)] = a.turns + 64
      rows[y * 4 + (1 - i % 2)] = b.turns + 64
      const blend = Math.max(0, Math.min(1, (t - 0.12) / 0.76))
      const weight = i % 2 ? 1 - blend : blend
      rows[y * 4 + 2] = Math.round(255 * weight * weight * (3 - 2 * weight))
      rows[y * 4 + 3] = 255
    }
    return rows
  }

  function uniforms (data: BodyData) {
    const rows = windRows(data)
    const winds = new THREE.DataTexture(rows, rows.length / 4, 1, THREE.RGBAFormat)
    winds.minFilter = winds.magFilter = THREE.LinearFilter
    winds.needsUpdate = true
    return {
      jetProfile: { value: winds },
      stormMap: { value: null },
      hasStormMap: { value: false },
      windTime: { value: 0 },
      stormAngle: { value: 0 }
    }
  }

  let days = 0
  let speed = 1
  let paused = false
  function advance (uniforms: Uniforms, seconds: number) {
    if (paused) return
    days += Math.min(seconds, 0.25) * speed * hoursPerSecond / 24
    uniforms.windTime.value = (days % cycle) / cycle
    uniforms.stormAngle.value = tau * ((days / period) % 3)
  }

  function setup () {
    const pause = byId('pauseWeather')
    const slider = byId('weatherSpeed')
    const output = byId('weatherSpeedValue')
    function setPaused (value: boolean) {
      paused = value
      pause.textContent = paused ? '▶ Play' : 'Ⅱ Pause'
      pause.setAttribute('aria-label', paused ? 'Play Jupiter weather' : 'Pause Jupiter weather')
    }
    function setSpeed () {
      speed = 2 ** (slider.valueAsNumber - 2)
      output.textContent = speed + '×'
      slider.setAttribute('aria-valuetext', speed * hoursPerSecond + ' Earth hours per second')
    }
    setPaused(matchMedia('(prefers-reduced-motion: reduce)').matches)
    setSpeed()
    pause.addEventListener('click', () => setPaused(!paused))
    slider.addEventListener('input', setSpeed)
  }

  const shader = `
    uniform sampler2D jetProfile, stormMap;
    uniform bool hasStormMap;
    uniform float windTime, stormAngle;
    const vec2 stormCenter = vec2(${center});
    const vec2 stormRadii = vec2(${radii});

    vec3 cloudLayer(vec2 uv, float rate) {
      uv.x -= rate * windTime;
      // Remove the original oval in source space before moving the belts.
      // Fill its footprint using clouds from the same latitude elsewhere.
      vec2 delta = uv - stormCenter;
      delta.x = fract(delta.x + .5) - .5;
      float r = length(delta / stormRadii);
      vec3 cloud = texture2D(surface, uv).rgb;
      // Local luminance contrast brings out the wisps between bright belts.
      vec2 d = vec2(3. / 4096., 2. / 2048.);
      float nearby = texture2D(surface, uv + d).g + texture2D(surface, uv - d).g;
      cloud += .34 * (2. * cloud.g - nearby);
      if (r < 1.9) {
        vec3 fill = texture2D(surface, uv + vec2(.47, 0.)).rgb;
        cloud = mix(fill, cloud, smoothstep(1.18, 1.9, r));
      }
      return cloud;
    }

    vec2 backtrace(vec2 p, float angle) {
      // Inverse sampling moves visible features counterclockwise, north up.
      float s = sin(angle), c = cos(angle);
      return mat2(c, -s, s, c) * p;
    }

    float filament(vec2 p) {
      // NASA/JPL Galileo PIA00829, 756 nm. Use only the intensity structure,
      // compensating for the brightness gradient across the mosaic.
      vec2 st = (vec2(435., 700. - 324.) + vec2(223., 119.) * p) / vec2(1200.,700.);
      float brightness = texture2D(stormMap, st).r;
      vec2 d = vec2(2. / 1200., 2. / 700.);
      float nearby = texture2D(stormMap, st + d).r + texture2D(stormMap, st - d).r;
      return brightness - .69 - dot(p, vec2(.05,.13)) + .25 * (2. * brightness - nearby);
    }

    vec3 weather(vec2 uv) {
      vec2 p = (uv - stormCenter) / stormRadii;
      float r = length(p);
      // Bow both streams around the stationary oval. Mixing advected layers
      // preserves coherent cloud features even after many simulated months.
      vec2 sampleUV = uv;
      sampleUV.y -= .78 * stormRadii.y * p.y * exp(-dot(p*p,vec2(.6,.32)));
      vec3 bands = texture2D(jetProfile, vec2(sampleUV.y, .5)).rgb;
      vec2 rate = bands.rg * 255. - 64.;
      vec3 sky = mix(cloudLayer(sampleUV, rate.x), cloudLayer(sampleUV, rate.y), bands.b);
      if (r > 1.6) return sky;

      // Two independently advected regions avoid winding the texture into
      // ever finer spirals. The core rate is an illustrative fraction.
      float core = stormAngle / 3.;
      float twist = .23 * sin(core + r * 4.) + .46 * (1. - r*r);
      vec2 outer = backtrace(p, stormAngle + twist);
      vec2 inner = backtrace(p, core + .35 * twist);
      float collar = smoothstep(.31,.68,r);
      float detail;
      if (hasStormMap) {
        detail = mix(filament(inner), filament(outer), collar);
      } else {
        detail = mix(texture2D(surface, stormCenter + inner * stormRadii).g,
                     texture2D(surface, stormCenter + outer * stormRadii).g, collar) - .63;
      }
      vec3 rust = mix(vec3(.765,.395,.25), vec3(.85,.56,.39), smoothstep(.35,1.,r));
      vec3 white = vec3(.86,.81,.73);
      vec3 storm = mix(rust, white, smoothstep(.89,1.17,r));
      storm += vec3(.77,.91,1.) * detail;
      return mix(storm, sky, smoothstep(1.02,1.57,r));
    }
  `

  return { orientation, windRows, uniforms, advance, setup, shader, cycle, period, center, hoursPerSecond }
})()

export { JupiterWeather }
