import React from "react"
import { renderToStaticMarkup } from 'react-dom/server'
import { Article, sections, type Section } from '../src/pages.tsx'
import { mkdir, writeFile } from 'node:fs/promises'

export async function staticPages (dir: string) {
  const base = 'https://cosmos3d.org/'
  const paths = [base]
  for (const [key, title] of Object.entries(sections)) {
    const url = base + key + '/'
    paths.push(url)
    const page = renderToStaticMarkup(<html lang="en">
      <head><meta charSet="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{title.endsWith('Cosmos3D') ? title : title + ' · Cosmos3D'}</title><link rel="canonical" href={url} />
        <style>{'body{background:#10182b;color:#eaf3ff;font:1.06rem/1.65 system-ui;max-width:42rem;margin:3rem auto;padding:0 1.5rem}a{color:#93dbff;overflow-wrap:anywhere}h3,dt{font-weight:bold;color:#c3e5ff}dd{margin:0 0 1em}'}</style>
      </head><body><main><a href="../">Explore Cosmos3D</a><h1>{title}</h1>
        <Article section={key as Section} /></main></body></html>)
    await mkdir(dir + '/' + key, { recursive: true })
    const html = page
      .replaceAll('href="./', 'href="../')
      .replace(/href="#\/([a-z]+)"/g, 'href="../$1/"')
      // Keep public contact links usable without Cloudflare's JavaScript decoder.
      .replace(/<a href="mailto:[^"]+@cosmos3d\.org">[^<]+<\/a>/g, '<!--email_off-->$&<!--/email_off-->')
    await writeFile(dir + '/' + key + '/index.html', '<!doctype html>' + html)
  }
  await writeFile(dir + '/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    paths.map(url => '<url><loc>' + url + '</loc></url>').join('') + '</urlset>')
}
