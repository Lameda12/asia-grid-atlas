// Headless smoke test: loads the built site, records console errors, the bytes
// transferred before map tiles (budget: 500 KB), and saves screenshots.
//   node scripts/smoke.mjs http://localhost:4173/asia-grid-atlas/ [outdir]
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'

const url = process.argv[2] ?? 'http://localhost:4173/asia-grid-atlas/'
const out = process.argv[3] ?? 'docs/img/smoke'
mkdirSync(out, { recursive: true })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []
let shellBytes = 0
let tileBytes = 0

async function run(name, path, viewport, after) {
  const page = await browser.newPage()
  await page.setViewport(viewport)
  const cdp = await page.createCDPSession()
  await cdp.send('Network.enable')
  const urls = new Map()
  cdp.on('Network.responseReceived', (e) => urls.set(e.requestId, e.response.url))
  cdp.on('Network.loadingFinished', (e) => {
    const u = urls.get(e.requestId) ?? ''
    // "Map tiles" = basemap tiles/glyphs/sprites + our PMTiles range requests.
    if (/openfreemap|\.pmtiles|\/fonts\/|sprites?\//.test(u)) tileBytes += e.encodedDataLength
    else if (name === 'desktop') shellBytes += e.encodedDataLength
  })
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${name}] ${m.text()}`))
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`))
  await page.goto(url + path, { waitUntil: 'networkidle0', timeout: 90000 })
  await new Promise((r) => setTimeout(r, 2500))
  if (after) await after(page)
  await page.screenshot({ path: `${out}/${name}.png` })
  await page.close()
}

await run('desktop', '', { width: 1440, height: 900 })
await run('thailand', '?cc=TH', { width: 1440, height: 900 })
await run('detail', '#view=10.50/13.750/100.550', { width: 1440, height: 900 }, async (p) => {
  await p.mouse.click(900, 450)
  await new Promise((r) => setTimeout(r, 500))
})
await run('mobile', '?cc=VN', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
await browser.close()

console.log(`first load (non-tile) transferred: ${(shellBytes / 1024).toFixed(0)} KB (budget 500 KB)`)
console.log(`tile bytes (all runs): ${(tileBytes / 1024).toFixed(0)} KB`)
console.log(errors.length ? `console errors:\n  ${errors.join('\n  ')}` : 'console errors: none')
process.exit(errors.length || shellBytes > 500 * 1024 ? 1 : 0)
