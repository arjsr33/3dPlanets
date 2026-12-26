import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

const read = path => readFileSync('dist/' + path, 'utf8')
const assets = readdirSync('dist/assets')
const html = read('index.html')
const cache = read('space-cache.js')
const shell = JSON.parse(cache.match(/^const shell = (.+)$/m)[1])
for (const file of shell) assert.ok(read(file).length > 0, file)
const projectEmails = ['contact', 'privacy', 'security']
const contacts = { privacy: ['privacy'], about: projectEmails, contribute: projectEmails, accessibility: ['contact'] }
for (const [section, recipients] of Object.entries(contacts)) {
  const page = read(section + '/index.html')
  assert.match(page, /<title>[^<]+Cosmos3D<\/title>/)
  assert.match(page, /<h1>/)
  for (const recipient of recipients) {
    const address = recipient + '@cosmos3d.org'
    const link = `<a href="mailto:${address}">${address}</a>`
    assert.ok(page.includes(`<!--email_off-->${link}<!--/email_off-->`), `${section} should link to ${address} without JavaScript`)
  }
  assert.ok(read('sitemap.xml').includes('/' + section + '/'))
}
const script = html.match(/src="\.\/(assets\/index-[^"]+\.js)"/)[1]
const bytes = gzipSync(read(script)).length
assert.ok(bytes < 310 * 1024, 'Inspect startup JS growth before raising the budget')
const paths = new Set()
const names = new Set()
for (const shard of ['nearby', 'deep']) {
  const file = 'assets/' + assets.find(f => f.startsWith(shard + '-') && f.endsWith('.json'))
  assert.ok(!shell.includes(file) && !html.includes(file), 'Search data must load on demand')
  const data = read(file)
  assert.ok(gzipSync(data).length < 2500000, 'Review search transfer size')
  for (const [name, kind, href] of JSON.parse(data)) {
    assert.ok(name && kind && href.startsWith('#/') && !paths.has(href), href)
    paths.add(href)
    names.add(name)
  }
}
for (const name of ['Earth', 'Titan', 'Andromeda', 'Sagittarius A*', 'Cosmic microwave background']) assert.ok(names.has(name), name)
console.log(paths.size, 'distinct destinations,', bytes, 'gzip bytes in entry JavaScript')
