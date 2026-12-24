const { test } = require('node:test')
const assert = require('node:assert/strict')
const Placement = require('../placement')
const sky = require('../stellar')
const routes = require('../routes')
const orbit = require('../orbits')
const catalog = require('../catalog')
const cosmic = require('../cosmic')
const virgo = require('../virgo')

function validate (report) {
  assert.ok(report.method && report.notes.length && report.sources.length)
  for (const [label, href] of report.sources) {
    assert.ok(label && href && href.startsWith('https://'), label)
  }
  assert.doesNotMatch(JSON.stringify(report), /undefined|NaN|Infinity/)
}

test('every Solar System member has a source, a frame and a physical position independent of compact mode', () => {
  const epoch = Date.UTC(2026, 11, 20)
  validate(Placement.overview())
  validate(Placement.solar({ data: { name: 'Sun' } }, epoch))
  const model = { data: { name: 'Earth' }, orbit: orbit.atDate('Earth', epoch), days: 0 }
  assert.match(Placement.solar(model, epoch).notes.join(' '), /barycenter/)
  let count = 0
  for (const data of catalog) {
    const body = { data, orbit: orbit.fromElements(data.elements, epoch), days: 1.25 }
    const result = Placement.solar(body, epoch, false)
    validate(result)
    const compact = Placement.solar(body, epoch, true)
    assert.deepEqual(result.rows, compact.rows)
    assert.match(Object.fromEntries(result.rows)['Model XYZ'], data.parent ? /km$/ : /AU$/)
    if (result.sources[0][1].endsWith('/sats/elem/')) count++
  }
  assert.equal(count, 460)
  const ring = catalog.find(r => r.name === 'S/2009 S1').elements
  assert.ok(Math.abs(4 * Math.PI ** 2 * ring.a ** 3 / (ring.period * 86400) ** 2 - 37931206.23) < .001)
})

test('exoplanet reports disclose synthetic geometry for every archive planet', () => {
  validate(Placement.system())
  for (const host of sky.catalogue(require('../exoplanets'))) {
    validate(Placement.system(host, host))
    for (const planet of host.worlds) {
      const info = Placement.system(host, planet)
      validate(info)
      assert.equal(info.method, 'Illustrative orbit')
      assert.equal(!!Object.fromEntries(info.rows)['Estimated value'], !!planet.estimated)
    }
  }
})

test('black-hole depth can be reproduced from the displayed donors and angular weights', () => {
  const holes = require('../beyond')(require('../black-holes'), sky)
  let estimated = 0
  for (const b of holes) {
    const info = Placement.cosmos('record', b)
    validate(info)
    if (!b.position) assert.equal(info.method, 'Unplaced')
    if (!b.contributors) continue
    estimated++
    assert.equal(info.method, 'Estimated depth')
    assert.equal(b.contributors.length, 5)
    let distance = 0, sum = 0
    for (const { name, pc, angle } of b.contributors) {
      const donor = holes.find(h => h.name === name)
      assert.equal(donor.pc, pc)
      assert.ok(!donor.contributors)
      const weight = 1 / Math.sqrt(angle * angle + .25)
      distance += weight * pc
      sum += weight
    }
    assert.equal(Math.round(distance / sum), b.pc)
  }
  assert.ok(estimated > 0)
})

test('nearby galaxy, survey and cosmic web positions disclose their depth models', () => {
  const map = routes.create()
  const members = require('../local-group').members(sky)
  const local = map.add(map.root, 'Local Group')
  for (const g of members) g.route = map.add(local, g.name)
  require('../distant-stars')(members, map, () => {}, require('../stellar-surveys'))
  for (const g of members.slice(1)) {
    validate(Placement.cosmos('photo', g))
    for (const star of g.stars) validate(Placement.cosmos('stellar', star))
  }
  const atlas = virgo.build(require('../virgo-catalog'), sky, map, () => {})
  for (const g of atlas.galaxies) {
    const info = Placement.cosmos('photo', g)
    validate(info)
    assert.equal(info.method, 'Group distance')
    assert.equal(parseFloat(Object.fromEntries(info.rows)['Map distance']), Number(g.region.distance.toPrecision(7)))
  }
  const web = cosmic.build(require('../cosmic-catalog'), sky, virgo, map, () => {})
  for (const basin of web.basins) {
    validate(Placement.cosmos('web', basin))
    basin.route.expand()
    validate(Placement.cosmos('cluster', basin.groups[0]))
  }
  const survey = require('../survey').build(require('../survey-catalog'), sky, map, () => {}, cosmic.unit)
  survey.route.expand()
  for (const item of [survey, survey.clusters[0], survey.voids[0], survey.filaments[0]]) validate(Placement.cosmos('web', item))
  const { globe, sky: cmb } = require('../horizon').build(map, () => {}, [0, 0, 26000])
  for (const item of [globe, cmb]) validate(Placement.cosmos('horizon', item))
})
