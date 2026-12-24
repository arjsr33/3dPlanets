import test from 'node:test'
import assert from 'node:assert/strict'
import { SpaceRoutes, type Body } from '../src/routes.ts'
import { Catalog } from '../src/catalog.ts'
import { Solar } from '../src/solar.ts'

const planets = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']
const bodies: Body[] = [Solar.data, ...planets.map(name => ({ name })), ...Catalog].map(data => ({ data }))
for (const body of bodies) {
  if (body.data.parent) body.host = bodies.find(b => b.data.name === body.data.parent)
}
const routes = SpaceRoutes.create()
const galaxy = routes.add(routes.root, 'Milky Way')
const solar = routes.addSystem(galaxy, { name: 'Solar System', bodies, open () {} })
const base = '#/milky-way/solar-system'

test('each object has a unique, readable URL whose parents are all navigable', () => {
  assert.equal(solar.objects.size, 487)
  assert.equal(solar.moons.size, 10)
  assert.equal(new Set([...solar.objects.values()].map(item => item.href)).size, 487)
  for (const body of bodies) {
    const route = solar.objects.get(body)
    assert.ok(route)
    assert.equal(routes.resolve(route.href)?.body, body)
    assert.match(route.href, /^#\/[a-z0-9/-]+$/)
    for (const part of SpaceRoutes.trail(route)) assert.equal(routes.resolve(part.href), part)
    if (body.data.parent) {
      assert.ok(body.host && route.parent)
      assert.equal(route.parent, solar.moons.get(body.host))
      assert.equal(route.parent.host, body.host)
      assert.equal(route.parent.parent, solar.objects.get(body.host))
    }
  }
})

test('planet views, moon systems, individual moons and smaller bodies are distinct', () => {
  for (const [path, name] of [
    ['sun', 'Sun'], ['planets/earth', 'Earth'], ['planets/earth/moons/moon', 'Moon'],
    ['planets/jupiter/moons/europa', 'Europa'], ['planets/jupiter/moons/s-2011-j4', 'S/2011 J4'],
    ['dwarf-planets/haumea/moons/hiiaka', 'Hiʻiaka'], ['dwarf-planets/makemake/moons/mk-2', 'MK 2'],
    ['asteroids/bennu', 'Bennu'], ['comets/67p', '67P']
  ]) {
    assert.equal(routes.resolve(base + '/' + path)!.body!.data.name, name)
  }
  assert.equal(routes.resolve(base + '/planets/earth/moons')!.host!.data.name, 'Earth')
  assert.equal(routes.resolve(base + '/moons')!.group, 'Moon')
  assert.equal(routes.resolve(base + '/all-objects')!.group, 'all')
  assert.equal(routes.resolve(base + '/planets/earth/moons/europa'), null)
})

test('encoded names resolve canonically and bad input cannot select a different object', () => {
  const haumea = base + '/dwarf-planets/haumea/moons/'
  assert.equal(routes.resolve(haumea + encodeURIComponent('Hiʻiaka') + '/')!.href, haumea + 'hiiaka')
  const jupiter = base + '/planets/jupiter/moons/'
  assert.equal(routes.resolve(jupiter + encodeURIComponent('S/2011 J4'))!.href, jupiter + 's-2011-j4')
  for (const path of ['#/missing', '#/!!!', base + '/sun/%', base + '/sun/bogus', jupiter + '%E0%A4']) {
    assert.equal(routes.resolve(path), null)
  }
})

test('independent systems can reuse body names at any depth and in any catalogue order', () => {
  const tree = SpaceRoutes.create()
  const region = tree.add(tree.add(tree.root, 'Region'), 'Cluster')
  const systems = ['A', 'B'].map(name => {
    const host = { data: { name: 'One' } }
    const moon = { data: { name: 'Satellite' }, host }
    return tree.addSystem(region, { name, bodies: [moon, host], open: () => name })
  })
  for (const [i, system] of systems.entries()) {
    const route = tree.resolve(system.system.href + '/planets/one/moons/satellite')
    assert.ok(route?.open && route.parent?.parent && route.body)
    assert.equal(route.open(route, false), i ? 'B' : 'A')
    assert.equal(route.parent.parent.body, route.body.host)
    assert.equal(SpaceRoutes.trail(route)[3], system.system)
  }
})

test('ambiguous siblings require a stable id and missing parents are rejected', () => {
  const tree = SpaceRoutes.create()
  tree.add(tree.root, 'Alpha 1')
  assert.throws(() => tree.add(tree.root, 'Alpha-1'), /duplicate/)
  assert.equal(tree.add(tree.root, 'Alpha-1', { id: 'second-alpha' }).href, '#/second-alpha')
  const orphan = { data: { name: 'Satellite' }, host: { data: { name: 'Absent' } } }
  assert.throws(() => tree.addSystem(tree.root, { name: 'B', bodies: [orphan], open () {} }), /Unknown host/)
})
