/** Run after npm ci && npm run build. No changes to the game or dist/. */
import { chromium } from 'playwright'
import { build } from 'vite'
import { fileURLToPath } from 'node:url'

const local = file => fileURLToPath(new URL('../' + file, import.meta.url))
const origin = 'https://barovia.invalid'
const config = { ids: [2, 7, 8, 0], batch: 8, rounds: 8 }
const [bundle] = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: { write: false, lib: { entry: local('tools/bench-webgpu-scene.mjs'), formats: ['es'] } }
})
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: true, args: ['--enable-gpu', '--disable-software-rasterizer']
})
try {
  console.log({ chrome: browser.version(), ...config })
  const errors = []
  async function open(path, width) {
    const page = await browser.newPage({ viewport: { width, height: width * 9 / 16 } })
    page.on('pageerror', e => { errors.push(e); console.error(e) })
    page.on('console', m => {
      if (m.type() === 'error') errors.push(new Error(m.text()))
      if (m.type() !== 'debug') console.log(m.text())
    })
    await page.route('**/*', route => {
      const url = new URL(route.request().url()), name = url.pathname.substring(1)
      if (url.origin !== origin) return route.abort()
      if (!name) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body>' })
      if (name === 'Barovia.html') return route.fulfill({ path: local('dist/Barovia.html') })
      if (/^[\w/-]+\.(?:webp|jpg)$/.test(name)) return route.fulfill({ path: local('public/' + name) })
      return route.abort()
    })
    await page.goto(origin + path)
    return page
  }
  const test = await open('/', 1920)
  await test.addScriptTag({ type: 'module', content: bundle.output[0].code })
  await test.waitForFunction(() => window.compare !== undefined)
  const rows = await test.evaluate(config => window.compare(config), config)
  await test.close()
  // Separate control. Production WebGL2 only. No JPEG compression or network.
  for (const width of [1920, 960]) {
    const page = await open('/Barovia.html?record=1&route=13&quality=2', width)
    await page.waitForFunction(() => window.studio !== undefined, null, { timeout: 90000 })
    rows.push(...await page.evaluate(({ ids, batch, rounds }) => {
      const gl = document.querySelector('#world').getContext('webgl2')
      const pixel = new Uint8Array(4)
      return ids.map(id => {
        const { t } = studio.stops.find(s => s.id === id)
        function run() {
          const start = performance.now()
          for (let i = 0; i < batch; ++i) {
            studio.render(t)
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
          }
          if (gl.isContextLost() || gl.getError()) throw new Error('Production WebGL2 render failed')
          return (performance.now() - start) / batch
        }
        run()
        const samples = Array.from({ length: rounds }, run)
        const { calls, tris, width } = studio.report
        return { id, t, mode: 'production GL', width, calls, tris, samples }
      })
    }, config))
    await page.close()
  }
  if (errors.length) throw errors[0]
  for (const row of rows) {
    const sorted = row.samples.slice().sort((a, b) => a - b)
    const mid = sorted.length / 2
    row.median = (sorted[mid - 1] + sorted[mid]) / 2
  }
  console.table(rows.map(({ samples, ...row }) => row))
  console.log(JSON.stringify(rows))
} finally {
  await browser.close()
}
