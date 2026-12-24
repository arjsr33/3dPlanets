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
