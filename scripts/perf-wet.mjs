#!/usr/bin/env node
/**
 * Frame cost of the wet-tissue shader in the trauma craniotomy: the same picture drawn with it and without it in turns (each frame is waited for with
 * readPixels). Without the switch in the page (an older commit) only one column is measured.
 *   NA_URL=http://localhost:3024/ NA_GPU=1 scripts/or-lock.sh node --import ./scripts/or-preload.mjs scripts/perf-wet.mjs <out-dir> [rounds] [device pixel ratio]
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'perf-wet-out'
const rounds = +(process.argv[3] ?? 6)
const dpr = +(process.argv[4] ?? 1)
fs.mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--no-sandbox', '--hide-scrollbars'],
})
let bad = 0
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1286, height: 800, deviceScaleFactor: dpr })
  page.on('pageerror', (e) => (bad++, console.log('✗ page error', e.message)))
  page.on('console', (m) => m.type() === 'error' && (bad++, console.log('✗ console', m.text().slice(0, 900))))
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })
  await page.evaluate(() => window.__orMode.enterOR())
  await page.waitForFunction(() => window.__orMode.real()?.pial, { timeout: 60000 })
  await page.evaluate(() => [...document.querySelectorAll('.or-panel .or-chip')].find((x) => /Travma kraniotomiyasi|Trauma craniotomy/.test(x.textContent))?.click())
  await page.waitForFunction(() => window.__orMode.trauma(), { timeout: 60000 })
  const has = await page.evaluate(() => !!window.__orMode.wet)
  const set = (on) => has && page.evaluate((on) => window.__orMode.wet(on), on)
  for (const [step, cam] of [
    ['duracut', 'surgeon'],
    ['main', 'surgeon'],
    ['main', 'microscope'],
  ]) {
    await page.evaluate((s) => document.querySelector(`[data-jump="${s}"]`)?.click(), step)
    await page.waitForFunction((s) => window.__orMode.trauma().step === s && !window.__orMode.trauma().view().busy, { timeout: 60000 }, step)
    await page.evaluate((c) => window.__orMode.applyCamera(c, false), cam)
    await page.mouse.move(1270, 20)
    await sleep(2500)
    const r = { on: [], off: [] }
    for (const on of [false, true]) {
      await set(on)
      await page.evaluate(() => window.__scene.redraw())
      await sleep(500)
      await page.screenshot({ path: `${out}/${step}-${cam}-${on ? 'wet' : 'dry'}.png` })
    }
    for (let i = 0; i < rounds * 2; i++) {
      const on = i % 2 === 1
      await set(on)
      r[on ? 'on' : 'off'].push(
        await page.evaluate(async () => {
          const s = window.__scene,
            gl = s.renderer.getContext(),
            b = new Uint8Array(4),
            t = []
          for (let k = 0; k < 80; k++) {
            const t0 = performance.now()
            s.renderer.render(s.scene, s.camera)
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)
            if (k >= 15) t.push(performance.now() - t0)
            if (k % 10 === 0) await new Promise((q) => setTimeout(q))
          }
          t.sort((p, q) => p - q)
          return [t[t.length >> 1], t[Math.floor(t.length * 0.95)]]
        }),
      )
    }
    const line = (a) => {
      const m = a.map((x) => x[0]).sort((p, q) => p - q),
        p = a.map((x) => x[1]).sort((p, q) => p - q)
      return `median ${m[m.length >> 1].toFixed(1)} (runs ${m[0].toFixed(1)}–${m.at(-1).toFixed(1)}), p95 ${p[p.length >> 1].toFixed(1)} (${p[0].toFixed(1)}–${p.at(-1).toFixed(1)}) ms`
    }
    console.log(`${step} ${cam}: ${has ? `dry ${line(r.off)}; wet ${line(r.on)}` : `no shader ${line([...r.off, ...r.on])}`}`)
  }
} finally {
  await browser.close()
}
process.exit(bad ? 1 : 0)
