import type { AtlasNode, Atlas, View, SkyModel, Open, Mark, Pin, XY, Project } from './atlas.ts'
import type { VirgoData, VirgoGalaxy } from './datasets.ts'
import type { Route, Routes } from './routes.ts'
import * as THREE from 'three'
import { Stellar } from './stellar.ts'

// Positions use the same heliocentric Galactic frame as the Local Group.
// Use a shared radial distance within each group. Distance errors can be
// larger than the group itself. Keep individual estimates for inspection.
const Virgo = (() => {
  const mpc = 3261563.78
  const catalog = 'https://vizier.cds.unistra.fr/viz-bin/VizieR?-source=J/ApJ/843/16'
  const legacy = 'Legacy Surveys / D. Lang (Perimeter Institute)'
  const mass = '2MASS / University of Massachusetts and IPAC/Caltech · NASA and NSF · HiPS via CDS'
  const nicknames: Record<string, string> = {
    NGC3031: 'Bode’s Galaxy', NGC3034: 'Cigar Galaxy', NGC5194: 'Whirlpool Galaxy',
    NGC5195: 'Whirlpool companion', NGC5457: 'Pinwheel Galaxy', NGC5128: 'Centaurus A',
    NGC4594: 'Sombrero Galaxy', NGC4565: 'Needle Galaxy', NGC4631: 'Whale Galaxy',
    NGC0253: 'Sculptor Galaxy', NGC5236: 'Southern Pinwheel', NGC4486: 'Virgo A'
  }
  const highlights: Record<string, string> = {
    NGC4696: 'Dusty filaments curl around the bright center of the largest galaxy in the Centaurus Cluster.',
    NGC1275: 'The red threads are filaments of gas extending into the hot atmosphere of the Perseus Cluster.',
    NGC4889: 'This giant elliptical lies in the Coma Cluster. Hundreds of more distant galaxies are visible in this Hubble field.',
    NGC4486: 'Look just beside the bright core for a narrow jet. Its source is the region around M87*, the first black hole imaged by the Event Horizon Telescope.',
    NGC3031: 'Follow the dust lanes along the spiral arms, from the bright central bulge out to the blue knots of young stars.',
    NGC3034: 'M82 appears nearly edge-on. Intense star formation in its center drives a wind of gas out of the disk.',
    NGC5194: 'A spiral arm reaches toward NGC 5195. The companion’s gravity has helped shape this distinctive pair.',
    NGC5128: 'A thick dust lane crosses the stellar halo. This view combines more than 50 hours of exposures from La Silla Observatory.',
    NGC4594: 'A dark ring of dust cuts across the bright bulge of this nearly edge-on galaxy.'
  }
  function morphology (t: number|null) {
    if (t == null) return 'Galaxy'
    if (t < -3) return 'Elliptical galaxy'
    if (t < 0) return 'Lenticular galaxy'
    return t < 9 ? 'Spiral galaxy' : 'Irregular galaxy'
  }
  function fieldURL (ra: number, dec: number, arcmin: number) {
    return 'https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2F2MASS%2Fcolor' +
      '&width=900&height=900&fov=' + (arcmin / 60).toFixed(6) + '&projection=TAN&coordsys=icrs&ra=' + ra +
      '&dec=' + dec + '&format=jpg'
  }

  function displayName (raw: string, pgc: number) {
    return raw.replace(/^(NGC|IC|PGC|UGC)0*(\d+)/, '$1 $2') || 'PGC ' + pgc
  }

  function galaxy (row: VirgoGalaxy, region: AtlasNode, sky: SkyModel) {
    const [pgc, raw, ra, dec, l, b, t, distance, error, mag, photo] = row
    const [source, aspect = 1, arcmin = 5, reference, credit] = photo || []
    const messier = source === 'ESA' ? null : reference
    const id = (region.basin ? 'n' : 'v') + pgc
    const alternate = displayName(raw, pgc)
    const name = messier ? 'M' + messier : raw === 'NGC5128' ? 'Centaurus A' : alternate
    const alias = [alternate, nicknames[raw]].filter(n => n && n !== name).join(' · ') || 'PGC ' + pgc
    const position = sky.position(l, b, region.distance)
    const photos = []
    const detail = highlights[raw] || ''
    const infrared = fieldURL(ra, dec, arcmin)
    if (source === 'ESA') {
      photos.push(['Hubble', id, aspect, 1.2, credit, 'https://esahubble.org/images/' + reference + '/', detail])
    } else if (source === 'Hubble') {
      photos.push(['Hubble', id, aspect, Math.min(1.27, 1.1 / aspect), credit,
        'https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-' + messier + '/',
        detail || 'Hubble’s field can cover just part of a galaxy. Compare the distribution of light with the wider infrared field.'])
    } else if (source === 'ESO') {
      photos.push(['WFI · Optical', id, aspect, 1.15, 'ESO', 'https://www.eso.org/public/images/eso1221a/', detail])
    } else if (source === 'Legacy') {
      photos.push(['Legacy · Optical', id, aspect, 1.15, legacy,
        'https://www.legacysurvey.org/viewer?ra=' + ra + '&dec=' + dec + '&layer=' + (dec > 32.35 ? 'ls-dr9' : 'ls-dr10') + '&zoom=12',
        detail || 'A ground-based optical survey image. Bright stars, saturated pixels and seams between exposures can appear in these fields.'])
    }
    photos.push(['2MASS · Infrared', source === '2MASS' ? id : infrared, 1, 1.1, mass, infrared,
      'Near-infrared survey field centered on the catalogue coordinates. Faint galaxies may be difficult to distinguish. The field spans ' + arcmin + ' arcminutes.'])
    const type = morphology(t)
    return { member: true, region, pgc, name, alias, id, raw, type, l, b, ra, dec, position, arcmin, photos,
      distance: distance ? distance * mpc : region.distance, error, mag, featured: !!photo, size: photo ? 95 : 0,
      search: sky.searchKey([name, alias, raw, 'PGC ' + pgc, messier ? 'Messier ' + messier : ''].join(' ')) } as unknown as AtlasNode
  }

  function build (data: VirgoData, sky: SkyModel, routes: Routes, open: Open) {
    const route = routes.add(routes.root, 'Virgo Supercluster', { open })
    const groups = data.groups.map(([name, pgc, l, b, dist, error, rows]) => {
      const distance = dist * mpc
      const region = { collection: true, name, pgc, l, b, distance, error, position: sky.position(l, b, distance),
        short: name.replace(/ Group$/, '').replace('Centaurus A', 'Cen A') } as AtlasNode
      region.route = routes.add(route, name, { open, target: region })
      region.galaxies = rows.map(row => galaxy(row, region, sky))
      for (const item of region.galaxies) {
        item.route = routes.add(region.route, item.name, { open, target: item,
          id: item.featured ? item.name : 'pgc-' + item.pgc })
      }
      region.cover = region.galaxies[0]
      region.featured = region.galaxies.filter(g => g.featured)
      return region
    })
    return { route, groups, galaxies: groups.flatMap(g => g.galaxies) }
  }
  return { build, galaxy, displayName, catalog, legacy, mass }
})()

