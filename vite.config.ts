import { defineConfig, type UserConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { splitEphemeris } from './tools/ephemeris-pages.ts'

export default defineConfig(async (): Promise<UserConfig> => {
  const pages = splitEphemeris(await readFile('textures/de440.bin'))
  await mkdir('.generated', { recursive: true })
  await Promise.all(pages.map((bytes, index) => writeFile('.generated/de440-' + index + '.bin', bytes)))
  // Deliver large, immutable datasets as cacheable JSON instead of executable
  // scripts. Preserve catalogue provenance, including embedded license notices.
  const datasets = ['black-holes', 'exoplanets', 'stellar-surveys', 'virgo-catalog', 'cosmic-catalog', 'survey-catalog']
  await Promise.all(datasets.map(async name => {
    const path = resolve('src/catalogues/' + name + '.js')
    const source = await readFile(path, 'utf8')
    const fields = await import(pathToFileURL(path).href)
    const notes = source.slice(0, source.indexOf('const ')).trim()
    await writeFile('.generated/' + name + '.json', JSON.stringify({ notes, ...fields }))
  }))
  return {
    base: './',
    publicDir: false,
    plugins: [react(), {
      name: 'space-textures',
      apply: 'build' as const,
      async writeBundle ({ dir = 'dist' }) {
        await cp('textures', dir + '/textures', {
          recursive: true, dereference: true, filter: file => !file.endsWith('de440.bin')
        })
      }
    }]
  }
})
