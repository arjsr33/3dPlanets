import { decodeBase, opening, tileQueue, tileReader, type Tile, type BaseRequest } from './survey-tiles.ts'
import type { SurveyData, Slice } from './spatial.ts'
import { skyStatus } from './view.ts'
import { surveyDetail } from './survey-detail.ts'
import type { AtlasNode, View, SkyModel, Open, Mark, Pin, Project } from './atlas.ts'
import type { SloanData, SloanGalaxy, SloanGroup } from './datasets.ts'
import type { Route, Routes } from './routes.ts'
import * as THREE from 'three'
import { CosmicWeb } from './cosmic.ts'
import { Stellar } from './stellar.ts'

type Kind = 'void' | 'filament' | 'scl'

// The Sloan footprint is a cone in our existing Galactic frame. Use the same
// h as the 2MASS atlas. The published catalogues use slightly different
// background cosmologies, so distances and proximity matches are approximate.
const Sloan = (() => {
  const labels: Record<string, string> = {
    61: 'Sloan Great Wall', 94: 'Corona Borealis', 336: 'Ursa Major', 1: 'A2142',
    24: 'Sloan Great Wall · SCl 24', 56: 'Coma'
  }
  const colors = { scl: '#ffc878', filament: '#74e8ff', void: '#c8a3ff' }
  function build (data: SloanData, sky: SkyModel, routes: Routes, open: Open, unit: number) {
    const point = (x: number, y: number, z: number) => [x * unit / 100, y * unit / 100, z * unit / 100 + sky.centerDistance]
    const world = { name: 'Cosmic web', web: true, survey: true } as AtlasNode
    const entries = new Map<string, AtlasNode>()
    let previews: Set<number>
    function galaxy (group: AtlasNode, [number, ra, dec, mag]: SloanGalaxy) {
      // ICRS unit direction projected onto the Galactic axes.
      const a = ra * Math.PI / 180, b = dec * Math.PI / 180
      const x = Math.cos(a) * Math.cos(b), y = Math.sin(a) * Math.cos(b), z = Math.sin(b)
      const lon = (360 + Math.atan2(.494109428 * x - .44482963 * y + .746982245 * z,
        -.05487556 * x - .87343709 * y - .483835016 * z) * 180 / Math.PI) % 360
      const lat = Math.asin(-.867666149 * x - .198076373 * y + .455983776 * z) * 180 / Math.PI
      const name = 'Galaxy ' + number
      const id = 's' + number
      const featured = previews.has(number)
      const url = 'https://skyserver.sdss.org/dr18/SkyServerWS/ImgCutout/getjpeg?ra=' + ra + '&dec=' + dec +
        '&scale=0.18&width=1000&height=1000'
      const photos = [['SDSS · Optical', featured ? id : url, 1, 1.16, 'Sloan Digital Sky Survey', url,
        'A three-arcminute optical field centered on the DR8 galaxy coordinates. Other objects in the image can lie at different distances.']]
      const item = { member: true, region: group, number, id, name, type: 'Galaxy', alias: 'SDSS DR8 · ' + group.name,
        ra, dec, l: lon, b: lat, mag, distance: group.distance, position: sky.position(lon, lat, group.distance),
        photos, arcmin: 3, featured, size: featured ? 98 : 0, search: sky.searchKey(name + ' DR8 ' + number) } as unknown as AtlasNode
      item.route = routes.add(group.route, name, { target: item, open })
      return item
    }
    function group (basin: AtlasNode, [id, l, b, dist, rows]: SloanGroup) {
      const distance = dist * unit
      const name = 'DR8 Group ' + id
      const item = { name, short: 'Group ' + id, collection: true, basin, l, b, sloan: true, count: rows.length,
        distance, position: sky.position(l, b, distance) } as AtlasNode
      function expand () {
        if (item.galaxies) return
        item.galaxies = rows.map(row => galaxy(item, row))
        item.featured = item.galaxies.filter(g => g.featured)
        item.cover = item.featured[0] || item.galaxies[0]
      }
      item.route = routes.add(basin.route, name, { id: 'group-' + id, target: item, open, expand })
      if (rows.some(row => previews.has(row[0]))) expand()
      return item
    }
    function feature (kind: Kind, id: number, x: number, y: number, z: number, properties: Partial<AtlasNode>) {
      const key = kind + '-' + id
      const label = { scl: 'SCl ', void: 'Void ', filament: 'Filament ' }[kind] + id
      const name = kind === 'scl' && labels[id] ? labels[id] : label
      let route: Route
      const target = { name, number: id, label, kind, xyz: [x, y, z], survey: true, collection: true, web: true, ...properties,
        distance: Math.hypot(x, y, z) * unit / 100, position: point(x, y, z), color: colors[kind],
        search: sky.searchKey(name + ' ' + label),
        get route () {
          if (!route) route = routes.add(world.route, name, { id: key, target, open, expand () {
            if (target.rows && !target.groups) target.groups = target.rows.map(row => group(target, row))
          } })
          return route
        }
      } as AtlasNode
      entries.set(key, target)
      return target
    }
    function expand (id?: string) {
      if (!world.clusters) {
        previews = new Set(data.previews)
        world.galaxyCount = data.galaxies
        world.clusters = data.clusters.map(([n, x, y, z, count, diameter, edge, rows]) =>
          feature('scl', n, x, y, z, { count, diameter, edge, rows }))
        world.voids = data.voids.map(([n, x, y, z, radius, edge, effective]) =>
          feature('void', n, x, y, z, { radius, edge, effective }))
        let offset = 0
        world.filaments = data.filaments.map(([x, y, z, points, length, count], i) => {
          const item = feature('filament', i + 1, x, y, z, { offset, points, length, count })
          offset += points
          return item
        })
        world.pointCount = offset
      }
      // Materialize only the routes visited, including direct URL loads.
      if (id) return entries.get(id)?.route
    }
    world.route = routes.add(routes.root, world.name, { open, target: world, expand })
    return world
  }
  return { build, colors }
})()