// The outer layer reuses the Galactic camera. Draw the catalogue points on
// one transparent surface, leaving only the brightest labels in the DOM.
function createSuperclusterMap (atlas: Atlas, home: Route, localView: View, field: VirgoData['field'], layer: HTMLElement) {
  const local = { collection: true, name: 'Local Group', route: home, point: localView.center, view: localView } as AtlasNode
  const regions = [local, ...atlas.groups]
  const around = new THREE.Vector3(0, 0, Stellar.centerDistance)
  const overview = { span: 123000000, center: new THREE.Vector3(3230000, 2994000, -1280000),
    yaw: -2.85, tilt: 1.67, fade: 1, outer: 1 }
  const context = field.map(([l, b, d]) => ({
    point: new THREE.Vector3(...Stellar.position(l, b, d * 3261563.78))
  }))
  function prepare (region: AtlasNode) {
    if (region.view) return
    region.point = new THREE.Vector3(...region.position)
    // Start looking along the sightline from the Sun. Fit even sparse
    // groups by their angular extent instead of a fixed camera distance.
    const eye = around.clone().sub(region.point).normalize()
    const bounds = new THREE.Box3()
    for (const g of region.galaxies) {
      g.point = new THREE.Vector3(...g.position)
      bounds.expandByPoint(g.point)
    }
    const center = bounds.getCenter(new THREE.Vector3())
    const radius = Math.max(...region.galaxies.map(g => center.distanceTo(g.point)))
    region.view = { center, span: Math.max(350000, radius * 2.62), yaw: Math.atan2(eye.x, eye.z),
      tilt: Math.acos(eye.y), fade: 1, outer: 0 }
  }

  atlas.groups.forEach(prepare)
  const canvas = document.createElement('canvas')
  canvas.className = 'cosmic-field'
  // Composite the point field on the CPU. Thousands of tiny additive
  // texture draws per frame compete with WebGL on software renderers.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const glow = document.createElement('canvas')
  glow.width = glow.height = 64
  const brush = glow.getContext('2d', { willReadFrequently: true })!
  const gradient = brush.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, '#ecfcff')
  gradient.addColorStop(.09, '#94d9ff')
  gradient.addColorStop(.32, '#4c9aff55')
  gradient.addColorStop(1, '#2b67f000')
  brush.fillStyle = gradient
  brush.fillRect(0, 0, 64, 64)
  function light (at: XY | undefined, size: number, alpha: number) {
    if (!at) return
    ctx.globalAlpha = alpha
    ctx.drawImage(glow, at.x - size / 2, at.y - size / 2, size, size)
  }
  function draw (w: number, h: number, camera: View, focus: AtlasNode|null, hover: AtlasNode|null, xy: Project, mark: Mark, pin: Pin, active: boolean, drawPins: (ctx:CanvasRenderingContext2D,pin:Pin)=>void) {
    if (!canvas.isConnected) layer.prepend(canvas)
    const dpr = Math.max(1, Math.min(2, devicePixelRatio))
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const outer = camera.outer || 0
    const nearby = Math.max(0, outer - (camera.web || 0) - (camera.survey || 0))
    const opacity = camera.fade
    ctx.globalCompositeOperation = 'source-over'
    if (nearby > 0) {
      for (const g of context) light(xy(g), 6, .58 * nearby)
    }
    for (const region of focus?.basin ? [focus] : atlas.groups) {
      const alpha = region === focus ? opacity * (1 - (camera.web || 0)) : nearby
      if (!alpha) continue
      for (const g of region.galaxies) {
        const at = xy(g)
        if (!at) continue
        const emphasis = g === hover
        const power = g.featured ? 1 : region.sloan ? Math.max(.5, (20 - g.mag) / 6) : region.basin ? Math.max(.45, Math.min(.94, (14 - g.mag) / 5)) : Math.max(.28, Math.min(.86, (21 - (g.mag || 16)) / 9))
        const detail = (region === focus ? 1 - outer : 0)
        const size = emphasis ? 45 : 3 + power * 5 + detail * 9
        light(at, size, alpha * power)
        if (active && region === focus && outer < .4) {
          if (emphasis || (region.basin && !region.featured.length)) mark(g, at, 14, 18)
          else if (!g.featured) pin(g, at, 7)
        }
      }
    }
    if (nearby > 0) {
      const priority = hover?.collection ? hover : hover?.region
      const ordered = [...regions].sort((a, b) => {
        const weight = (g: AtlasNode) => g === priority ? 3 : g === local ? 2 : g.name.endsWith('Cluster') ? 1 : 0
        return weight(b) - weight(a)
      })
      for (const g of ordered) {
        const at = xy(g)
        if (!at) continue
        const home = g === local
        const major = home || g === atlas.groups[0]
        const radius = (major ? 12 : 7) + (g === hover ? 5 : 0)
        light(at, radius * 7, nearby * .64)
        ctx.strokeStyle = home ? '#ffcf77' : '#93d9ff'
        ctx.lineWidth = major ? 1.8 : 1
        ctx.globalAlpha = nearby * .9
        ctx.beginPath()
        ctx.arc(at.x, at.y, radius, 0, Math.PI * 2)
        ctx.stroke()
        if (active && nearby > .6) mark(g, at, Math.max(15, radius * 1.4), radius + 6)
      }
    }
    drawPins?.(ctx, pin)
    ctx.globalAlpha = 1
  }
  return { draw, overview, local, regions, prepare }
}

export { Virgo, createSuperclusterMap }
