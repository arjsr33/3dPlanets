import type { AtlasNode, Sky, Open } from './atlas.ts'
import type { Catalogues } from './datasets.ts'
import type { Routes } from './routes.ts'
import * as THREE from 'three'
import { createStarMaterials } from './extrasolar.ts'

// Each survey has its own selection function and footprint. Only display
// fields actually supplied by that survey. No inferred individual depths.
function registerDistantStars (members: AtlasNode[], routes: Routes, open: Open, surveys: Catalogues['StellarSurveys']) {
  for (const galaxy of members) {
    const rows = surveys[galaxy.id]
    if (!rows) continue
    const group = routes.add(galaxy.route, 'Stars', { open, target: galaxy })
    galaxy.stars = rows.map(([name, survey, kind, ra, dec, days, mag, x, y, u, v, spectral]) => {
      const pos = [[x, y], [u, v]]
      const short = name.replace(/^(LGGS |D33 |YSG |OGLE-...-|NGC 6822 |IC 1613 )/, '')
        .replace(/^(J\d{6})[\d.]+\+.*$/, '$1…')
      const star = { stellar: true, name, short, survey, kind, ra, dec, days, mag, pos, spectral, galaxy } as AtlasNode
      star.route = routes.add(group, name, { open, target: star })
      return star
    })
  }
}


function surveySource (star: AtlasNode) {
  const vizier = 'https://vizier.cds.unistra.fr/viz-bin/VizieR?-source=J/'
  const arxiv = 'https://arxiv.org/abs/'
  const sources = {
    v1: ['Templeton et al. · M31-V1', arxiv + '1111.0262'],
    vilardell: ['Vilardell et al. · M31', vizier + 'A%2BA/459/321/table4'],
    direct: ['Mochejska et al. · DIRECT', vizier + 'AJ/121/2032'],
    gordon: ['Gordon et al. · Supergiants', vizier + 'ApJ/825/50/table2'],
    ogle: ['OGLE · Magellanic Clouds', 'https://www.astrouw.edu.pl/ogle/ogle4/OCVS/' +
      star.galaxy.id + (star.kind === 'B' ? '/ecl/' : '/cep/')],
    ngc6822: ['Pietrzyński et al. · Araucaria', vizier + 'AJ/128/2815/table1'],
    mennickent: ['Mennickent et al. · Araucaria', arxiv + 'astro-ph/0601395'],
    ic1613: ['Udalski et al. · OGLE-II', vizier + 'AcA/51/221/table1'],
    antonello: ['Antonello et al. · Field A', arxiv + 'astro-ph/9906483'],
    wlm: ['Pietrzyński et al. · WLM', vizier + 'ApJ/907/112/cepheids'],
    cb1: ['WLM-CB1 · Hubble & Webb', arxiv + '2410.16393']
  }
  return sources[star.survey as keyof typeof sources]
}

function starClass (star: AtlasNode) {
  if (star.survey === 'cb1') return 'Candidate contact binary'
  return { C: 'Cepheid variable', B: 'Eclipsing binary', Y: 'Yellow supergiant' }[star.kind] ?? star.kind
}

