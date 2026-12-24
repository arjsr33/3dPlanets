import type { AtlasNode, Atlas, View, SkyModel, Open, Mark, Pin, Project } from './atlas.ts'
import type { FlowData } from './datasets.ts'
import type { Routes } from './routes.ts'
import * as THREE from 'three'
import { Stellar } from './stellar.ts'

// Individual-galaxy reconstruction, Dupuy & Courtois (2023), Table A1.
// Name, color, published SG attractor, camera pivot in map coordinates,
// framing span (all lengths in h^-1 Mpc), camera azimuth and polar angle.
const CosmicWeb = (() => {
  const unit = 3261563.78 / .75
  const basins: [string, string, number[], number[], number, number, number][] = [
    ['Laniakea', '#ffc16d', [-62, -8, 39], [3, -11, -36], 162, -.82, 1.26],
    ['Apus', '#64edca', [-125, -23, -31], [19, -85, -47], 288, .98, .92],
    ['Hercules', '#a3a6ff', [-39, 70, 78], [-44, 66, -49], 202, -.44, 1.06],
    ['Lepus', '#f09bea', [-62, -39, -109], [78, -57, 47], 253, -.52, 1.34],
    ['Perseus–Pisces', '#5ed8ff', [47, -23, -31], [-28, -23, 43], 205, -.91, .87],
    ['Shapley', '#ff887e', [-141, 62, -16], [48, 53, -20], 258, .78, 1]
  ]
  const aliases: Record<string, string> = {
    100003: 'Abell 3526', 200002: 'Abell 3627', 100007: 'Abell 2151',
    200001: 'Abell 426', 100001: 'Abell 1656', 100005: 'Abell 1367', 100006: 'Abell 1060'
  }
  function attractor ([x, y, z]: number[], sky: SkyModel) {
    // Supergalactic to Galactic Cartesian, oriented like Stellar.position.
    return [(-.6772613 * x + .08099147 * y - .73127117 * z) * unit,
      (.99392259 * y + .11008126 * z) * unit,
      (.73574257 * x + .07455378 * y - .6731453 * z) * unit + sky.centerDistance]
  }
  function build (data: FlowData, sky: SkyModel, virgo: typeof import('./virgo.ts').Virgo, routes: Routes, open: Open) {
    const web = { web: true, name: 'Nearby superclusters', framing: [[32, 0, -20], 355, -.57, 1.14] } as AtlasNode
    web.route = routes.add(routes.root, web.name, { open, target: web })
    web.basins = basins.map(([short, color, anchor, ...framing], i) => {
      const name = short + ' Supercluster'
      const basin = { web: true, collection: true, name, short, color, anchor, framing, index: i + 1,
        position: attractor(anchor, sky), get count () { return data.nests[i].length } } as unknown as AtlasNode
      function expand () {
        if (basin.groups) return
        basin.groups = data.nests[i].map(([nest, title, l, b, dist, rows]) => {
          const name = title || virgo.displayName(rows[0][1], rows[0][0]) + ' Group'
          const distance = dist * unit
          const region = { collection: true, name, short: name.replace(/ Group$/, ''), distance, l, b, basin, nest, members: rows,
            position: sky.position(l, b, distance), count: rows.length, alias: aliases[nest],
            search: sky.searchKey(name + ' ' + (aliases[nest] || '') + ' Nest ' + nest) } as unknown as AtlasNode
          function load () {
            if (region.galaxies) return
            region.galaxies = rows.map(([pgc, raw, ra, dec, lon, lat, type, mag, photo]) => {
              const g = virgo.galaxy([pgc, raw, ra, dec, lon, lat, type, null, null, mag, photo], region, sky)
              g.route = routes.add(region.route, g.name, { open, target: g })
              return g
            })
            region.featured = region.galaxies.filter(g => g.featured)
            region.cover = region.featured[0] || region.galaxies[0]
          }
          region.route = routes.add(basin.route, name, { open, target: region, expand: load })
          if (rows.some(r => r[8])) load()
          return region
        })
      }
      basin.route = routes.add(web.route, name, { id: short, open, target: basin, expand })
      return basin
    })
    web.home = web.basins[0]
    return web
  }
  return { build, unit }
})()

