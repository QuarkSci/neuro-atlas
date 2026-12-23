#!/usr/bin/env node
/**
 * RL-D1 local, layer-by-layer exposure, headless: three operations (Kocher burr hole, frontal and pterional craniotomy), six stages each,
 * in the surgeon and microscope views. Also prints the panel numbers and the checks that nothing outside the planned window opens.
 *
 *   NA_URL=http://localhost:3024/ node scripts/shot-exposure.mjs <out-dir> [--only kocher|frontal|pterional] [--view surgeon|microscope] [--w 900 --h 560]
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const args = process.argv.slice(2)
const out = args[0] && !args[0].startsWith('--') ? args[0] : 'exposure-out'
const opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d)
const only = opt('only', null)
const viewsWanted = opt('view', null)
const panel = args.includes('--panel')
const W = +opt('w', 900),
  H = +opt('h', 560)
const url = process.env.NA_URL ?? 'http://localhost:3019/'
fs.mkdirSync(out, { recursive: true })

const STAGES = {
  kocher: [
    ['1-incision', 'incision', 1],
    ['2-retracted', 'flap', 1],
    ['3-pericranium', 'periost', 1],
    ['4-burrhole', 'burr', 0.55],
    ['5-dura-closed', 'duracut', 0],
    ['6-dura-open', 'duraflap', 1],
  ],
  frontal: [
    ['1-incision', 'incision', 1],
    ['2-flap', 'flap', 1],
    ['3-pericranium', 'periost', 1],
    ['4-bone-cut', 'saw', 1],
    ['5-dura-closed', 'duracut', 0],
    ['6-dura-open', 'duraflap', 1],
  ],
  pterional: [
    ['1-incision', 'incision', 1],
    ['2-flap', 'flap', 1],
    ['3-temporalis', 'muscle', 1],
    ['4-bone-cut', 'saw', 1],
    ['5-dura-closed', 'duracut', 0],
    ['6-dura-open', 'duraflap', 1],
  ],
}

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  // NA_GPU=1: the Mac's own GPU (several times faster, and free of the software rasterizer's sliver artefacts).
  args: [...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--no-sandbox', '--hide-scrollbars'],
})
let failed = false
try {
  const page = await browser.newPage()
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => {
    console.error('[page error]', e.message)
    failed = true
  })
  page.on('console', (m) => m.type() === 'error' && console.error('[console]', m.text()))
  await page.goto(url, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  if (!(await page.evaluate(() => window.__orMode.enterOR()))) throw new Error('operating room did not open')
  if (!panel) await page.addStyleTag({ content: '.or-panel, .or-scope { display: none !important }' })
  // The real pial surface and vessels load after the room opens.
  await page.waitForFunction(() => window.__orMode.real()?.pial, { timeout: 60000 }).catch(() => console.warn('real pial not loaded'))
  for (const [id, stages] of Object.entries(STAGES)) {
    if (only && only !== id) continue
    const t0 = Date.now()
    const ok = await page.evaluate((id) => window.__orMode.field().plan(id), id)
    console.log(`${id}: planned ${ok} in ${Date.now() - t0} ms`)
    for (const view of ['surgeon', 'microscope']) {
      if (viewsWanted && viewsWanted !== view) continue
      for (const [name, step, p] of stages) {
        await page.evaluate(
          (view, step, p) => {
            const f = window.__orMode.field()
            f.setStep(step, p)
            window.__orMode.applyCamera(view, false)
          },
          view,
          step,
          p,
        )
        await new Promise((r) => setTimeout(r, 1500))
        await page.screenshot({ path: `${out}/${id}-${view}-${name}.png` })
      }
    }
    const rep = await page.evaluate(() => window.__orMode.field().report())
    console.log(JSON.stringify({ ...rep, progress: undefined }))
  }
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
