import { targetAt } from './target.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Stellar } from '../src/stellar.ts'
import { LocalGroup } from '../src/local-group.ts'
import { locateBlackHoles } from '../src/beyond.tsx'
import { BlackHoles } from '../src/catalogues/black-holes.ts'
import { photonTable } from '../src/lensing.ts'
import { SpaceRoutes } from '../src/routes.ts'
import { StellarSurveys } from '../src/catalogues/stellar-surveys.ts'
import { registerDistantStars } from '../src/distant-stars.ts'
import { Virgo } from '../src/virgo.ts'
import { VirgoCatalog } from '../src/catalogues/virgo-catalog.ts'
import { CosmicWeb } from '../src/cosmic.ts'
import { CosmicCatalog } from '../src/catalogues/cosmic-catalog.ts'

const { readFileSync } = fs
const sky = Stellar
const group = LocalGroup.members(sky)
const locate = locateBlackHoles
const catalogue = BlackHoles
const routes = SpaceRoutes
const objects = locate(catalogue, sky)

function asset (name: string) {
  const file = readFileSync(path.join(import.meta.dirname, '..', 'textures', 'galaxies', name + '.webp'))
  assert.equal(file.toString('ascii', 8, 12), 'WEBP')
  assert.equal(file.readUInt32LE(4) + 8, file.length)
}

test('eight Local Group members have complete previews and science images', () => {
  assert.equal(group.length, 8)
  for (const g of group) {
    asset(g.id + '-small')
    for (const [, id, aspect, scale, credit, url] of g.photos || []) {
      asset(id)
      asset(id + '-small')
      assert.ok(aspect > 0 && scale > 0 && credit && url.startsWith('https://'))
    }
  }
  for (const o of objects.filter(b => b.image)) asset(o.image)
})

test('galaxy positions preserve heliocentric distances, including the Magellanic Clouds', () => {
  const [mw, m31, m33, lmc, smc] = group
  assert.deepEqual(mw.position, [0, 0, 0])
  assert.ok(m31.distance > 2.5e6 && m31.distance < 2.52e6)
  assert.ok(m33.distance > m31.distance && lmc.distance < smc.distance)
  for (const o of [...group.slice(1), ...objects.filter(b => b.position)]) {
    const [x, y, z] = o.position
    assert.ok(Math.abs(Math.hypot(x, y, z - sky.centerDistance) - o.distance) < .0001)
  }
})

test('all black holes and events resolve uniquely without assigning a sky direction to merger summaries', () => {
  const map = routes.create()
  const directory = map.add(map.root, 'Black holes')
  for (const item of objects) {
    const route = map.add(directory, item.name, { target: item })
    assert.equal(targetAt(map, route.href), item)
    assert.equal(!!item.position, item.kind !== 'Merger')
  }
  assert.deepEqual(targetAt(map, '#/black-holes/sagittarius-a').position, [0, 0, 0])
  assert.equal(targetAt(map, '#/black-holes/gw150914').kind, 'Merger')
  assert.equal(objects.filter(o => o.source === 'Gaia DR4' && o.kind === 'Dormant binary').length, 26)
  assert.equal(objects.filter(o => o.grade).length, 100)
})

test('a missing depth uses five independent X-ray binaries and stays within the donor range', () => {
  const estimated = objects.filter(o => o.neighbors)
  assert.equal(estimated.length, 46)
  for (const o of estimated) {
    assert.ok(o.neighbors)
    assert.equal(o.neighbors.length, 5)
    assert.ok(o.spread[0] <= o.pc && o.pc <= o.spread[1])
    assert.equal(catalogue.find(x => x.name === o.name)!.pc, undefined)
    for (const name of o.neighbors) {
      const d = objects.find(item => item.name === name)!
      assert.ok(d.pc && !d.proxy && !d.neighbors && ['A', 'B'].includes(d.grade))
    }
  }
  assert.equal(objects.find(o => o.name === 'Cygnus X-1')!.pc, 2220)
})

test('angular neighbor weighting handles the longitude wrap and excludes candidates', () => {
  const example = [359, 1, 2, 3, 4, 180, 0].map((l, i) => ({
    name: String(i), source: 'fixture', kind: 'X-ray binary', lb: [l, 0] as [number, number], host: 'mw', grade: i === 6 ? 'C' : 'A', pc: 1000 + i * 10
  }))
  const result = locate([...example, { name: 'target', source: 'fixture', kind: 'X-ray binary', host: 'mw', lb: [0, 0] }], sky).at(-1)
  assert.ok(result?.neighbors)
  assert.deepEqual(result.neighbors.slice().sort(), ['0', '1', '2', '3', '4'])
  assert.ok(result.pc < 1020)
})

