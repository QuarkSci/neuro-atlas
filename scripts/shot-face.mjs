#!/usr/bin/env node
/**
 * RL-B B-2 patient head, headless: front, both sides, three-quarter, surgeon (top) and microscope views in the operating room,
 * dark and light themes.
 *
 *   NA_URL=http://localhost:3022/ node scripts/shot-face.mjs <out-dir> [--theme dark|light] [--views front,left] [--shaved] [--site lateral]
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const argv = process.argv.slice(2)
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d)
const out = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'face-out'
const url = process.env.NA_URL ?? 'http://localhost:3019/'
const themes = opt('--theme', 'dark,light').split(',')
const views = opt('--views', 'front,left,right,threeq,neck,mouth,top,clamp,clampback,micro').split(',')
fs.mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  // NA_GPU=1: the Mac's own GPU (several times faster).
  args: [
    ...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--no-sandbox',
    '--hide-scrollbars',
  ],
  protocolTimeout: 600000,
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 })
  let errors = 0
  page.on('pageerror', (e) => (console.error('[page error]', e.message), errors++))
  page.on('console', (m) => m.type() === 'error' && (console.error('[console]', m.text()), errors++))
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 180000 })
  await page.evaluate(() => window.__orMode.preloadHead())
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  for (const theme of themes) {
    await page.evaluate((t) => {
      window.__orMode.exitOR()
      window.__atlas.setState({ theme: t })
      window.__orMode.enterOR()
    }, theme)
    // Panels hidden: the picture is the patient.
    await page.addStyleTag({ content: '[data-or-panel], .glass { opacity: 0 !important }' })
    await page.evaluate((shaved, site) => window.__head.setState({ shaved, site }), argv.includes('--shaved'), opt('--site', 'standard'))
    for (const v of views) {
      await page.evaluate((v) => {
        const s = window.__scene,
          room = window.__orMode.activeRoom(),
          c = room.scalp.centre,
          cam = s.camera
        const V = c.constructor
        // Scene axes: +x patient's left, +y superior, +z anterior (up in the room, the patient lies supine).
        const look = {
          front: [0, -0.25, 1, 760, 24, [0, -55, 20]],
          left: [1, -0.1, 0.28, 760, 24, [0, -55, 0]],
          right: [-1, -0.1, 0.28, 760, 24, [0, -55, 0]],
          threeq: [-0.65, -0.35, 0.68, 760, 24, [0, -55, 10]],
          neck: [-0.75, -0.2, 0.65, 520, 22, [0, -140, 10]],
          mouth: [-0.35, -0.3, 0.9, 420, 14, [0, -85, 50]],
          clamp: [-0.5, 0.5, 0.75, 900, 26, [0, -30, 0]],
          clampback: [0.75, 0.55, 0.35, 900, 28, [0, -20, -10]],
          top: [0.05, 0.75, 0.66, 760, 24, [0, -20, 0]],
        }[v]
        if (!look) return window.__orMode.applyCamera('microscope')
        const [x, y, z, dist, fov, off] = look
        const target = c.clone().add(new V(...off))
        cam.fov = fov
        cam.position.copy(target).add(new V(x, y, z).normalize().multiplyScalar(dist))
        cam.up.set(0, y > 0.6 ? 0 : 0, 1)
        s.controls.target.copy(target)
        cam.lookAt(target)
        cam.updateProjectionMatrix()
        s.controls.update()
        s.dirty = true
      }, v)
      await new Promise((r) => setTimeout(r, 2500))
      await page.screenshot({ path: `${out}/${theme}-${v}.png` })
      console.log(`${theme}-${v}.png`)
    }
  }
  console.log(errors ? `✗ ${errors} errors` : '✓ no page errors')
  process.exitCode = errors ? 1 : 0
} finally {
  await browser.close()
}
