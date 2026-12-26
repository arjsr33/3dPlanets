import { chromium } from 'playwright'
import { preview } from 'vite'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } })
const url = server.resolvedUrls.local[0]
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(60000)
  async function audit (label) {
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    const result = await page.evaluate(async () => {
      const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      return { passes: r.passes.length, review: r.incomplete.map(v => v.id),
        violations: r.violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)]) }
    })
    console.log(label, result)
    assert.deepEqual(result.violations, [])
  }
  const opened = Date.now()
  await page.goto(url)
  await page.locator('#loadingScreen').waitFor({ state: 'hidden' })
  console.log('Local launch including splash, ms', Date.now() - opened)
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => /assets\/(nearby|deep)-/.test(r.name))), false)
  await audit('Explorer')
  const choose = async (query, expected, inspect = false) => {
    await page.locator('#find-space').click()
    const input = page.locator('#universal-query')
    const start = Date.now()
    await input.fill(query)
    const option = page.locator('#sky-option-0')
    await option.locator('strong').filter({ hasText: expected }).waitFor()
    console.log(query, 'result ready, ms', Date.now() - start)
    if (inspect) await audit('Finder')
    const href = await option.getAttribute('href')
    await input.press('Enter')
    await page.waitForURL(url + href)
    assert.match(await page.title(), expected)
  }
  await choose('Jupitr', /Jupiter/, true)
  await choose('Titan', /Titan/)
  await page.getByRole('link', { name: 'Privacy', exact: true }).click()
  await page.locator('dialog[open] #page-title').waitFor()
  const privacyEmail = page.getByRole('link', { name: 'privacy@cosmos3d.org', exact: true })
  assert.equal(await privacyEmail.getAttribute('href'), 'mailto:privacy@cosmos3d.org')
  await audit('Privacy')
  await page.keyboard.press('Escape')
  await page.waitForURL('**/moons/titan')
  await page.waitForFunction(() => document.title.startsWith('Titan'))
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.goto(url + '?mode=text')
  await page.keyboard.press('/')
  await page.locator('#universal-query').fill('M31')
  await page.locator('#sky-option-0 strong').filter({ hasText: 'Andromeda' }).waitFor()
  await page.locator('#universal-query').press('Enter')
  await page.getByRole('heading', { name: 'Andromeda' }).waitFor()
  await audit('Text catalogue')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.context().setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('#find-space').click()
  await page.locator('#universal-query').fill('Titan')
  await page.locator('#sky-option-0 strong').filter({ hasText: /^Titan$/ }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Keyboard, mobile, route restoration and offline catalogue passed')
} finally {
  await browser?.close()
  await server.close()
}
