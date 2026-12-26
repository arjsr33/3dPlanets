import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import type { Tile } from '../src/survey-tiles.ts'

const compress = promisify(gzip)
const contentTypes: Record<string, string> = {
  '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.txt': 'text/plain',
  '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css',
  '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg'
}

const digest = (body: Buffer) => createHash('sha256').update(body).digest('hex').slice(0, 32)

// Self-hosted origin. All dynamic work is bounded by the published files,
// never the number of cameras. The same dist/ also runs on a static host.
export async function createOrigin (dir: string) {
  const files = new Map<string, () => Promise<Buffer>>()
  for (const file of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue
    const path = join(file.parentPath, file.name)
    const name = path.slice(dir.length + 1).replaceAll('\\', '/')
    files.set(name, () => readFile(path))
  }
  const names = [...files.keys()]
  const index = names.find(f => /^assets\/index-.*\.json$/.test(f))
  if (!index) throw Error('Build the survey first with npm run build')
  const tiles: Tile[] = JSON.parse((await files.get(index)!()).toString())
  // A fixed, cacheable response for the most common slice. No user
  // coordinates or per-frame requests have to leave the browser.
  const blocks = await Promise.all(tiles.map(async (tile, i) => {
    if (tile.band) return Buffer.alloc(0)
    const name = names.find(f => f.startsWith('assets/tile-' + i + '-'))
    if (!name) throw Error('Missing survey tile ' + i)
    const block = await files.get(name)!()
    if (block.length !== tile.count * 6) throw Error('Invalid survey tile ' + i)
    return block
  }))
  const entry = Buffer.concat(blocks)
  const api = 'api/entry-' + digest(entry) + '.bin'
  files.set(api, async () => entry)
  const html = (await files.get('index.html')!()).toString()
  files.set('index.html', async () => Buffer.from(html.replace('</head>',
    '<meta name="space-entry" content="./' + api + '"></head>')))

  async function prepare (file: string, zip: boolean) {
    const raw = await files.get(file)!()
    const body = zip ? await compress(raw) : raw
    return { body, tag: '"' + digest(body) + '"' }
  }
  const responses = new Map<string, ReturnType<typeof prepare>>()
  return createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    let file: string
    try {
      file = decodeURIComponent(new URL(req.url!, 'http://localhost').pathname).slice(1) || 'index.html'
      if (file.endsWith("/")) file += "index.html"
    } catch {
      res.writeHead(400).end()
      return
    }
    if (!files.has(file)) {
      res.writeHead(404).end()
      return
    }
    const type = extname(file)
    const zip = /\.(js|json|bin|css|html)$/.test(file) &&
      (req.headers['accept-encoding'] || '').split(',').some(e => /^gzip(?:\s*;\s*q=(?!0(?:\.0*)?$)[0-9.]+)?$/i.test(e.trim()))
    const key = (zip ? 'gzip:' : 'raw:') + file
    try {
      if (!responses.has(key)) responses.set(key, prepare(file, zip))
      const { body, tag } = await responses.get(key)!
      const stable = file.startsWith('assets/') || file === api
      // The sidebar and Three.js share previews. Allow browser reuse
      // without another round trip when the second consumer mounts.
      const policy = file.startsWith('textures/') ? 'public,max-age=600' : 'no-cache'
      res.setHeader('Cache-Control', stable ? 'public,max-age=31536000,immutable' : policy)
      res.setHeader('ETag', tag)
      res.setHeader('Vary', 'Accept-Encoding')
      if (req.headers['if-none-match'] === tag) {
        res.writeHead(304).end()
        return
      }
      res.setHeader('Content-Type', contentTypes[type] || 'application/octet-stream')
      if (zip) res.setHeader('Content-Encoding', 'gzip')
      res.setHeader('Content-Length', body.byteLength)
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch {
      responses.delete(key)
      res.writeHead(500).end()
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000)
  const origin = await createOrigin(join(process.cwd(), 'dist'))
  origin.listen(port, process.env.HOST || '127.0.0.1', () => console.log('Cosmos3D listening on port ' + port))
}
