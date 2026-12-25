import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { Texture, TextureLoader } from 'three'
import { Appearance } from '../src/appearance.ts'
import { Surfaces } from '../src/surfaces.ts'

test('distant Sun and Earth use small maps and promote each layer once without blank frames', t => {
  const requests: string[] = []
  const complete: (() => void)[] = []
  t.mock.method(TextureLoader.prototype, 'load', (file: string, ready?: (map: Texture) => void) => {
    const texture = new Texture()
    texture.name = file
    requests.push(file)
    if (ready) complete.push(() => ready(texture))
    return texture
  })
  const sun = Surfaces.createSun()
  const earth = Surfaces.create(Appearance.apply({
    name: 'Earth', displayRadius: 1, equatorial: 6378, polar: 6357, obliquity: 23.44,
    info: { diameter: '12,742 km', facts: '' }
  }))
  const layers = [sun.material.uniforms.disk, earth.material.uniforms.clouds, earth.material.uniforms.night]
  const maps = ['sun.webp', 'earth_clouds.webp', 'earth_nightmap.webp']
  const previews = maps.map(name => 'textures/preview/' + name)
  const original = maps.map(name => 'textures/' + name)
  const bytes = (file: string) => statSync(new URL('../' + file, import.meta.url)).size
  assert.ok(previews.reduce((total, path) => total + bytes(path), 0) < 80000)
  assert.ok(original.every((path, i) => bytes(path) > bytes(previews[i])))

  function approach (radius: number) {
    Surfaces.refineSun(sun.material.uniforms, radius)
    Surfaces.refine(earth, radius)
  }
  Surfaces.prepare(earth)
  approach(20)
  assert.deepEqual(requests, [...previews, 'textures/preview/earth.webp'])
  approach(100)
  approach(120)
  assert.deepEqual(layers.map(layer => layer.value.name), previews)
  complete.forEach(finish => finish())
  approach(150)
  assert.deepEqual(layers.map(layer => layer.value.name), original)
  assert.deepEqual(requests, [...previews, 'textures/preview/earth.webp', ...original])
})

test('zoom retains the preview and reuses the approaching map at inspection', t => {
  const requests: string[] = []
  let finish: () => void = () => assert.fail('no full map')
  t.mock.method(TextureLoader.prototype, 'load', (file: string, ready?: (map: Texture) => void) => {
    const texture = new Texture()
    texture.name = file
    requests.push(file)
    if (ready) finish = () => ready(texture)
    return texture
  })
  const planet = Surfaces.create(Appearance.apply({
    name: 'Mars', displayRadius: 1, equatorial: 3396, polar: 3376, obliquity: 25,
    info: { diameter: '6,792 km', facts: '' }
  }))
  Surfaces.prepare(planet)
  const layer = planet.material.uniforms.surface
  const preview = layer.value
  Surfaces.approach(planet)
  Surfaces.approach(planet)
  Surfaces.inspect(planet)
  assert.equal(layer.value, preview)
  finish()
  assert.equal(layer.value.name, 'textures/mars.webp')
  assert.deepEqual(requests, ['textures/preview/mars.webp', 'textures/mars.webp'])
  Surfaces.inspect(null)
  assert.equal(layer.value, preview)
  Surfaces.approach(planet)
  Surfaces.approach()
  finish()
  assert.equal(layer.value, preview)
})
