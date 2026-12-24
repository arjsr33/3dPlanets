import { starIndex } from './star-index.ts'
import { dustPositions } from './galactic-dust.ts'
import { fillDust } from './fill-dust.ts'
import type { AtlasNode, PlacedLabel, View, Sky } from './atlas.ts'
import * as THREE from 'three'
import { Stellar } from './stellar.ts'
import { Surfaces } from './surfaces.ts'

type Overlay = View & {
  project: (lens: THREE.PerspectiveCamera, w: number, h: number, depth: number) => void
}

// A face-on map plus a volume of stars colored by the underlying spiral arms.
function createGalacticMap (home: AtlasNode, hosts: AtlasNode[], sky: Sky, pixelRatio: number, core: AtlasNode) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(48, 1, .01, 500000)
  const center = new THREE.Vector3()
  const eye = new THREE.Vector3()
  const projected = new THREE.Vector3()
  const field = sky.clone()
  field.material = sky.material.clone()
  scene.add(field)

  // In the annotated SSC2008-10b1, the Sun is 19.2% of the image width
  // below the center. PIA10748 is the same view without labels.
  const width = Stellar.centerDistance / .192
  const map = new THREE.TextureLoader().load(Surfaces.base + 'milky-way.webp')
  const extent = { value: 1 }
  const image = { value: map }
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(width, width), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { image, extent },
    vertexShader: `
      varying vec2 st;
      void main() {
        st = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform sampler2D image;
      uniform float extent;
      void main() {
        vec3 light = texture2D(image, st).rgb;
        vec2 edge = smoothstep(vec2(0.), vec2(.055), min(st, 1.-st));
        float alpha = smoothstep(.02,.36,light.b + light.r);
        gl_FragColor = vec4(pow(light, vec3(1.24,1.16,1.08)), extent * edge.x * edge.y * alpha);
      }`
  }))
  disc.rotation.x = -Math.PI / 2
  disc.renderOrder = 1
  scene.add(disc)

  const volume = new THREE.BufferGeometry()
  const previewCount = 12000
  const total = 80000
  const points = new Float32Array(total * 3)
  points.set(dustPositions(width, 0, previewCount))
  const positions3D = new THREE.BufferAttribute(points, 3)
  volume.setAttribute('position', positions3D)
  volume.setDrawRange(0, previewCount)
  volume.boundingSphere = new THREE.Sphere(new THREE.Vector3(), width)
  fillDust({ width, start: previewCount, count: total - previewCount }, extra => {
    points.set(extra, previewCount * 3)
    positions3D.updateRange.offset = previewCount * 3
    positions3D.updateRange.count = extra.length
    positions3D.needsUpdate = true
    volume.setDrawRange(0, total)
    invalidate()
  })
  const dust = new THREE.Points(volume, new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    uniforms: { image, extent, size: { value: pixelRatio }, width: { value: width } },
    vertexShader: `
      uniform sampler2D image;
      uniform float width, size;
      varying vec3 light;
      void main() {
        vec2 uvMap = position.xz / width * vec2(1.,-1.) + .5;
        vec3 arm = texture2D(image, uvMap).rgb;
        float seed = fract(position.y * .056);
        light = arm * arm * (.06 + .61 * seed);
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * (.7 + seed * seed * 1.6) * clamp(150000./-mv.z, 1., 3.);
      }`,
    fragmentShader: `
      uniform float extent;
      varying vec3 light;
      void main() {
        float alpha = extent * min(1., 6.*length(light));
        gl_FragColor = vec4(light, alpha * (1. - smoothstep(.05,.5,length(gl_PointCoord-.5))));
      }`
  }))
  dust.renderOrder = 2
  scene.add(dust)

  const stars = [home, ...hosts]
  const geometry = new THREE.BufferGeometry()
  const positions = [], colors = []
  const featured = ['Proxima Cen', 'TRAPPIST-1', "Barnard's star", 'TOI-700', 'K2-18', '55 Cnc',
    'eps Eri', 'Kepler-186', 'KOI-351', 'Kepler-917', 'Gaia23braL', 'CoRoT-31', 'OGLE-2008-BLG-092L']
  for (const star of stars) {
    positions.push(...star.position)
    colors.push(...new THREE.Color(star.color).toArray())
    star.point = new THREE.Vector3(...star.position)
    star.favorite = featured.includes(star.id)
  }
  const projectVisible = starIndex(stars)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const brightness = { value: 1 }
  const pins = new THREE.Points(geometry, new THREE.ShaderMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { brightness, size: { value: pixelRatio } },
    vertexShader: `
      varying vec3 tint;
      uniform float brightness, size;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        tint = color;
        gl_PointSize = size * (2. + brightness * 12.);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 tint;
      uniform float brightness;
      void main() {
        float d = length(gl_PointCoord - .5);
        float a = exp(-d*d*185.) + .20*exp(-d*d*20.);
        gl_FragColor = vec4(tint + .18, a * brightness);
      }`
  }))
  pins.renderOrder = 3
  scene.add(pins)

  let azimuth = 0
  let tilt = .46
  let visible: AtlasNode[] = []
  let markers: PlacedLabel[] = []
  let previous: unknown[] | null
  core.core = true
  function draw (renderer: THREE.WebGLRenderer, span: number, focus: AtlasNode | null, highlight: AtlasNode|null, opacity: number, anchor: THREE.Vector3, group?: Overlay) {
    pins.material.uniforms.size.value = dust.material.uniforms.size.value = renderer.getPixelRatio()
    const { clientWidth: w, clientHeight: h } = renderer.domElement
    // The map is static between gestures. Keep the last frame until a
    // projection, highlight or texture changes. Always draw during blending.
    const view = [w, h, tilt, azimuth, span, focus, highlight, anchor.x, anchor.y, anchor.z, map.version]
    if (!group && previous && view.every((v, i) => v === previous![i])) return null
    previous = !group && span > 1 ? view : null
    const short = Math.min(w, h)
    const d = span * .5 / Math.tan(camera.fov * Math.PI / 360)
    center.copy(anchor).multiplyScalar(1 - THREE.MathUtils.smoothstep(span, 45000, 142000))
    if (group) center.copy(group.center)
    camera.position.copy(eye.setFromSphericalCoords(d, group?.tilt ?? tilt, group?.yaw ?? azimuth)).add(center)
    camera.aspect = w / h
    camera.zoom = Math.min(1, camera.aspect)
    camera.near = d * .002
    camera.far = d * 4
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    field.position.copy(camera.position)
    field.scale.setScalar(d / 400)
    field.material.opacity = opacity * .5
    extent.value = THREE.MathUtils.smoothstep(Math.log(span), 6.7, 11.4)
    disc.visible = dust.visible = extent.value > 0
    brightness.value = opacity * (1 - THREE.MathUtils.smoothstep(Math.log(span), 4.8, 10.6) * .985)
    if (group) {
      extent.value *= group.fade
      brightness.value = 0
      field.material.opacity *= group.fade
    }
    pins.visible = !group
    renderer.render(scene, camera)
    if (group) return group.project(camera, w, h, d)

    // Project catalogue positions for both hit testing and label decluttering.
    visible = []
    const labels: AtlasNode[] = []
    function project (star: AtlasNode) {
      projected.copy(star.point).project(camera)
      if (Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1 || Math.abs(projected.z) > 1) return
      star.x = (1 + projected.x) * w / 2
      star.y = (1 - projected.y) * h / 2
      if (!star.core) visible.push(star)
      if (star === focus || star === highlight || star === home || star.core || star.favorite || span < 38000) {
        labels.push(star)
      }
    }
    if (span > 58000) project(core)
    if (span > 18000) {
      for (const star of stars) project(star)
    } else projectVisible(camera, project)
    const priority = (star: AtlasNode) => star === home ? 6 : star === highlight ? 5 : star === focus ? 4 : star.core ? 3 : star.favorite ? 2 : 0
    labels.sort((a, b) => priority(b) - priority(a))
    const result: PlacedLabel[] = []
    for (const star of labels) {
      const { x, y } = star
      if (y < 60 || y > h - 72 || result.some(r => Math.hypot(x-r.x, y-r.y) < 17)) continue
      // At galactic scale the nearest stars coincide. Place names to
      // either side of resolved points without moving the points themselves.
      const width = Math.min(w - 12, star.name.length * 6.7 + 22)
      const center = Math.min(w - width - 4, Math.max(4, x - width / 2))
      const vertical = [[center, y + 13], [center, y - 38]]
      if (star.core) vertical.reverse()
      const horizontal = [[x + 16, y - 12], [x - 16 - width, y - 12]]
      if (x < w / 2) horizontal.reverse()
      const choices = span > 38000 && star !== home && !star.core
        ? horizontal.concat(vertical) : vertical.concat(horizontal)
      for (const [left, top] of choices) {
        if (left < 2 || left + width > w - 2 || top < 55 || top > h - 92) continue
        const right = left + width
        const covers = result.some(r =>
          (Math.abs(top - r.top) < 28 && left < r.right + 4 && right > r.left - 4) ||
          (x > r.left - 9 && x < r.right + 9 && y > r.top - 9 && y < r.top + 33) ||
          (r.x > left - 9 && r.x < right + 9 && r.y > top - 9 && r.y < top + 33))
        if (covers) continue
        result.push({ star, x, y, left, right, top })
        break
      }
      if (result.length === (short < 480 ? 6 : 10)) break
    }
    markers = result
    const scale = 10 ** Math.floor(Math.log10(span * .17))
    const length = [5, 2, 1].find(k => scale * k < span * .23)! * scale
    return { labels: result, length, pixels: short * length / span }
  }

  function pick (x: number, y: number, radius: number) {
    const label = markers.find(r => Math.hypot(x - r.x, y - r.y) < radius)
    if (label) return label.star
    if (brightness.value < .13) return null
    let picked = null
    for (const star of visible) {
      const distance = Math.hypot(star.x - x, star.y - y)
      if (distance < radius) {
        picked = star
        radius = distance
      }
    }
    return picked
  }

  function rotate (dx: number, dy: number) {
    azimuth -= dx * .006
    tilt = THREE.MathUtils.clamp(tilt - dy * .006, .015, 1.33)
  }

  function invalidate () {
    previous = null
  }
  return { draw, pick, rotate, invalidate, get angles () { return { tilt, yaw: azimuth } }, reset () { azimuth = 0; tilt = .46; invalidate() } }
}

export { createGalacticMap }