// Reuse the planetary explorer's stellar shader and star field. A binary
// has a moving barycenter-relative pair and either component can be followed.
function createDistantView (sky: Sky) {
  const scene = new THREE.Scene()
  const background = sky.clone()
  background.material = sky.material.clone()
  scene.add(background)
  const camera = new THREE.PerspectiveCamera(45, 1, .01, 2000)
  const geometry = new THREE.SphereGeometry(1, 96, 64)
  const { surface, glow, noise } = createStarMaterials()
  const pair = [0, 1].map(i => {
    const material = i ? surface.clone() : surface
    material.uniforms.grain.value = noise
    material.uniforms.star.value = true
    const star = new THREE.Mesh(geometry, material)
    const halo = new THREE.Mesh(geometry, i ? glow.clone() : glow)
    halo.scale.setScalar(2.8)
    star.add(halo)
    scene.add(star)
    return star
  })
  const center = new THREE.Vector3()
  const zero = new THREE.Vector3()
  const ray = new THREE.Raycaster()
  let target: AtlasNode, binary: boolean, cb1: boolean, tilt: number, yaw: number, phase: number, time: number, follow: number, distance: number, rate: number

  function reset () {
    tilt = cb1 ? 68 * Math.PI / 180 : binary ? 1.43 : 1.27
    yaw = .06
    follow = -1
  }
  function load (star: AtlasNode) {
    target = star
    binary = star.kind === 'B'
    cb1 = star.survey === 'cb1'
    phase = time = 0
    rate = star.days ? star.days / 24 : 0
    pair[1].visible = binary
    pair.forEach((mesh, i) => {
      const tint = binary ? (i ? 0xf2f6ff : 0xa4cdff) : star.kind === 'Y' ? 0xffe4a6 : 0xffc479
      const halo = mesh.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
      halo.material.uniforms.tint.value.setHex(tint)
      mesh.material.uniforms.tint.value.setHex(tint)
    })
    reset()
    distance = binary ? pairDistance() : 3.9
    center.set(0, 0, 0)
  }
  function pairDistance () { return cb1 ? 9.4 : 8.4 }
  function draw (renderer: THREE.WebGLRenderer, dt: number, magnification: number, approach: number, speed: number, instant: boolean) {
    const { clientWidth: w, clientHeight: h } = renderer.domElement
    time += dt * Math.min(1, speed)
    if (rate) phase = (phase + dt * speed * rate / target.days) % 1
    const angle = phase * Math.PI * 2
    // Circular illustrative orbits. For WLM-CB1 use the paper's best-fit
    // mass ratio, inclination and radii relative to its separation.
    const q = cb1 ? .41 : .75
    const separation = cb1 ? 3.1 : 3.6
    for (let i = 0; i < (binary ? 2 : 1); i++) {
      const mesh = pair[i]
      const r = binary ? separation * (i ? 1 : -q) / (1 + q) : 0
      const pulse = target.kind === 'C' ? Math.sin(angle) : 0
      const radius = cb1 ? separation * (i ? 3.9 : 5.9) / 12.8 : binary ? (i ? .56 : .79) : 1 + .08 * pulse
      mesh.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r)
      mesh.scale.setScalar(radius)
      mesh.rotation.y = time * .05 + i
      mesh.material.uniforms.time.value = time
      if (target.kind === 'C') mesh.material.uniforms.tint.value.setRGB(1, .57 - .13 * pulse, .22 - .09 * pulse)
    }
    const tracked = pair[follow]
    const radius = tracked ? tracked.scale.x : 1
    const ease = instant ? 1 : 1 - Math.exp(-dt * 7)
    center.lerp(tracked?.position || zero, ease)
    const desired = binary && !tracked ? pairDistance() / magnification : radius * (1 + 2.9 / magnification)
    distance = THREE.MathUtils.lerp(distance, desired, ease)
    camera.aspect = w / h
    camera.zoom = Math.min(1, camera.aspect)
    camera.position.setFromSphericalCoords(distance * approach, tilt, yaw).add(center)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    background.position.copy(camera.position)
    background.material.opacity = .65 / Math.sqrt(approach)
    renderer.render(scene, camera)
  }
  function pick (x: number, y: number, rect: DOMRect) {
    if (!binary || follow >= 0) return -1
    ray.setFromCamera(new THREE.Vector2(x * 2 / rect.width - 1, 1 - y * 2 / rect.height), camera)
    const hit = ray.intersectObjects(pair, false)[0]?.object
    return pair.findIndex(mesh => mesh === hit)
  }
  return {
    load, draw, reset, pick,
    get following () { return follow },
    get rate () { return rate },
    track (index: number) { follow = index },
    rotate (dx: number, dy: number) {
      tilt = THREE.MathUtils.clamp(tilt - dy * .008, .015, Math.PI - .015)
      yaw -= dx * .008
    }
  }
}

export { registerDistantStars, surveySource, starClass, createDistantView }
