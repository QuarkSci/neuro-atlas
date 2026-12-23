#!/usr/bin/env node
/**
 * RL-F1 audit of the turned head: the head and the brain keep their atlas coordinates, the body turns under them, the bone flap lies on the
 * sheet, and everything is exactly as before once the operation is closed.
 *
 *   NA_URL=http://localhost:3021/ [NA_GPU=1] node scripts/audit-turn.mjs <out-dir>
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'turn-out'
const url = process.env.NA_URL ?? 'http://localhost:3019/'
fs.mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fail = 0
const check = (ok, msg) => (ok || fail++, console.log(`${ok ? '✓' : '✗'} ${msg}`))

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
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })
  await page.evaluate(() => window.__orMode.preloadHead())
  if (!(await page.evaluate(() => window.__orMode.enterOR()))) throw new Error('operating room did not open')
  await page.waitForFunction(() => window.__orMode.real()?.pial, { timeout: 60000 })

  /** Skin and brain against the straight head: largest move above the jaw line, and of the shoulders about the neck's axis. */
  const state = () =>
    page.evaluate(() => {
      const r = window.__orMode.activeRoom(),
        s = window.__scene
      const p = r.scalp.geometry.getAttribute('position').array
      const n = r.scalp.geometry.getAttribute('normal').array
      const w = (window.__straight ??= { p: Float32Array.from(p), n: Float32Array.from(n), up: s.camera.up.clone() })
      let head = 0,
        all = 0,
        normal = 0
      const turned = []
      for (let i = 0; i < p.length; i += 3) {
        const d = Math.hypot(p[i] - w.p[i], p[i + 1] - w.p[i + 1], p[i + 2] - w.p[i + 2])
        all = Math.max(all, d)
        normal = Math.max(normal, Math.abs(n[i] - w.n[i]), Math.abs(n[i + 1] - w.n[i + 1]), Math.abs(n[i + 2] - w.n[i + 2]))
        if (w.p[i + 1] > -58) head = Math.max(head, d)
        if (w.p[i + 1] < -270 && i % 30 === 0) turned.push(i)
      }
      // Rigid body: distances between shoulder points are kept.
      let stretch = 0
      for (let k = 1; k < turned.length; k++) {
        const a = turned[k - 1],
          b = turned[k]
        const len = (q) => Math.hypot(q[a] - q[b], q[a + 1] - q[b + 1], q[a + 2] - q[b + 2])
        stretch = Math.max(stretch, Math.abs(len(p) - len(w.p)))
      }
      let parts = 0
      for (const q of s.parts) parts = Math.max(parts, q.mesh.position.length())
      return { turn: r.headTurn, up: r.up.toArray(), cam: s.camera.up.distanceTo(r.up), camMoved: s.camera.up.distanceTo(w.up), head, all, normal, stretch, parts }
    })
  const click = (re) => page.evaluate((re) => [...document.querySelectorAll('.or-panel .or-chip')].find((x) => new RegExp(re).test(x.textContent))?.click(), re)

  const a = await state()
  check(a.turn === 0 && a.up[2] === 1, 'the room opens with the head straight')
  await click('Travma kraniotomiyasi|Trauma craniotomy')
  await page.waitForFunction(() => window.__orMode.trauma(), { timeout: 60000 })
  for (const deg of [0, 30, 45, 60]) {
    await page.evaluate((d) => [...document.querySelectorAll('[data-turn] .seg button')].find((b) => b.textContent === `${d}°`)?.click(), deg)
    await page.waitForFunction((d) => window.__orMode.activeRoom().headTurn === d, { timeout: 20000 }, deg).catch(() => {})
    const s = await state()
    const angle = (Math.atan2(-s.up[0], s.up[2]) * 180) / Math.PI
    check(s.turn === deg && Math.abs(angle - deg) < 1e-3, `${deg}°: the room is turned by ${angle.toFixed(2)}°`)
    check(s.head === 0 && s.parts === 0, `${deg}°: head and brain did not move (${s.head.toFixed(4)} mm)`)
    check(s.stretch < 0.01, `${deg}°: the shoulders turn as one piece (${s.stretch.toFixed(4)} mm), farthest skin moved ${s.all.toFixed(0)} mm`)
    check(s.cam < 1e-6, `${deg}°: the view stands on the floor of the room`)
    // The bone flap on the sheet.
    await page.evaluate(() => document.querySelector('[data-jump="duracut"]')?.click())
    await page.waitForFunction(() => window.__orMode.trauma().step === 'duracut' && !window.__orMode.trauma().view().busy, { timeout: 60000 })
    await page.evaluate(() => window.__orMode.applyCamera('surgeon', false))
    await sleep(600)
    await page.evaluate(() => window.__scene.redraw())
    await sleep(300)
    await page.screenshot({ path: `${out}/bone-${deg}.png` })
    const b = await page.evaluate(() => {
      const f = window.__orMode.field(),
        r = window.__orMode.activeRoom(),
        cam = window.__scene.camera
      const ray = window.__scene.raycaster
      const down = r.up.clone().negate()
      const V = down.constructor
      const Mesh = Object.getPrototypeOf(Object.getPrototypeOf(f.drape)).raycast ? Object.getPrototypeOf(f.drape) : null
      f.boneFlap.updateMatrixWorld(true)
      let gap = 1e9,
        n = 0,
        seen = 0
      const p = new V()
      f.boneFlap.traverse((o) => {
        const q = o.geometry?.getAttribute('position')
        if (!q) return
        for (let i = 0; i < q.count; i += Math.max(1, Math.floor(q.count / 60))) {
          p.fromBufferAttribute(q, i).applyMatrix4(o.matrixWorld)
          ray.set(p.clone().addScaledVector(r.up, 300), down)
          const hits = []
          Mesh.raycast.call(f.drape, ray, hits)
          if (!hits.length) continue
          gap = Math.min(gap, Math.min(...hits.map((h) => h.distance)) - 300)
          n++
          const s = p.clone().project(cam)
          if (Math.abs(s.x) < 0.98 && Math.abs(s.y) < 0.98) seen++
        }
      })
      return { gap, n, seen, tilt: (Math.acos(Math.min(1, f.boneRest().n.dot(r.up))) * 180) / Math.PI }
    })
    check(b.n > 20 && b.gap > -9 && b.gap < 6, `${deg}°: the bone flap lies on the sheet (nearest ${b.gap.toFixed(1)} mm, tilted ${b.tilt.toFixed(0)}°)`)
    check(b.seen / b.n > 0.9, `${deg}°: and is in the surgeon's view (${((100 * b.seen) / b.n).toFixed(0)} %)`)
    await page.evaluate(() => document.querySelector('[data-jump="drape"]')?.click())
    await page.waitForFunction(() => document.querySelector('[data-turn]') && !window.__orMode.trauma().view().busy, { timeout: 60000 })
  }
  await page.evaluate(() => window.__orMode.field().close())
  let s = await state()
  check(s.turn === 0 && s.all === 0 && s.normal === 0 && s.camMoved < 1e-9, `closed: the head is straight again, skin and view exactly as before`)
  await click('Travma kraniotomiyasi|Trauma craniotomy')
  await page.waitForFunction(() => window.__orMode.activeRoom().headTurn > 0, { timeout: 20000 })
  await page.evaluate(() => window.__orMode.field().plan('kocher'))
  s = await state()
  check(s.turn === 0 && s.all === 0, 'a Kocher burr hole planned after it: face up')
  await page.evaluate(() => window.__orMode.field().close())
} finally {
  await browser.close()
}
console.log(`\n${fail} failed`)
process.exit(fail ? 1 : 0)
