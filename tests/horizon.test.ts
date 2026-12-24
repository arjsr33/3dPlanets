import { Vector3 } from 'three'
import { targetAt } from './target.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { SpaceRoutes } from '../src/routes.ts'
import { Horizon } from '../src/horizon.ts'

const routes = SpaceRoutes
const sky = Horizon
const read = (name: string) => fs.readFileSync(path.join(import.meta.dirname, '..', 'textures', name))
const rad = Math.PI / 180

test('the outer routes share a center with separate particle and photon horizons', () => {
  const map = routes.create()
  const { globe, sky: cmb } = sky.build(map, () => {}, new Vector3(0, 0, 26000))
  assert.equal(targetAt(map, '#/observable-universe'), globe)
  assert.equal(targetAt(map, '#/observable-universe/cosmic-microwave-background'), cmb)
  assert.equal(cmb.view.center, globe.view.center)
  assert.ok(sky.surface < sky.radius)
  assert.ok(Math.abs(2 * sky.radius / 1e9 - 92.4) < .01)
})

test('inverse Mollweide keeps north up and increasing longitude to the left', () => {
  const camera = { yaw: 0, tilt: Math.PI / 2, skyZoom: 1 }
  const at = (x: number, y: number) => sky.locate(camera, x, y, 1000, 800)
  assert.ok(Math.abs(at(270, 400)!.yaw - Math.PI / 2) < 1e-10)
  assert.ok(at(500, 180)!.tilt < .5)
  assert.equal(at(100, 200), undefined)
  Object.assign(camera, { yaw: 209 * rad, tilt: 147 * rad, skyZoom: 6 })
  assert.ok(Math.abs(at(500, 400)!.tilt - camera.tilt) < 1e-10)
  assert.equal(at(500, 400)!.yaw, camera.yaw)
})

test('Planck SMICA grid tracks original HEALPix readings to resampling precision', () => {
  const pixels = read('planck-smica.bin')
  assert.equal(pixels.length, sky.width * sky.height)
  const probe = (l: number, b: number) => sky.sample(pixels, l * rad, (90 - b) * rad)
  for (const [l, b, reference] of [[209, -57, -253.8], [0, 0, -24.49], [300, 50, 94.16], [10, 65, 239.57]]) {
    assert.ok(Math.abs(probe(l, b) - reference) < 8)
    assert.equal(probe(l, b), probe(l - 360, b))
  }
  assert.equal(probe(90, 0), -381)
})

test('DR16Q triples in comoving Mly lie inside the last-scattering radius', () => {
  const buf = read('dr16q.bin')
  assert.equal(buf.length, 6 * sky.quasars)
  let far = 0
  for (let i = 0; i < buf.length; i += 6) {
    const radius = Math.hypot(buf.readInt16LE(i), buf.readInt16LE(i + 2), buf.readInt16LE(i + 4))
    assert.ok(radius > 0 && radius * 1e6 < sky.surface)
    far = Math.max(far, radius)
  }
  assert.ok(Math.abs(far - 28752.29) < 1)
})
