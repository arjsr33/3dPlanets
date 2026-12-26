import { Vector3 } from 'three'
import { SpaceRoutes, type Body, type Route } from '../src/routes.ts'
import { planetData } from '../src/planets.ts'
import { Catalog } from '../src/catalog.ts'
import { Solar } from '../src/solar.ts'
import { Stellar } from '../src/stellar.ts'
import { LocalGroup } from '../src/local-group.ts'
import { Virgo } from '../src/virgo.ts'
import { CosmicWeb } from '../src/cosmic.ts'
import { Sloan } from '../src/survey.ts'
import { Horizon } from '../src/horizon.ts'
import { registerDistantStars } from '../src/distant-stars.ts'
import { locateBlackHoles } from '../src/beyond.tsx'
import { BlackHoles } from '../src/catalogues/black-holes.ts'
import { StellarSurveys } from '../src/catalogues/stellar-surveys.ts'
import { SurveyCatalog } from '../src/catalogues/survey-catalog.ts'
import { VirgoCatalog } from '../src/catalogues/virgo-catalog.ts'
import { CosmicCatalog } from '../src/catalogues/cosmic-catalog.ts'
import { Exoplanets } from '../src/catalogues/exoplanets.ts'
import type { Entry } from '../src/search.ts'

// Compile the actual route graph outside the browser. No WebGL objects or
// survey mode state need to be created by the search worker.
export function buildIndex () {
  const routes = SpaceRoutes.create()
  const open = () => {}
  const index: Entry[] = []
  const seen = new Set<string>()
  function add (r: Route, kind: string, aliases = '', distance?: number, name = r.name, context = r.parent?.name || '') {
    if (!name.trim() || seen.has(r.href) || routes.resolve(r.href) !== r) throw Error('Invalid search route ' + r.href)
    if (distance != null && !Number.isFinite(distance)) throw Error('Invalid distance ' + r.href)
    seen.add(r.href)
    index.push([name, kind, r.href, aliases, context, distance ? +distance.toPrecision(4) : null])
  }
  const mw = routes.add(routes.root, 'Milky Way', { open })
  const bodies: Body[] = [Solar.data, ...planetData, ...Catalog].map(data => ({ data }))
  for (const body of bodies) {
    if (!body.data.parent) continue
    body.host = bodies.find(b => b.data.name === body.data.parent)
    if (!body.host) throw Error('Missing moon host ' + body.data.name)
  }
  const system = routes.addSystem(mw, { name: 'Solar System', bodies, open })
  add(system.system, 'System', 'Sol')
  const synonyms: Record<string, string> = { Earth: 'Terra|Gaia', Moon: 'Luna|Earth Moon', Sun: 'Sol|Solar flares|Sunspots', '67P': 'Churyumov Gerasimenko', Halley: '1P|Halleys comet', 'MK 2': 'S/2015 (136472) 1' }
  for (const [body, r] of system.objects) {
    const { name, type, parent } = body.data
    add(r, type || 'Planet', synonyms[name], undefined, name, parent || system.system.name)
  }
  const group = routes.add(routes.root, 'Local Group', { open })
  const members = LocalGroup.members()
  add(group, 'Galaxy group')
  for (const [i, g] of members.entries()) {
    g.route = i ? routes.add(group, g.name, { open }) : mw
    add(g.route, 'Galaxy', [g.id, g.alias, g.name + ' Galaxy'].join('|'), g.distance, g.name, group.name)
  }
  registerDistantStars(members, routes, open, StellarSurveys)
  for (const g of members) for (const star of g.stars || []) {
    add(star.route, 'Star', star.kind, undefined, star.name, g.name)
  }
  const holes = routes.add(routes.root, 'Black holes', { open })
  add(holes, 'Collection')
  for (const b of locateBlackHoles(BlackHoles, Stellar)) {
    add(routes.add(holes, b.name, { open }), 'Black hole',
      [b.code, b.image === 'sagittarius-a' ? 'Sgr A*|Sagittarius A' : b.image === 'm87' ? 'M87*' : ''].join('|'),
      b.distance, b.name, b.neighbors || b.proxy ? 'Estimated depth' : b.kind)
  }
  const hosts = Stellar.catalogue(Exoplanets)
  Stellar.register(routes, mw, hosts, open)
  for (const [i, host] of hosts.entries()) {
    add(host.route, 'System', host.id, host.distance)
    add(host.star, 'Star', host.id + '|'+ host.name + ' star', host.distance, host.name, mw.name)
    for (const [j, planet] of host.worlds.entries()) {
      add(planet.route, 'Exoplanet', Exoplanets[i][7][j][0], host.distance, planet.name, host.name)
    }
  }
  const atlas = Virgo.build(VirgoCatalog, Stellar, routes, open)
  const web = CosmicWeb.build(CosmicCatalog, Stellar, Virgo, routes, open)
  add(atlas.route, 'Supercluster')
  add(web.route, 'Collection')
  for (const area of web.basins) {
    add(area.route, 'Supercluster', area.short)
    area.route.expand?.()
  }
  for (const region of [...atlas.groups, ...web.basins.flatMap(area => area.groups)]) {
    add(region.route, 'Galaxy group', [region.alias, region.nest && 'Nest ' + region.nest].join('|'), region.distance)
    region.route.expand?.()
    for (const item of region.galaxies) add(item.route, 'Galaxy', [item.raw, item.alias, 'PGC ' + item.pgc].join('|'), item.distance)
  }
  const split = index.length
  const universe = Sloan.build(SurveyCatalog, Stellar, routes, open, CosmicWeb.unit)
  universe.route.expand?.()
  add(universe.route, 'Collection')
  for (const area of [...universe.clusters, ...universe.filaments, ...universe.voids]) {
    add(area.route, area.kind === 'scl' ? 'Supercluster' : area.kind === 'void' ? 'Void' : 'Filament', area.label, area.distance)
    area.route.expand?.()
    for (const region of area.groups || []) {
      add(region.route, 'Galaxy group', region.short, region.distance)
      region.route.expand?.()
      for (const g of region.galaxies) add(g.route, 'Galaxy', 'DR8 ' + g.number + '|SDSS DR8 ' + g.number, region.distance)
    }
  }
  const horizon = Horizon.build(routes, open, new Vector3())
  add(horizon.globe.route, 'Collection', 'Universe|Particle horizon')
  add(horizon.sky.route, 'Collection', 'CMB|Last scattering')
  return [index.slice(0, split), index.slice(split)]
}
