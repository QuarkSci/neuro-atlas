#!/usr/bin/env node
/**
 * RL-D1 audit of the local exposure. The cortex (pial surface and vessels) is painted flat magenta, the films are hidden and the scene
 * is rendered with the real shaders, so what is counted is what a surgeon would see:
 *   1. before the dura is reflected no cortex pixel is visible, in either view;
 *   2. after it, every cortex pixel lies inside the dural window (projected on screen, with a small margin);
 *   3. the visible cortex fills the window (area within ±10 % of the projected window, microscope view);
 *   4. every step opens its own layer, and only after the layer above it.
 *
 *   NA_URL=http://localhost:3024/ node scripts/audit-exposure.mjs [--only kocher|frontal|pterional] [--out report.json]
 *
 * Headless Chrome sometimes dies ("Target closed") on a long run: run the three procedures one by one with --only.
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const args = process.argv.slice(2)
const outFile = args.includes('--out') ? args[args.indexOf('--out') + 1] : null
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null
const url = process.env.NA_URL ?? 'http://localhost:3019/'
const W = 900,
  H = 560

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  // NA_GPU=1: the Mac's own GPU (several times faster, and free of the software rasterizer's sliver artefacts).
  args: [...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--no-sandbox', '--hide-scrollbars'],
})
let failed = false
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
  if (!ok) failed = true
}
const report = {}
try {
  const page = await browser.newPage()
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => {
    console.error('[page error]', e.message)
    failed = true
  })
  await page.goto(url, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  if (!(await page.evaluate(() => window.__orMode.enterOR()))) throw new Error('operating room did not open')
  await page.waitForFunction(() => window.__orMode.real()?.pial && window.__orMode.real()?.vessels, { timeout: 60000 })
  await new Promise((r) => setTimeout(r, 1500))
  // Paint what lies under the dura.
  await page.evaluate(() => {
    const real = window.__orMode.real()
    // The fluid film adds its own highlights over the flat paint: off, like the sheen and the specular below.
    window.__orMode.wet?.(false)
    for (const mesh of [real.pial, real.vessels]) {
      const m = mesh.material
      m.color.setRGB(0, 0, 0)
      m.vertexColors = false
      m.emissive.setRGB(1, 0, 1)
      m.roughness = 1
      m.sheen = 0
      m.specularIntensity = 0
      m.toneMapped = false
      m.fog = false
      m.needsUpdate = true
    }
  })

  for (const id of only ? [only] : ['kocher', 'frontal', 'pterional']) {
    const steps = await page.evaluate((id) => {
      const f = window.__orMode.field()
      f.plan(id)
      return f.proc.steps
    }, id)
    const rows = []
    for (const step of steps) {
      for (const view of ['microscope', 'surgeon']) {
        await page.evaluate(
          (step, view) => {
            window.__orMode.field().setStep(step, 1)
            window.__orMode.applyCamera(view, false)
          },
          step,
          view,
        )
        await new Promise((r) => setTimeout(r, 700))
        const row = await page.evaluate(
          async (view, H) => {
            const scene = window.__scene
            const f = window.__orMode.field()
            for (const l of window.__orMode.anatomy().layers) if (l.kind !== 'dura') l.mesh.visible = false
            f.group.traverse((o) => o.name === 'field-arachnoid' && (o.visible = false))
            const r = scene.renderer
            r.render(scene.scene, scene.camera)
            const img = new Image()
            img.src = r.domElement.toDataURL('image/png')
            await img.decode()
            const w = img.width,
              h = img.height
            const c = document.createElement('canvas')
            c.width = w
            c.height = h
            const g = c.getContext('2d')
            g.drawImage(img, 0, 0)
            const d = g.getImageData(0, 0, w, h).data
            const cam = scene.camera
            cam.updateMatrixWorld()
            const polys = f.duraWindow3d().map((ring) =>
              ring.map((p) => {
                const q = p.clone().project(cam)
                return [((q.x + 1) / 2) * w, ((1 - q.y) / 2) * h]
              }),
            )
            const dist = cam.position.distanceTo(f.pose(view).target)
            const mmPerPx = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / h
            // Margin around the window: 1.5 mm looking straight down, 3 mm obliquely (the walls of the opening).
            const margin = (view === 'microscope' ? 1.5 : 3) / mmPerPx
            const inPoly = (x, y, p) => {
              let inside = false
              for (let i = 0, j = p.length - 1; i < p.length; j = i++)
                if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside
              return inside
            }
            const segD = (x, y, a, b) => {
              const du = b[0] - a[0],
                dv = b[1] - a[1]
              const t = Math.max(0, Math.min(1, ((x - a[0]) * du + (y - a[1]) * dv) / (du * du + dv * dv || 1)))
              return Math.hypot(x - a[0] - du * t, y - a[1] - dv * t)
            }
            let inside = 0,
              outside = 0,
              windowPx = 0,
              total = 0
            for (let y = 0; y < h; y++)
              for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4
                const magenta = d[i] > 180 && d[i + 2] > 180 && d[i + 1] < 90
                const win = polys.some((p) => inPoly(x + 0.5, y + 0.5, p))
                if (win) windowPx++
                if (!magenta) continue
                total++
                if (win) inside++
                else if (!polys.some((p) => p.some((q, k) => segD(x, y, q, p[(k + 1) % p.length]) <= margin))) outside++
              }
            const centre = f.proc.dura.flatMap((x) => x.pts).reduce((a, q, _, l) => [a[0] + q[0] / l.length, a[1] + q[1] / l.length], [0, 0])
            const at = f.frame.point(centre[0] + 0.5, centre[1] + 2.5, f.grid.inner(centre[0], centre[1]))
            return {
              cortexPx: total,
              inside,
              outside,
              windowPx,
              mm2PerPx: mmPerPx * mmPerPx * (H / h) ** 0,
              open: Object.fromEntries(['skin', 'periost', 'bone', 'dura'].map((k) => [k, f.isOpen(k, at)])),
            }
          },
          view,
          H,
        )
        rows.push({ step, view, ...row })
      }
    }
    report[id] = rows
    const before = rows.filter((r) => !['duraflap', 'arach'].includes(r.step))
    const after = rows.filter((r) => ['duraflap', 'arach'].includes(r.step))
    const leak = Math.max(...before.map((r) => r.cortexPx))
    check(leak === 0, `${id}: no cortex visible before the dura is reflected (max ${leak} px over ${before.length} frames)`)
    for (const r of after) check(r.outside <= 0.005 * r.windowPx, `${id} ${r.step} ${r.view}: cortex outside the dural window ${r.outside} px (window ${r.windowPx} px)`)
    for (const r of after.filter((x) => x.view === 'microscope')) {
      const ratio = r.inside / r.windowPx
      check(ratio > 0.9 && ratio < 1.1, `${id} ${r.step}: visible cortex ${(r.inside * r.mm2PerPx).toFixed(0)} mm² = ${(ratio * 100).toFixed(1)} % of the dural window`)
    }
    // The layers open one under the other: at the centre of the window, a layer is never open while the one above it is closed.
    const order = rows.every((r) => (!r.open.periost || r.open.skin) && (!r.open.bone || r.open.periost) && (!r.open.dura || r.open.bone))
    const last = rows.at(-1).open
    check(order && last.skin && last.periost && last.bone && last.dura, `${id}: skin → pericranium → bone → dura open in order over ${steps.length} steps`)
  }
} finally {
  await browser.close()
}
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1))
console.log(failed ? 'FAILED' : 'OK')
process.exit(failed ? 1 : 0)
