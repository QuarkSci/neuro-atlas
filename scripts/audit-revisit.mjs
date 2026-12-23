#!/usr/bin/env node
/**
 * The operating room must look the same on every visit: enter, open the trauma field at each step below, leave, and do it again. The pictures of the
 * two visits are compared pixel by pixel (a stale shader program shows the atlas skull in the bone window instead of the dura).
 *
 *   NA_URL=http://localhost:3021/ node scripts/audit-revisit.mjs <out-dir>
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'revisit-out'
const url = process.env.NA_URL ?? 'http://localhost:3019/'
fs.mkdirSync(out, { recursive: true })
const STEPS = ['clips', 'duracut', 'main']
const VISITS = 3
/** Share of canvas pixels that may differ by more than 24/255 in a channel. */
const LIMIT = 0.002

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0,
  fail = 0
const check = (ok, msg) => {
  ok ? pass++ : fail++
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
}

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 240000,
  args: [
    ...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--no-sandbox',
    '--hide-scrollbars',
  ],
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1286, height: 800, deviceScaleFactor: 0.7 })
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })

  const visit = async (n) => {
    if (!(await page.evaluate(() => window.__orMode.enterOR()))) throw new Error('operating room did not open')
    await page.waitForFunction(() => window.__orMode.real()?.pial, { timeout: 60000 })
    await page.evaluate(() => [...document.querySelectorAll('.or-panel .or-chip')].find((x) => /Travma kraniotomiyasi|Trauma craniotomy/.test(x.textContent))?.click())
    await page.waitForFunction(() => window.__orMode.trauma(), { timeout: 60000 })
    await page.evaluate(() => window.__orMode.applyCamera('surgeon', false))
    await sleep(2500)
    const shots = {}
    for (const s of STEPS) {
      await page.evaluate((s) => document.querySelector(`[data-jump="${s}"]`)?.click(), s)
      await page.waitForFunction((s) => window.__orMode.trauma().step === s && !window.__orMode.trauma().view().busy, { timeout: 60000 }, s)
      await page.mouse.move(1270, 20)
      await sleep(1500)
      await page.evaluate(() => window.__scene.redraw())
      await sleep(500)
      // The middle of the canvas: no panels, no frame counter.
      shots[s] = await page.screenshot({ path: `${out}/visit${n}-${s}.png`, encoding: 'base64', clip: { x: 330, y: 80, width: 600, height: 600 } })
      fs.writeFileSync(`${out}/visit${n}-${s}.png`, Buffer.from(shots[s], 'base64'))
    }
    await page.evaluate(() => window.__orMode.exitOR())
    await sleep(1200)
    return shots
  }

  const first = await visit(1)
  for (let n = 2; n <= VISITS; n++) {
    const again = await visit(n)
    for (const s of STEPS) {
      const share = await page.evaluate(
        async (a, b) => {
          const px = async (d) => {
            const i = new Image()
            i.src = `data:image/png;base64,${d}`
            await i.decode()
            const c = document.createElement('canvas')
            c.width = i.width
            c.height = i.height
            const g = c.getContext('2d')
            g.drawImage(i, 0, 0)
            return g.getImageData(0, 0, c.width, c.height).data
          }
          const [p, q] = [await px(a), await px(b)]
          let bad = 0
          for (let i = 0; i < p.length; i += 4) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 24) bad++
          return bad / (p.length / 4)
        },
        first[s],
        again[s],
      )
      check(share <= LIMIT, `visit ${n}, step ${s}: ${(share * 100).toFixed(2)} % of pixels differ from the first visit`)
    }
  }
} catch (e) {
  fail++
  console.error('✗', e)
} finally {
  await browser.close()
}
console.log(`${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
