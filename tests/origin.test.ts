import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createOrigin } from '../tools/server.ts'

test('self-hosted entry bundles only the opening slice and supports HTTP revalidation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'space-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const assets = join(dir, 'assets')
  await mkdir(assets)
  await writeFile(join(dir, 'index.html'), '<head></head>')
  await writeFile(join(assets, 'index-test.json'), JSON.stringify([0, 1, 0].map(band => ({ band, count: 1 }))))
  await writeFile(join(assets, 'tile-0-one.bin'), '123456')
  await writeFile(join(assets, 'tile-2-two.bin'), 'abcdef')
  const server = await createOrigin(dir)
  server.listen(0, '127.0.0.1')
  t.after(() => { server.close() })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const root = 'http://127.0.0.1:' + address.port + '/'
  const html = await (await fetch(root)).text()
  const path = html.match(/content="(.+?)"/)?.[1]
  assert.ok(path?.startsWith('./api/entry-'))
  const api = new URL(path!, root)
  const headers = { 'accept-encoding': 'gzip' }
  const result = await Promise.all([fetch(api, { headers }), fetch(api, { headers })])
  for (const response of result) {
    assert.equal(response.headers.get('content-encoding'), 'gzip')
    assert.match(response.headers.get('cache-control')!, /immutable/)
    assert.equal(await response.text(), '123456abcdef')
  }
  const tag = result[0].headers.get('etag')!
  assert.equal((await fetch(api, { headers: { ...headers, 'if-none-match': tag } })).status, 304)
  const raw = await fetch(api, { method: 'HEAD', headers: { 'accept-encoding': 'gzip;q=0' } })
  assert.equal(raw.headers.get('content-length'), '12')
  assert.notEqual(raw.headers.get('etag'), tag)
  assert.equal((await fetch(root + 'unknown')).status, 404)
  assert.equal((await fetch(api, { method: 'POST' })).status, 405)
})