test('Schwarzschild rays are captured below the critical impact parameter and escape above it', () => {
  const { bytes, width, height } = photonTable(512, 128)
  const end = (i: number) => bytes[4 * (i + width * (height - 1))]
  assert.equal(end(249), 255)
  assert.equal(end(263), 0)
  assert.equal(end(511), 0)
  // The weak-field deflection tends to 4M/b for b much greater than M.
  const sinExit = bytes[4 * 511 + 3] / 127.5 - 1
  assert.ok(Math.abs(sinExit + 4 / (90 + Math.sqrt(27))) < .01)
})

test('nuclei lacking source coordinates have distinct resolved sky directions', () => {
  const resolved = objects.filter(b => b.sesame)
  assert.equal(resolved.length, 25)
  assert.equal(new Set(resolved.map(b => b.lb.join(','))).size, resolved.length)
  const g1 = resolved.find(b => b.name === 'G1')!
  assert.ok(Math.abs(g1.lb[0] - group[1].l) < 4 && Math.abs(g1.lb[1] - group[1].b) < 4)
})

const surveys = StellarSurveys
const register = registerDistantStars

test('old Milky Way catalogue bookmarks resolve to the global black-hole routes', () => {
  const space = routes.create()
  const holes = space.add(space.root, 'Black holes')
  const core = space.add(holes, 'Sagittarius A*')
  assert.equal(space.resolve('#/milky-way/black-holes'), holes)
  assert.equal(space.resolve('#/milky-way/black-holes/sagittarius-a'), core)
  assert.equal(space.resolve('#/milky-way/black-holes/unknown'), null)
})

test('every external galaxy has individual stellar and binary routes on each of its mosaics', () => {
  const galaxies = LocalGroup.members(sky)
  const space = routes.create()
  const local = space.add(space.root, 'Local Group')
  for (const g of galaxies) g.route = space.add(local, g.name)
  register(galaxies, space, () => {}, surveys)
  for (const g of galaxies.slice(1)) {
    assert.ok(g.stars.some(s => s.kind === 'C'))
    assert.ok(g.stars.some(s => s.kind === 'B'))
    for (const s of g.stars) {
      assert.equal(targetAt(space, s.route.href), s)
      assert.equal(s.route.parent!.parent, g.route)
      assert.equal(s.galaxy, g)
      assert.ok(s.ra >= 0 && s.ra < 360 && Math.abs(s.dec) <= 90)
      if (s.kind !== 'Y') assert.ok(s.days > 0)
      if (s.kind === 'Y') assert.ok(s.spectral)
      g.photos.forEach((_, i) => {
        const [x, y] = s.pos[i]
        assert.ok(Math.hypot(x - .5, y - .5) < .47)
      })
    }
  }
  const v1 = targetAt(space, '#/local-group/andromeda/stars/m31-v1')
  assert.equal(v1.days, 31.4)
  assert.ok(v1.pos[0][0] < .5 && v1.pos[1][0] > .5)
  const cb1 = targetAt(space, '#/local-group/wlm/stars/wlm-cb1')
  assert.equal(cb1.days, 1.0961)
  assert.equal(cb1.survey, 'cb1')
})

const virgo = Virgo
const fields = VirgoCatalog

test('the supercluster connects catalogue groups and their galaxies without changing existing paths', () => {
  const map = routes.create()
  const home = map.add(map.root, 'Local Group')
  const atlas = virgo.build(fields, sky, map, () => {})
  assert.equal(map.resolve('#/local-group'), home)
  assert.equal(map.resolve('#/virgo-supercluster'), atlas.route)
  assert.equal(atlas.groups.length, 19)
  assert.equal(atlas.galaxies.length, 1132)
  assert.equal(new Set(atlas.galaxies.map(g => g.pgc)).size, atlas.galaxies.length)
  for (const region of atlas.groups) {
    assert.equal(targetAt(map, region.route.href), region)
    assert.ok(region.featured.length >= 2)
    assert.ok(region.cover.featured)
    for (const g of region.galaxies) {
      assert.equal(g.route.parent, region.route)
      assert.equal(targetAt(map, g.route.href), g)
      assert.ok(g.name && g.pgc > 0 && g.ra >= 0 && g.ra < 360 && Math.abs(g.dec) <= 90)
      const [x, y, z] = g.position
      assert.ok(Math.abs(Math.hypot(x, y, z - sky.centerDistance) - region.distance) < .001)
      assert.ok(g.distance > 0)
    }
  }
  const m87 = targetAt(map, '#/virgo-supercluster/virgo-cluster/m87')
  assert.equal(m87.raw, 'NGC4486')
  assert.equal(m87.region.galaxies.length, 714)
  assert.equal(m87.distance, 16.52 * 3261563.78)
  assert.equal(m87.region.distance, 15.76 * 3261563.78)
  assert.equal(targetAt(map, '#/virgo-supercluster/m81-group/m82').raw, 'NGC3034')
})

