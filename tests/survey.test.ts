import { targetAt } from './target.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { SurveyCatalog } from '../src/catalogues/survey-catalog.ts'
import { SpaceRoutes } from '../src/routes.ts'
import { Stellar } from '../src/stellar.ts'
import { Sloan } from '../src/survey.ts'
import { CosmicWeb } from '../src/cosmic.ts'

const data = SurveyCatalog
const routes = SpaceRoutes
const sky = Stellar
const sloan = Sloan
const { unit } = CosmicWeb

function catalogue () {
  const map = routes.create()
  const world = sloan.build(data, sky, map, () => {}, unit)
  return { map, world }
}

test('Sloan features and galaxies resolve without visiting their parents first', () => {
  const { map, world } = catalogue()
  assert.equal(world.clusters, undefined)
  const root = '#/cosmic-web'
  const galaxy = targetAt(map, root + '/scl-61/group-914/galaxy-21394')
  assert.equal(galaxy.region.basin.name, 'Sloan Great Wall')
  assert.equal(galaxy.ra, 202.79512)
  assert.ok(galaxy.featured)
  assert.equal(targetAt(map, root + '/scl-94').name, 'Corona Borealis')
  assert.equal(targetAt(map, root + '/void-0').number, 0)
  assert.equal(targetAt(map, root + '/filament-1').points, 50)
  assert.equal(map.resolve(root + '/filament-15422'), null)
  assert.equal(map.resolve(root + '/scl-94/group-914'), null)
  assert.ok(world.route.children.length < 6)
})

test('each SDSS supercluster has a navigable local group selection with valid sky directions', () => {
  const { world, map } = catalogue()
  world.route.expand!()
  assert.equal(world.clusters.length, 982)
  const previews = new Set()
  for (const area of world.clusters) {
    assert.equal(targetAt(map, area.route.href), area)
    area.route.expand!()
    assert.ok(area.groups.length > 0)
    for (const group of area.groups) {
      assert.equal(targetAt(map, group.route.href), group)
      group.route.expand!()
      assert.equal(group.galaxies.length, group.count)
      for (const g of group.galaxies) {
        assert.equal(targetAt(map, g.route.href), g)
        const [x, y, z] = g.position
        assert.ok(Math.abs(Math.hypot(x, y, z - sky.centerDistance) - group.distance) < .001)
        assert.equal(Number(new URL(g.photos[0][5]).searchParams.get('ra')), g.ra)
        if (g.featured) previews.add(g.number)
      }
    }
  }
  assert.deepEqual(previews, new Set(data.previews))
  for (const id of previews) {
    for (const suffix of ['', '-small']) {
      const image = fs.readFileSync(path.join(import.meta.dirname, '../textures/galaxies/s' + id + suffix + '.webp'))
      assert.equal(image.toString('ascii', 8, 12), 'WEBP')
    }
  }
})

test('Sloan point buffer preserves filament boundaries and all galaxy coordinates', () => {
  const { world } = catalogue()
  world.route.expand!()
  const file = fs.readFileSync(path.join(import.meta.dirname, '../textures/survey.bin'))
  assert.equal(world.filaments.length, 15421)
  assert.equal(world.pointCount, 275599)
  assert.equal(file.length, 6 * (world.pointCount + 576493))
  for (const f of world.filaments) {
    const mid = (f.offset + Math.floor(f.points / 2)) * 6
    for (let i = 0; i < 3; ++i) {
      const expected = file.readInt16LE(mid + 2 * i) * unit / 50 + (i === 2 ? sky.centerDistance : 0)
      assert.ok(Math.abs(expected - f.position[i]) < .011 * unit)
    }
    assert.ok(f.length > 0 && f.count > 0)
  }
  assert.equal(world.voids.length, 1184)
  for (const item of world.voids) {
    assert.ok(item.radius >= 10 && item.effective > 0)
    assert.ok(item.distance > item.radius * unit)
  }
})
