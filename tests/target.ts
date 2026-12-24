import assert from 'node:assert/strict'
import type { Routes } from '../src/routes.ts'
import type { AtlasNode } from '../src/atlas.ts'

export function targetAt (map: Routes, href: string) {
  const target = map.resolve(href)?.target
  assert.ok(target && typeof target === 'object' && 'name' in target, href)
  return target as AtlasNode
}