test('featured galaxies include full and preview assets, and survey requests use the galaxy coordinates', () => {
  const atlas = virgo.build(fields, sky, routes.create(), () => {})
  assert.equal(atlas.galaxies.filter(g => g.featured).length, 77)
  for (const g of atlas.galaxies) {
    if (g.featured) {
      asset(g.id)
      asset(g.id + '-small')
    }
    for (const [, id, aspect, fit, credit, source] of g.photos) {
      assert.ok(credit && source.startsWith('https://') && aspect > 0 && fit > 0)
      if (id === g.id) continue
      const url = new URL(id)
      assert.equal(url.searchParams.get('hips'), 'CDS/P/2MASS/color')
      assert.equal(Number(url.searchParams.get('ra')), g.ra)
      assert.equal(Number(url.searchParams.get('dec')), g.dec)
    }
  }
})

const cosmic = CosmicWeb
const survey = CosmicCatalog

test('deep links load only the requested basin and group on a fresh map', () => {
  const map = routes.create()
  const web = cosmic.build(survey, sky, virgo, map, () => {})
  const base = '#/nearby-superclusters'
  assert.equal(targetAt(map, base), web)
  assert.equal(web.home.short, 'Laniakea')
  assert.equal(web.basins.length, 6)
  assert.ok(web.basins.every(b => !b.groups))
  const link = base + '/perseus-pisces/perseus-cluster/ngc-1275'
  const g = targetAt(map, link)
  assert.equal(g.region.nest, 200001)
  assert.equal(g.region.basin.short, 'Perseus–Pisces')
  assert.equal(g.photos[0][0], 'Hubble')
  assert.equal(g.region.distance, 52.8 * cosmic.unit)
  assert.equal(targetAt(map, link), g)
  assert.equal(map.resolve(link + '/unknown'), null)
  assert.equal(web.home.groups, undefined)
  assert.equal(targetAt(map, base + '/laniakea/centaurus-cluster/ngc-4696').raw, 'NGC4696')
  assert.equal(targetAt(map, base + '/shapley/coma-cluster/ngc-4889').raw, 'NGC4889')
})

test('each surveyed group and member has a unique route and a position at the adopted group distance', () => {
  const map = routes.create()
  const web = cosmic.build(survey, sky, virgo, map, () => {})
  const nests = new Set()
  const seen = new Set(fields.groups.flatMap(g => g[6].map(row => row[0])))
  let count = 0, bundled = 0
  for (const b of web.basins) {
    b.route.expand!()
    assert.equal(b.groups.length, b.count)
    assert.ok(b.groups.length > 0 && b.groups[0].cover.featured)
    for (const group of b.groups) {
      assert.equal(nests.has(group.nest), false)
      nests.add(group.nest)
      assert.equal(targetAt(map, group.route.href), group)
      group.route.expand!()
      assert.ok(group.galaxies.length >= 2)
      for (const g of group.galaxies) {
        assert.equal(seen.has(g.pgc), false)
        seen.add(g.pgc)
        count++
        assert.equal(targetAt(map, g.route.href), g)
        const [x, y, z] = g.position
        assert.ok(Math.abs(Math.hypot(x, y, z - sky.centerDistance) - group.distance) < .001)
        const field = new URL(g.photos.at(-1)![5])
        assert.equal(Number(field.searchParams.get('ra')), g.ra)
        assert.equal(Number(field.searchParams.get('dec')), g.dec)
        if (g.featured) {
          bundled++
          asset(g.id)
          asset(g.id + '-small')
        }
      }
    }
  }
  assert.equal(nests.size, 5532)
  assert.equal(count, 21263)
  assert.equal(bundled, 66)
  assert.equal(count + survey.field.length / 3, 43038)
})

test('each CF4 flow basin has finite sampled paths in the map frame', () => {
  assert.equal(survey.paths.length, 6)
  for (const basin of survey.paths) {
    assert.ok(basin.length > 0)
    for (const path of basin) {
      assert.equal(path.length % 3, 0)
      assert.ok(path.length >= 6)
      assert.ok(path.every(n => Number.isInteger(n) && Math.abs(n) < 5000))
    }
  }
})