// Share the atlas camera. Keep survey points and velocity lines in separate
// GPU buffers so switching off the reconstruction leaves the survey intact.
function createFlowMap (web: AtlasNode, data: FlowData, atlas: Atlas, cosmos: {overview:View}) {
  const unit = CosmicWeb.unit
  const point = ([x, y, z]: number[], scale = unit) =>
    new THREE.Vector3(x * scale, y * scale, z * scale + Stellar.centerDistance)
  const virgo = { collection: true, home: true, name: 'Virgo Supercluster', route: atlas.route,
    point: cosmos.overview.center, color: '#ffe3a8' } as unknown as AtlasNode
  for (const area of [web, ...web.basins]) {
    const [pivot, span, yaw, tilt] = area.framing
    area.view = { center: point(pivot), span: span * unit, yaw, tilt, fade: 1, outer: 1, web: 1, basin: area.index, emphasis: area.index ? 1 : 0 }
    if (area.position) area.point = new THREE.Vector3(...area.position)
  }
  const scene = new THREE.Scene()
  const uniforms = { alpha: { value: 1 }, focus: { value: 0 }, emphasis: { value: 0 }, ratio: { value: 1 } }
  let traces: THREE.Object3D
  function buffer (lines: boolean) {
    const vertices: number[] = [], colors: number[] = [], basins: number[] = [], power: number[] = []
    const colorsById = ['#95b6de', ...web.basins.map(b => b.color)].map(hex =>
      [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255))
    function add (p: number[], index: number, strength: number) {
      vertices.push(...p)
      colors.push(...colorsById[index])
      basins.push(index)
      power.push(strength)
    }
    function finish () {
      const geometry = new THREE.BufferGeometry()
      for (const [key, values, size] of [['position', vertices, 3], ['tint', colors, 3], ['basin', basins, 1], ['power', power, 1]] as const) {
        geometry.setAttribute(key, new THREE.Float32BufferAttribute(values, size))
      }
      const material = new THREE.ShaderMaterial({
        uniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec3 tint;
          attribute float basin, power;
          uniform float alpha, focus, emphasis, ratio;
          varying vec4 light;
          void main() {
            vec4 pos = modelViewMatrix * vec4(position, 1.);
            float selected = 1. - step(.5, abs(focus - basin));
            float weight = mix(1., mix(.10, 1.25, selected), emphasis);
            light = vec4(tint, power * weight * alpha);
            gl_Position = projectionMatrix * pos;
            gl_PointSize = ratio * (2.6 + power * 2.8 + selected * emphasis * .85);
          }`,
        fragmentShader: lines ? 'varying vec4 light; void main() { gl_FragColor = light; }' : `
          varying vec4 light;
          void main() {
            vec2 p = gl_PointCoord - .5;
            float r = dot(p,p);
            gl_FragColor = vec4(mix(light.rgb, vec3(1.), .45 * exp(-60. * r)),
              light.a * (.85 * exp(-42. * r) + .23 * exp(-12. * r)));
          }`
      })
      const mesh = lines ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material)
      scene.add(mesh)
      return mesh
    }
    return { add, finish }
  }
  function initialize () {
    const dots = buffer(false), paths = buffer(true)
    const { field } = data
    for (let n = 0; n < field.length; n += 3) {
      dots.add(point([field[n], field[n + 1], field[n + 2]], unit / 10).toArray(), 0, .37)
    }
    for (const basin of web.basins) {
      basin.route.expand?.()
      for (const g of basin.groups) {
        g.point = new THREE.Vector3(...g.position)
        for (const row of g.members) {
          dots.add(Stellar.position(row[4], row[5], g.distance), basin.index,
            THREE.MathUtils.clamp((14 - row[7]) / 5, .38, .94))
        }
      }
      for (const path of data.paths[basin.index - 1]) {
        let prev
        for (let n = 0; n < path.length; n += 3) {
          const next = point([path[n], path[n + 1], path[n + 2]], unit / 10).toArray()
          if (prev) {
            paths.add(prev, basin.index, .06 + .12 * (n - 3) / path.length)
            paths.add(next, basin.index, .06 + .12 * n / path.length)
          }
          prev = next
        }
      }
    }
    traces = paths.finish()
    dots.finish()
  }
  function draw (renderer: THREE.WebGLRenderer, lens: THREE.PerspectiveCamera, camera: View, flows: boolean) {
    if (!traces) initialize()
    traces.visible = flows
    uniforms.alpha.value = (camera.web ?? 0)
    uniforms.focus.value = camera.basin || 0
    uniforms.emphasis.value = camera.emphasis || 0
    const { clientWidth, clientHeight } = renderer.domElement
    const density = THREE.MathUtils.clamp(Math.min(clientWidth, clientHeight) / 740, .61, 1)
    uniforms.ratio.value = renderer.getPixelRatio() * density
    const clear = renderer.autoClear
    renderer.autoClear = false
    renderer.render(scene, lens)
    renderer.autoClear = clear
  }
  function pins (ctx: CanvasRenderingContext2D, camera: View, area: AtlasNode, hover: AtlasNode|null, xy: Project, mark: Mark, pin: Pin, active: boolean) {
    const whole = area === web
    const groups = whole ? web.basins : area.groups
    const priority = hover?.region || hover
    const scale = area.view.span / camera.span
    function ring (g: AtlasNode, major: boolean) {
      const at = xy(g)
      if (!at) return
      const color = g.color || g.basin.color
      const r = (whole ? 14 : major ? 10 : 6) + (priority === g ? 4 : 0)
      ctx.globalAlpha = (camera.web ?? 0)
      ctx.strokeStyle = ctx.shadowColor = color
      ctx.shadowBlur = major ? 12 : 5
      ctx.lineWidth = major ? 2 : 1.2
      ctx.beginPath()
      ctx.arc(at.x, at.y, r, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.shadowBlur = 0
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(at.x, at.y, major ? 3 : 1.8, 0, 2 * Math.PI)
      ctx.fill()
      if (active && (camera.web ?? 0) > .5) mark(g, at, r + 8, r + 5)
    }
    if (priority?.collection) ring(priority, true)
    if (area === web.home && priority !== virgo) ring(virgo, true)
    groups.forEach((g, i) => {
      if (priority === g) return
      if (whole || i < 10 * scale) ring(g, whole || i < 3)
      else if (active && (camera.web ?? 0) > .5) {
        const at = xy(g)
        if (at) pin(g, at, 5)
      }
    })
  }
  return { virgo, draw, pins }
}

export { CosmicWeb, createFlowMap }
