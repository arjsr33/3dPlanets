import type { Uniforms } from './bodies.ts'
import { byId } from './dom.ts'
import * as THREE from 'three'
import { SolarMotion } from './solar-motion.ts'

type Sun = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
interface SolarView {
  sun: Sun
  base: string
  geometry: THREE.SphereGeometry
  material: THREE.ShaderMaterial
  halo: Sun
  uniforms: Uniforms
  activity: ReturnType<typeof SolarMotion.create>
  overview: Pick<Sun, 'material' | 'geometry'>
  glow: THREE.Object3D
  request: number
  frame: number
  frozen?: boolean
  rate: number
  playing?: boolean
  paused?: boolean
  textures: THREE.Texture[]
  band: string
  source: string
  timer?: number
}

// The central disk in each band is one NASA/SDO exposure. Wrap the Sun
// with two other dates about a third of a synodic rotation on either side.
const Solar = (() => {
  const motion = SolarMotion
  const data = {
    name: 'Sun', type: 'Star', color: 0xffdb89, obliquity: 0,
    surface: 'SDO · 3 Oct 2024',
    info: {
      diameter: '≈ 1.4 million km',
      facts: 'Look for the dark sunspot group just below center. The magnetic field there powered an X9.0 flare on October 3, 2024.'
    }
  }
  const peak = 4
  const times = ['113806', '114830', '115906', '120818', '121842', '122906', '123854', '124818', '125906']
  const bands: Record<string, { label: string, main: string, source: string, sides: string[], explanation: string }> = {
    spots: {
      label: 'Photosphere', source: 'HMI continuum',
      main: '20241003_121500_4096_HMIIF',
      sides: ['20240924_121500_2048_HMIIF', '20241012_121500_2048_HMIIF'],
      explanation: 'Dark sunspots are cooler than the surrounding photosphere. Zoom in to see their dark centers, lighter penumbrae and the mottled pattern of convection. This visible-light map uses a warm display tint and simulated darkening toward the edge.'
    },
    corona: {
      label: '171 Å · false color', source: 'AIA 171 Å',
      main: '20241003_121746_4096_0171',
      sides: ['20240924_121610_2048_0171', '20241012_121746_2048_0171'],
      explanation: 'The gold arcs trace plasma along magnetic field lines in the solar corona. This extreme-ultraviolet wavelength shows gas near a million degrees. The streak through the flare is detector saturation.'
    },
    flare: {
      label: '304 Å · false color', source: 'AIA 304 Å',
      main: '20241003_121842_4096_0304',
      sides: ['20240924_121854_2048_0304', '20241012_121818_2048_0304'],
      explanation: 'Ionized helium glows at 304 Å in the lower solar atmosphere. Follow the flash in active region 3842. The X-ray peak was at 12:18 UTC. Replay steps through nine exposures about ten minutes apart, independently of the orbit clock.'
    }
  }
  function snapshot (band: string, frame = peak) {
    if (band !== 'flare' || frame === peak) return bands[band].main
    return '20241003_' + times[frame] + '_2048_0304'
  }
  function sourceURL (id: string) {
    return 'https://sdo.gsfc.nasa.gov/assets/img/browse/' + id.slice(0, 4) + '/' +
      id.slice(4, 6) + '/' + id.slice(6, 8) + '/' + id + '.jpg'
  }
  function utc (frame: number) {
    const time = times[frame]
    return time.slice(0, 2) + ':' + time.slice(2, 4) + ' UTC'
  }

  const vertexShader = `
    varying vec3 local, eye, cameraDir;
    void main() {
      local = position;
      vec4 vertex = modelViewMatrix * vec4(position, 1.);
      // Uniform scale. Express the viewing ray in the Sun's own frame.
      eye = -vertex.xyz * mat3(modelViewMatrix);
      cameraDir = normalize(-modelViewMatrix[3].xyz * mat3(modelViewMatrix));
      gl_Position = projectionMatrix * vertex;
    }
  `
  const fragmentShader = `
    varying vec3 local, eye, cameraDir;
    uniform sampler2D disk, east, west;
    uniform bool photosphere;
    uniform float radius;
    uniform bool simulation;
    ${motion.surface}
    void main() {
      vec3 p = normalize(local);
      vec3 ray = normalize(eye);
      float mu = clamp(dot(p, ray), 0., 1.);
      #ifdef HALO
        // Distance of this ray from disk center, in photospheric radii.
        vec3 tangent = 1.22 * (local - ray * dot(local, ray));
        float r = length(tangent);
        // Let the depth-tested disk mask the last few pixels. A hard
        // cutoff at radius 1 leaves gaps at partially covered MSAA samples.
        if (r < .98) discard;
        float fade = 1. - smoothstep(1.02, 1.20, r);
        if (simulation) {
          gl_FragColor = vec4(atmosphere(normalize(tangent), r), fade);
        } else if (photosphere) {
          gl_FragColor = vec4(1., .61, .26, .43 * exp(-29. * (r-1.)) * fade);
        } else {
          // The off-limb emission is only observed from the original line of sight.
          vec2 limb = normalize(tangent.xy + vec2(.00001));
          vec3 glow = texture2D(disk, .5 + limb * r * radius).rgb;
          float align = smoothstep(.83, .997, cameraDir.z);
          gl_FragColor = vec4(glow, fade * align);
        }
      #else
        // Each disk is an orthographic measurement, with a different plate
        // scale for HMI and AIA. Project using the local unit normal. The
        // neighboring epochs enter only near the edge of the central map.
        if (simulation) p = advect(p, shear * p.y * p.y);
        vec3 a = vec3(-.5*p.x - .8660254*p.z, p.y, .8660254*p.x - .5*p.z);
        vec3 b = vec3(-.5*p.x + .8660254*p.z, p.y, -.8660254*p.x - .5*p.z);
        vec3 w = smoothstep(vec3(.04), vec3(.68), vec3(p.z, a.z, b.z) / max(length(p.xz), .00001));
        w /= max(dot(w, vec3(1.)), .00001);
        vec3 value = texture2D(disk, .5 + p.xy * radius).rgb * w.x
                   + texture2D(east, .5 + a.xy * radius).rgb * w.y
                   + texture2D(west, .5 + b.xy * radius).rgb * w.z;
        if (simulation) {
          value = plasma(p, value, mu);
        } else if (photosphere) {
          float brightness = clamp(.875 + (value.g - .77) * 1.55, .065, 1.);
          vec3 tint = vec3(1.145, 1.10, 1.02) * brightness;
          value = tint * (.4 + .6 * mu) * mix(vec3(1.,.76,.52), vec3(1.), sqrt(mu));
        }
        gl_FragColor = vec4(value, 1.);
      #endif
    }
  `

  let current: SolarView | null = null

  function enter (sun: Sun, base: string) {
    const uniforms: Uniforms = {
      disk: { value: null }, east: { value: null }, west: { value: null },
      radius: { value: 0 }, photosphere: { value: true }
    }
    const activity = motion.create(uniforms)
    const geometry = new THREE.SphereGeometry(1, 192, 128)
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader })
    const halo = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader, defines: { HALO: 1 },
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }))
    halo.scale.setScalar(1.22)
    current = {
      sun, base, geometry, material, halo, uniforms, activity,
      overview: { material: sun.material, geometry: sun.geometry },
      glow: sun.children[0], request: 0, frame: peak, rate: 1, textures: [], band: 'activity', source: ''
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-solar]')) button.setAttribute('aria-pressed', 'false')
    byId('solarTools').hidden = false
    byId('solarFrame').max = String(times.length - 1)
    byId('solarReplay').hidden = true
    byId('solarMotion').hidden = false
    setPaused(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    setSpeed()
    select('activity')
  }

  function setPaused (paused: boolean) {
    current!.frozen = paused
    byId('pauseSolar').textContent = paused ? '▶ Play' : 'Ⅱ Pause'
    byId('pauseSolar').setAttribute('aria-label', paused ? 'Play solar activity' : 'Pause solar activity')
  }

  function setSpeed () {
    const slider = byId('solarSpeed')
    const rate = motion.rates[slider.valueAsNumber]
    current!.rate = rate
    byId('solarSpeedValue').textContent = rate + '×'
    slider.setAttribute('aria-valuetext', rate + '×')
  }

  function trigger () {
    setPaused(false)
    current!.activity.trigger()
  }

  function advance (seconds: number, rotation: number) {
    if (!current || document.hidden) return
    const delta = current!.frozen ? 0 : Math.min(seconds, .1) * current!.rate
    current!.activity.step(delta, rotation)
  }

  function spotDirection () {
    const center = new THREE.Vector3(...motion.region).normalize()
    if (current?.band === 'activity') {
      center.applyAxisAngle(new THREE.Vector3(0, 1, 0), -motion.lag(current!.activity.rotation, center.y))
    }
    return center
  }

  function stop (paused = false) {
    clearTimeout(current!.timer)
    current!.playing = false
    current!.paused = paused
    byId('playFlare').textContent = paused ? '▶ Resume' : '▶ Replay'
  }

  function leave () {
    const view = current!
    stop()
    current = null
    byId('solarTools').hidden = true
    Object.assign(view.sun, view.overview)
    view.sun.remove(view.halo, view.activity.arcs)
    view.activity.dispose()
    view.glow.visible = true
    view.geometry.dispose()
    view.material.dispose()
    view.halo.material.dispose()
    for (const texture of view.textures || []) texture.dispose()
  }

  async function display (band: string, frame: number) {
    const view = current!
    const id = ++view.request
    const animated = band === 'activity'
    const source = animated ? 'spots' : band
    const config = bands[source]
    const sameBand = view.source === source
    const files = [snapshot(source, frame)]
    if (!sameBand) files.push(...config.sides)
    const status = byId('textureStatus')
    const loader = new THREE.TextureLoader()
    if (!sameBand) status.textContent = 'Loading SDO…'
    // Keep the previous observation until every new texture is available.
    const result = await Promise.all(files.map(file =>
      loader.loadAsync(view.base + 'solar/' + file + '.webp').catch(() => null)
    ))
    const stale = view !== current || id !== view.request
    if (stale || result.includes(null)) {
      result.forEach(t => t?.dispose())
      if (!stale) {
        stop()
        status.textContent = 'Image unavailable · reselect view to retry'
        byId('solarFrame').value = String(view.frame)
      }
      return
    }
    const images = result as THREE.Texture[]
    if (sameBand) {
      view.textures[0].dispose()
      images.push(...view.textures.slice(1))
    } else {
      view.textures?.forEach(t => t.dispose())
    }
    view.textures = images
    view.frame = frame
    view.band = band
    view.source = source
    const { sun, uniforms, activity } = view
    uniforms.simulation.value = animated
    activity.arcs.visible = animated
    if (!activity.arcs.parent) sun.add(activity.arcs)
    uniforms.disk.value = images[0]
    uniforms.east.value = images[1]
    uniforms.west.value = images[2]
    uniforms.photosphere.value = source === 'spots'
    uniforms.radius.value = source === 'spots' ? .46 : .389
    sun.geometry = view.geometry
    sun.material = view.material
    if (!view.halo.parent) sun.add(view.halo)
    view.glow.visible = false
    status.textContent = ''
    byId('surfaceType').textContent = animated ? 'Simulated solar activity' : data.surface + ' · ' + config.label
    byId('solarMotion').hidden = !animated
    byId('solarReplay').hidden = band !== 'flare'
    byId('solarFrame').value = String(frame)
    byId('solarFrame').setAttribute('aria-valuetext', utc(frame))
    byId('solarUTC').textContent = utc(frame)
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-solar]')) {
      button.setAttribute('aria-pressed', String(button.dataset.solar === band))
    }
    if (view.playing) {
      if (frame === times.length - 1) stop()
      else view.timer = window.setTimeout(() => display('flare', frame + 1), frame === peak ? 1600 : 680)
    }
  }

  function select (band: string, frame = peak) {
    stop()
    display(band, frame)
  }

  function play () {
    const view = current!
    if (view.playing) {
      stop(true)
      view.request++
      return
    }
    view.playing = true
    byId('playFlare').textContent = 'Ⅱ Pause'
    display('flare', view.paused ? (view.frame + 1) % times.length : 0)
  }

  function details () {
    const { band, frame, source } = current!
    const config = bands[source]
    const sources = [
      ['NASA · The Sun', 'https://science.nasa.gov/sun/facts/'],
      ['NOAA · Region 3842', 'https://www.spaceweather.gov/news/another-r3-strong-flare-erupts-region-3842-03-october-2024'],
      ['NASA · Flare footage', 'https://science.nasa.gov/svs/sun-emits-x90-flare-on-october-3-2024/']
    ]
    if (config) {
      sources.unshift([config.source + ' · 3 Oct', sourceURL(snapshot(source, frame))],
        ['24 Sep', sourceURL(config.sides[0])], ['12 Oct', sourceURL(config.sides[1])])
    }
    if (band === 'activity') {
      sources.push(['Inouye · Granulation', 'https://nso.edu/telescopes/dkist/first-light-full-field-movie/'],
        ['NASA · Coronal rain', 'https://science.nasa.gov/svs/sdo-sees-fiery-looping-rain-on-the-sun/'])
      return {
        sources,
        explanation: 'Hot plasma rises through bright cells and cools in darker lanes. Streams follow magnetic loops back to the Sun. The model combines these layers in false color over an HMI sunspot map. Motion, loop heights, cell sizes and flare timing are illustrative. Speed controls the animation independently of orbital time. Auto spin shows the slower rotation toward the poles.'
      }
    }
    return { sources, explanation: config?.explanation || data.info.facts }
  }
  return {
    data, enter, leave, play, select, details, times, peak, bands, snapshot, sourceURL,
    advance, setSpeed, trigger, spotDirection, toggleMotion: () => setPaused(!current!.frozen)
  }
})()

export { Solar }