async function unpackBase (input: BaseRequest) {
  let worker: Worker | undefined
  try {
    worker = new Worker(new URL('./survey-base.worker.ts', import.meta.url), { type: 'module' })
    const active = worker
    return await new Promise<SurveyData>((resolve, reject) => {
      active.onmessage = e => resolve(e.data)
      active.onerror = e => { e.preventDefault(); reject() }
      active.onmessageerror = () => reject()
      // Retain the packed copy until decoding succeeds for browsers
      // that disable workers or fail to fetch a worker module.
      active.postMessage(input)
    })
  } catch {
    return decodeBase(input)
  } finally {
    worker?.terminate()
  }
}

// Positions are quantized once for transport. Both render passes share the
// same camera and scale. Lines only join consecutive points on one spine.
function createSurveyMap (world: AtlasNode, nearby: AtlasNode, invalidate: ()=>void) {
  const unit = CosmicWeb.unit
  const scene = new THREE.Scene()
  const layers = { galaxies: true, filaments: true, voids: true }
  const uniforms = {
    section: { value: .1 }, sampleWeight: { value: 1 },
    opacity: { value: 1 }, pivot: { value: new THREE.Vector3() },
    span: { value: 1 }, pixels: { value: 1 }
  }
  const center = new THREE.Vector3(0, opening.y * unit, opening.z * unit)
  const view = { center, span: opening.span * unit, yaw: opening.yaw, tilt: opening.tilt, fade: 1, outer: 1, survey: 1 }
  Object.assign(world, { view, last: nearby })
  Object.assign(nearby, { point: nearby.view.center, collection: true, color: '#ffe5ab' })
  let refine: ReturnType<typeof surveyDetail>
  let raw: Int16Array, galaxies: ReturnType<typeof mesh>, filaments: ReturnType<typeof mesh>
  let tiles: ReturnType<typeof tileQueue> | undefined
  let active: Slice | undefined, waiting: Slice | undefined
  let settle: ReturnType<typeof setTimeout> | undefined
  let enabled = false
  let loading = false, failure = false, filter: Kind = 'scl'
  function init () {
    world.route.expand?.()
    if (world.clusters[0].point) return
    for (const set of [world.clusters, world.voids, world.filaments]) {
      for (const item of set) item.point = new THREE.Vector3(...item.position)
    }
    world.byLength = [...world.filaments].sort((a, b) => b.length - a.length)
    world.byRadius = [...world.voids].sort((a, b) => Number(a.edge > 0) - Number(b.edge > 0) || b.radius - a.radius)
  }
  function prepare (area: AtlasNode) {
    init()
    if (area === world) return
    area.route.expand?.()
    if (!area.view) {
      let span = area.kind === 'void' ? area.radius * 4.5 : area.kind === 'filament' ? area.length * 1.55 : area.diameter * 1.65
      if (area.groups) {
        for (const group of area.groups) {
          group.point = new THREE.Vector3(...group.position)
          span = Math.max(span, 2.85 * group.point.distanceTo(area.point) / unit)
        }
      }
      const eye = area.point.clone().negate().normalize()
      area.view = { ...view, center: area.point, span: Math.max(25, span) * unit,
        yaw: Math.atan2(eye.x, eye.z), tilt: Math.acos(eye.y) }
      area.nearbyClusters = [...world.clusters].filter(g => g !== area).sort((a, b) =>
        a.point.distanceToSquared(area.point) - b.point.distanceToSquared(area.point)).slice(0, 5)
    }
  }
  function mesh (positions: Int16Array, indices?: Uint32Array, previewCount = 0) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const count = indices ? indices.length : positions.length / 3
    const buffer = new Uint32Array(count)
    const index = new THREE.BufferAttribute(buffer, 1).setUsage(THREE.DynamicDrawUsage)
    // Sample by original row, never by projected position. Changing the
    // camera cannot reshuffle the pattern. Preserve whole line segments.
    const stride = indices ? 2 : 1
    const sample = new Uint32Array(indices ? Math.ceil(count / 6) * 2 : previewCount)
    for (let i = 0; i < sample.length; i += stride) {
      sample[i] = indices ? indices[3 * i] : i
      if (indices) sample[i + 1] = indices[3 * i + 1]
    }
    const preview = new THREE.BufferAttribute(sample, 1)
    geometry.setIndex(preview)
    // Later tiles fill currently unused rows. Never cull against a
    // bounding sphere computed from the first batch alone.
    const material = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      defines: indices ? { SPINE: 1 } : {},
      vertexShader: `
        uniform vec3 pivot;
        uniform float span, pixels, opacity, section, sampleWeight;
        varying vec4 light;
        void main() {
          vec3 p = (modelMatrix * vec4(position,1.)).xyz;
          vec4 eye = viewMatrix * vec4(p,1.);
          gl_Position = projectionMatrix * eye;
          float r = length(p - pivot) / span;
          float focus = 1. - smoothstep(.49, .85, r);
          float zoom = 1. - smoothstep(.08, .83, span / 3.7e9);
          float depth = clamp(1.28 - (-eye.z / span - 1.) * .82, .5, 1.4);
          float along = abs((viewMatrix * vec4(p - pivot, 0.)).z) / span;
          float cut = section >= 1. ? 1. : 1. - smoothstep(.35 * section, .68 * section, along);
          float weight = sampleWeight * opacity * focus * depth * cut;
          float exposure = mix(1., .29, smoothstep(.09, 1., section));
          #ifdef SPINE
            light = vec4(mix(vec3(.49,.44,1.), vec3(.24,.91,1.), smoothstep(.85,1.46,depth)),
                         weight * (.57 + zoom * .18) * exposure);
          #else
            gl_PointSize = pixels * (1.7 + zoom * 2.25) * clamp(depth,.8,1.2);
            light = vec4(.64,.74,1., weight * (.135 + .32 * zoom) * exposure);
          #endif
        }`,
      fragmentShader: indices ? 'varying vec4 light; void main() { gl_FragColor = light; }' : `
        varying vec4 light;
        void main() {
          vec2 p = gl_PointCoord - .5;
          gl_FragColor = vec4(light.rgb, light.a * exp(-17. * dot(p,p)));
        }`
    })
    const graphic = indices ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material)
    graphic.frustumCulled = false
    graphic.scale.setScalar(unit / 50)
    graphic.position.z = Stellar.centerDistance
    scene.add(graphic)
    return {
      graphic,
      preview () {
        geometry.setIndex(preview)
        geometry.setDrawRange(0, sample.length)
      },
      resolve (rows: Uint32Array) {
        buffer.set(rows)
        geometry.setIndex(index)
        geometry.setDrawRange(0, rows.length)
        index.updateRange.count = rows.length
        index.needsUpdate = rows.length > 0
      }
    }
  }
  function suspend () {
    enabled = false
    active = waiting = previous = undefined
    clearTimeout(settle)
    tiles?.select()
  }

  function refineVisible () {
    if (!waiting || !tiles?.complete) return
    refine(waiting)
    waiting = undefined
  }

  function load () {
    enabled = true
    if (loading) return
    if (tiles) {
      tiles.retry()
      invalidate()
      return
    }
    loading = true
    failure = false
    init()
    const files = import.meta.glob<string>('/.generated/sloan/*', { eager: true, query: '?url', import: 'default' })
    async function read (name: string) {
      const response = await fetch(files['/.generated/sloan/' + name])
      if (!response.ok) throw Error('Survey HTTP ' + response.status)
      return response
    }
    const base = read('base.bin').then(r => r.arrayBuffer()).then(buffer => unpackBase({
      buffer, galaxies: world.galaxyCount, lengths: Uint32Array.from(world.filaments, f => f.points)
    }))
    const directory: Promise<Tile[]> = read('index.json').then(r => r.json())
    Promise.all([base, directory]).then(([data, manifest]) => {
      const n = data.spinePoints * 3
      const points = new Int16Array(world.galaxyCount * 3)
      points.set(data.positions.subarray(n))
      filaments = mesh(data.positions.subarray(0, n), data.edges)
      galaxies = mesh(points, undefined, Math.ceil(world.galaxyCount / 3))
      let first = points.length, last = 0
      refine = surveyDetail(data, (result, slice) => {
        if (active !== slice) return
        if (first < last) {
          const attr = galaxies.graphic.geometry.getAttribute('position') as THREE.BufferAttribute
          attr.updateRange.offset = first
          attr.updateRange.count = last - first
          attr.needsUpdate = true
          first = points.length
          last = 0
        }
        galaxies.resolve(result.galaxies)
        filaments.resolve(result.filaments)
        uniforms.sampleWeight.value = 1
        invalidate()
      })
      const endpoint = document.querySelector<HTMLMetaElement>('meta[name="space-entry"]')?.content
      const reader = tileReader(manifest, i => read('tile-' + i + '.bin').then(r => r.arrayBuffer()), endpoint)
      tiles = tileQueue(manifest, reader, block => {
        const at = block.tile.offset * 3
        points.set(block.points, at)
        first = Math.min(first, at)
        last = Math.max(last, at + block.points.length)
        refine.append(block)
      }, () => { refineVisible(); invalidate() })
      raw = data.positions
    }).catch(() => { failure = true }).finally(() => {
      loading = false
      invalidate()
    })
  }
  let thickness = opening.thickness, previous: number[] | undefined
  const normal = new THREE.Vector3()
  function draw (renderer: THREE.WebGLRenderer, lens: THREE.PerspectiveCamera, camera: View) {
    skyStatus.update({ survey: failure || tiles?.error ? 'Survey unavailable · Retry' :
      !raw ? 'Loading Sloan survey…' : waiting || active && uniforms.sampleWeight.value !== 1 ? 'Loading survey detail…' : '' })
    if (!raw) return
    galaxies.graphic.visible = layers.galaxies
    filaments.graphic.visible = layers.filaments
    const size = camera.span / unit
    const section = Math.min(1, thickness * (1 + 2 * (1 - THREE.MathUtils.smoothstep(size, 90, 550))))
    uniforms.section.value = section
    lens.getWorldDirection(normal)
    const center = camera.center
    const key = [center.x, center.y, center.z, size, normal.x, normal.y, normal.z, section, Number(layers.galaxies)]
    if (enabled && (!previous || key.some((value, i) => previous![i] !== value))) {
      const k = 50 / unit
      galaxies.preview()
      filaments.preview()
      uniforms.sampleWeight.value = 2.4
      active = {
        x: center.x * k, y: center.y * k, z: (center.z - Stellar.centerDistance) * k,
        nx: normal.x, ny: normal.y, nz: normal.z, radius: size * 43 + 50,
        halfDepth: section === 1 ? Infinity : size * 34 * section + 50
      }
      waiting = undefined
      clearTimeout(settle)
      tiles!.select()
      settle = setTimeout(() => {
        if (!active) return
        waiting = active
        tiles!.select(layers.galaxies ? active : undefined)
        refineVisible()
        invalidate()
      }, 60)
      previous = key
    }
    uniforms.opacity.value = (camera.survey ?? 0) * (1 - THREE.MathUtils.smoothstep(camera.span, 4e9, 19e9))
    uniforms.pivot.value.copy(camera.center)
    uniforms.span.value = camera.span
    const { clientWidth, clientHeight } = renderer.domElement
    uniforms.pixels.value = renderer.getPixelRatio() * THREE.MathUtils.clamp(Math.min(clientWidth, clientHeight) / 720, .58, 1.25)
    const clear = renderer.autoClear
    renderer.autoClear = false
    renderer.render(scene, lens)
    renderer.autoClear = clear
  }
  const v = new THREE.Vector3()
  function pins (ctx: CanvasRenderingContext2D, camera: View, lens: THREE.PerspectiveCamera, depth: number, short: number, area: AtlasNode, hover: AtlasNode|null, xy: Project, mark: Mark, pin: Pin, active: boolean) {
    const whole = area === world
    const priority = whole ? hover : area
    const close = (item: AtlasNode) => item.point.distanceTo(camera.center) < camera.span * .72
    const inSection = (item: AtlasNode) => Math.abs(v.copy(item.point).sub(camera.center).dot(normal)) <
      camera.span * uniforms.section.value * .55
    const opacity = (camera.survey ?? 0)
    const interactive = active && opacity > .55
    function sphere (item: AtlasNode, selected: boolean) {
      const at = xy(item)
      if (!at) return
      const z = -v.copy(item.point).applyMatrix4(lens.matrixWorldInverse).z
      const r = short * item.radius * unit * depth / (camera.span * z)
      if (r < 3 || r > short * 2) return
      const gradient = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, r)
      gradient.addColorStop(0, '#39225d09')
      gradient.addColorStop(.74, '#8252d31a')
      gradient.addColorStop(1, '#c388ff80')
      ctx.globalAlpha = opacity * (selected ? .94 : .6)
      ctx.fillStyle = gradient
      ctx.strokeStyle = item.color
      ctx.lineWidth = selected ? 1.7 : .7
      ctx.beginPath()
      ctx.arc(at.x, at.y, r, 0, 2 * Math.PI)
      ctx.fill()
      ctx.stroke()
      if (interactive && whole && filter === 'void') pin(item, at, Math.min(25, r))
    }
    function trace (item: AtlasNode) {
      if (!raw) return
      ctx.beginPath()
      for (let i = 3 * item.offset; i < 3 * (item.offset + item.points); i += 3) {
        v.fromArray(raw, i).multiplyScalar(unit / 50)
        v.z += Stellar.centerDistance
        const at = xy({ point: v })
        if (at) ctx.lineTo(at.x, at.y)
      }
      ctx.globalAlpha = opacity
      ctx.shadowBlur = 11
      ctx.lineWidth = 2.6
      ctx.strokeStyle = ctx.shadowColor = item.color
      ctx.stroke()
      ctx.shadowBlur = 0
    }
    function ring (item: AtlasNode, major: boolean) {
      const at = xy(item)
      if (!at) return
      const color = item.color || item.basin.color
      const r = item === priority || item === nearby ? 12 : major ? 8 : 4
      ctx.globalAlpha = opacity
      ctx.strokeStyle = ctx.shadowColor = ctx.fillStyle = color
      ctx.lineWidth = major ? 1.7 : 1
      ctx.shadowBlur = 8
      ctx.beginPath()
      ctx.arc(at.x, at.y, r, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(at.x, at.y, major ? 2.4 : 1.5, 0, 2 * Math.PI)
      ctx.fill()
      ctx.shadowBlur = 0
      if (interactive && item !== area) mark(item, at, r + 9, r + 6)
    }
    if (layers.voids) {
      let left = whole && filter === 'void' ? 65 : whole ? 16 : area.kind === 'void' ? 0 : 4
      for (const item of world.byRadius) {
        if (!left) break
        if (item === priority || !close(item) || !inSection(item)) continue
        sphere(item, false)
        if (--left <= 0) break
      }
      if (priority?.kind === 'void') sphere(priority, true)
    }
    if (layers.filaments && priority?.kind === 'filament') trace(priority)
    if (!active) return
    if (hover) ring(hover, true)
    if (!whole) {
      for (const item of area.groups || area.nearbyClusters) {
        if (item !== hover && (area.groups || (close(item) && inSection(item)))) ring(item, true)
      }
      return
    }
    if (priority !== nearby) ring(nearby, true)
    const features = filter === 'void' ? world.byRadius : filter === 'filament' ? world.byLength : world.clusters
    const cap = Math.ceil(8 * view.span / camera.span)
    let shown = 0
    for (const item of features) {
      if (item === priority || !close(item)) continue
      if (shown++ < cap) ring(item, shown <= 4)
      else if (interactive && filter === 'scl') {
        const at = xy(item)
        if (at) pin(item, at, 4)
      } else break
    }
  }
  return { prepare, load, suspend, draw, pins, layers,
    get thickness () { return thickness },
    set thickness (value) { thickness = value },
    get filter () { return filter },
    set filter (value) { filter = value }
  }
}

export { Sloan, createSurveyMap }
