import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createIndex, type Entry } from '../src/search.ts'

const sample: Entry[] = [
  ['Titania', 'Moon', '#/titania', '', 'Uranus', null],
  ['Titan', 'Moon', '#/titan', '', 'Saturn', null],
  ['Andromeda', 'Galaxy', '#/andromeda', 'M31|NGC 224', 'Local Group', 2537000],
  ['Jupiter', 'Planet', '#/jupiter', 'Jove', 'Solar System', null],
  ['Sagittarius A*', 'Black hole', '#/sgr', 'Sgr A*', 'Milky Way', 26000]
]
const index = createIndex()
index.append(sample)
function find (text: string, kind = '', limit = 10) {
  return index.find({ id: 4, text, kind, limit })
}
test('exact name wins over prefix even if added later', () => {
  const result = find('titán', '', 1)
  assert.equal(result.hits[0][0], 'Titan')
  assert.equal(result.matches, 2)
  assert.equal(result.id, 4)
})
test('catalogue names, aliases and designations ignore punctuation and case', () => {
  for (const value of ['NGC224', 'M 31', 'Andromeda']) assert.equal(find(value).hits[0][2], '#/andromeda')
  assert.equal(find('sgr a*').hits[0][2], '#/sgr')
  assert.equal(find('m32').matches, 0)
})
test('one-edit typo suggestions preserve object types', () => {
  for (const name of ['Jupitr', 'Juipter', 'Jupeter', 'Jupitter']) assert.equal(find(name).hits[0][0], 'Jupiter')
  assert.equal(find('Jupitr', 'Moon').matches, 0)
  assert.equal(find('', 'Moon').matches, 2)
})
test('a later shard extends results and labels without dropping the first one', () => {
  const stages = createIndex()
  stages.append(sample.slice(0, 1))
  stages.append(sample.slice(1))
  assert.equal(stages.labels.get('Moon'), 2)
  assert.equal(stages.find({ id: 1, text: '', limit: 2, kind: '' }).total, sample.length)
})
