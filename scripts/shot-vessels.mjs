#!/usr/bin/env node
/**
 * RL-G1 cortical vessels in the open field, headless: the trauma and pterional windows from the surgeon's eye and through the microscope, and the
 * whole brain. Prints the number of vessel triangles in the window, the cost of a frame and how long the room took to load.
 *
 *   NA_URL=http://localhost:3024/ NA_GPU=1 node scripts/shot-vessels.mjs <out-dir> [--old]     (--old: the AG-20 vessels, for comparison)
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const args = process.argv.slice(2)
const out = args[0] && !args[0].startsWith('--') ? args[0] : 'vessels-out'
const old = args.includes('--old')
fs.mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: [
    ...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--no-sandbox',
    '--hide-scrollbars',
  ],
})
let failed = 0
const check = (ok, text) => {
  console.log(`${ok ? '✓' : '✗'} ${text}`)
  if (!ok) failed++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  if (old) {
    await page.setRequestInterception(true)
    page.on('request', (r) => (r.url().includes('vessels-pial-smooth.glb') ? r.respond({ status: 404, body: '' }) : r.continue()))
  }
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  if (!(await page.evaluate(() => window.__orMode.enterOR()))) throw new Error('operating room did not open')
  await page.addStyleTag({ content: '.or-panel, .or-scope { display: none !important }' })
  await page.waitForFunction(() => window.__orMode.real()?.vessels, { timeout: 60000 })
  const v = await page.evaluate(() => {
    const r = window.__orMode.real(),
      g = r.vessels.geometry
    return { ms: r.loadMs, tris: g.index.count / 3, sets: Object.keys(g.attributes), raise: g.userData.raise ?? 0 }
  })
  console.log(`  real anatomy loaded in ${v.ms.toFixed(0)} ms, ${(v.tris / 1000).toFixed(0)}k vessel triangles, ${v.sets.join(' ')}`)
  check(old ? v.raise > 0 : v.raise === 0 && v.tris > 5e5, old ? 'the old vessels stand in when the new file is missing' : 'arteries and veins are both in the mesh')
  for (const id of ['trauma', 'pterional']) {
    await page.evaluate((id) => window.__orMode.field().plan(id), id)
    for (const view of ['surgeon', 'microscope']) {
      await page.evaluate((view) => {
        window.__orMode.field().setStep('duraflap', 1)
        window.__orMode.applyCamera(view, false)
      }, view)
      await sleep(1500)
      await page.screenshot({ path: `${out}/${id}-${view}.png` })
      if (view === 'microscope') {
        // The window itself, three times as large.
        const box = await page.evaluate(() => {
          const f = window.__orMode.field(),
            p = f.frame.c.clone(),
            o = f.pose('microscope')
          p.copy(o.target).project(window.__scene.camera)
          return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight]
        })
        await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 3 })
        await sleep(800)
        await page.screenshot({ path: `${out}/${id}-close.png`, clip: { x: Math.max(0, box[0] - 160), y: Math.max(0, box[1] - 100), width: 320, height: 200 } })
        await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 })
        await sleep(400)
      }
      const c = await page.evaluate(async () => {
        const s = window.__scene,
          gl = s.renderer.getContext(),
          b = new Uint8Array(4),
          t = []
        for (let i = 0; i < 80; i++) {
          const t0 = performance.now()
          s.renderer.render(s.scene, s.camera)
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)
          if (i >= 20) t.push(performance.now() - t0)
          if (i % 10 === 0) await new Promise((r) => setTimeout(r))
        }
        t.sort((p, q) => p - q)
        return { m: t[t.length >> 1], p: t[Math.floor(t.length * 0.95)], open: window.__orMode.real().vessels.geometry.index.count / 3 }
      })
      console.log(`  ${id} ${view}: frame ${c.m.toFixed(1)} / ${c.p.toFixed(1)} ms (median / p95), ${c.open} vessel triangles in the window`)
      check(c.open > 0, `${id} ${view}: vessels in the window`)
    }
  }
  const back = await page.evaluate(() => (window.__orMode.field().close(), window.__orMode.real().vessels.geometry.index.count / 3))
  check(back === v.tris, `all vessels are back after the field is closed (${back})`)
} finally {
  await browser.close()
}
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
