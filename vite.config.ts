import { partition, skyPreview } from './tools/survey-build.ts'
import { first, span } from './src/position-cache.ts'
import type { SloanData } from './src/datasets.ts'
import { createHash } from 'node:crypto'
import { defineConfig, transformWithOxc, type UserConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { tsImport } from 'tsx/esm/api'
import { splitEphemeris } from './tools/ephemeris-pages.ts'

export default defineConfig(async (): Promise<UserConfig> => {
  const { buildIndex } = await tsImport(resolve('tools/search-build.ts'), import.meta.url)
  const [nearby, deep] = buildIndex()
  await mkdir('.generated/search', { recursive: true })
  await Promise.all([writeFile('.generated/search/nearby.json', JSON.stringify(nearby)),
    writeFile('.generated/search/deep.json', JSON.stringify(deep))])
  const pages = splitEphemeris(await readFile('textures/de440.bin'))
  await mkdir('.generated', { recursive: true })
  await Promise.all(pages.map((bytes, index) => writeFile('.generated/de440-' + index + '.bin', bytes)))
  // Deliver large, immutable datasets as cacheable JSON instead of executable
  // scripts. Preserve catalogue provenance, including embedded license notices.
  const datasets = ['black-holes', 'exoplanets', 'stellar-surveys', 'virgo-catalog', 'cosmic-catalog', 'survey-catalog']
  await Promise.all(datasets.map(async name => {
    const path = resolve('src/catalogues/' + name + '.ts')
    const source = await readFile(path, 'utf8')
    const fields = await tsImport(path, import.meta.url)
    if (name === 'survey-catalog') {
      const survey: SloanData = fields.SurveyCatalog
      const bytes = await readFile('textures/survey.bin')
      const n = survey.filaments.reduce((count, row) => count + row[3], 0)
      const { base, blocks, tiles } = partition(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2), n, survey.galaxies)
      const path = '.generated/sloan/'
      await mkdir(path, { recursive: true })
      await Promise.all([
        writeFile(path + 'base.bin', base),
        writeFile(path + 'index.json', JSON.stringify(tiles)),
        ...blocks.map((block, i) => writeFile(path + 'tile-' + i + '.bin', block)),
        writeFile('.generated/sky-preview.bin', skyPreview(await readFile('textures/planck-smica.bin')))
      ])
    }
    const notes = source.slice(0, source.indexOf('const ')).trim()
    await writeFile('.generated/' + name + '.json', JSON.stringify({ notes, ...fields }))
  }))
  return {
    base: './',
    publicDir: 'public',
    plugins: [react(), {
      name: 'space-textures',
      apply: 'build' as const,
      transformIndexHtml (_, { bundle }) {
        const files = Object.keys(bundle || {})
        const day = Date.now() / 86400000 + 2440587.5
        const page = Math.floor((day - first) / span)
        const positions = files.find(file => file.startsWith('assets/de440-' + page + '-'))
        const font = files.find(file => file.endsWith('.woff2'))
        const preload = (href: string, as: string) => ({
          tag: 'link', attrs: { rel: 'preload', as, href: './' + href, crossorigin: 'anonymous' }
        })
        // Overlap the first orbit table and interface font with JS execution.
        // The runtime independently chooses the correct page at every epoch.
        return [
          ...(positions ? [preload(positions, 'fetch')] : []),
          ...(font ? [preload(font, 'font')] : []),
          ...['sun', 'earth', 'jupiter', 'saturn'].map(name => preload('textures/preview/' + name + '.webp', 'image'))
        ]
      },
      async writeBundle ({ dir = 'dist' }, bundle) {
        const { staticPages } = await tsImport(resolve('tools/static-pages.tsx'), import.meta.url)
        await staticPages(dir)
        const notices = await Promise.all(['react', 'react-dom', 'scheduler', 'three'].map(async name =>
          name + '\n' + await readFile('node_modules/' + name + '/LICENSE', 'utf8')))
        notices.push(await readFile('LICENSE', 'utf8'), await readFile('ATTRIBUTION.md', 'utf8'))
        await writeFile(dir + '/notices.txt', notices.join('\n\n'))
        await cp('textures', dir + '/textures', {
          recursive: true, dereference: true, filter: file => !file.endsWith('de440.bin') && !file.endsWith('survey.bin')
        })
        // Hash the actual unversioned textures as well as the content-addressed
        // catalogues. An application-only update can keep prior exploration data.
        const digest = createHash('sha256')
        for (const file of Object.keys(bundle).sort()) {
          if (/\.(bin|json)$/.test(file)) digest.update(file)
        }
        const root = dir + '/textures/'
        for (const file of (await readdir(root, { recursive: true })).sort()) {
          if (!/\.(bin|webp|png|jpg)$/.test(file)) continue
          digest.update(file).update(await readFile(root + file))
        }
        const shell = ['index.html', 'manifest.webmanifest', 'cosmos.svg', 'cosmos-192.png', 'cosmos-512.png',
          ...Object.keys(bundle).filter(f => /\.(js|css|woff2)$/.test(f))]
        digest.update(JSON.stringify(shell)).update(process.env.GITHUB_SHA || 'local')
        const filename = 'tools/cache-worker.ts'
        const { code } = await transformWithOxc(await readFile(filename, 'utf8'), filename)
        await writeFile(dir + '/space-cache.js', 'const revision = "' + digest.digest('hex') + '"\nconst shell = ' + JSON.stringify(shell) + '\n' + code)
      }
    }]
  }
})
