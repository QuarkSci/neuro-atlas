#!/usr/bin/env node
/** How a stroke looks on MRI over time: node scripts/shot-strokemri.mjs <dir> [--phone] [--light]. The painted pixels are measured against the healthy side. */
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
const dir = process.argv[2] ?? '/tmp'
const phone = process.argv.includes('--phone')
const light = process.argv.includes('--light')
fs.mkdirSync(dir, { recursive: true })
let bad = 0
const check = (ok, text) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--no-sandbox'] })
try {
  const p = await b.newPage()
  p.on('pageerror', (e) => check(false, e.message))
  p.on('console', (m) => m.type() === 'error' && check(false, m.text().slice(0, 300)))
  await p.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 860 })
  await p.evaluateOnNewDocument((t) => (localStorage.setItem('na:lang', 'uz'), localStorage.setItem('na:theme', t)), light ? 'light' : 'dark')
  await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
  await p.waitForFunction(() => window.__atlas?.getState().progress >= 100 && window.__scene, { timeout: 60000 })
  await p.evaluate(() => __atlas.getState().setMode('stroke'))
  await p.waitForFunction(() => __stroke.getState().status === 'ready', { timeout: 60000 })
  await p.evaluate(() => __stroke.setState({ artery: 'mca', side: 'left', branch: 'central', mm: 0, part: null }))
  const t0 = Date.now()
  await p.evaluate(() => __mri.getState().showPlan())
  await p.waitForFunction(() => document.querySelectorAll('.mv-lost').length === 3, { timeout: 40000 })
  console.log('open ms', Date.now() - t0)
  await wait(700)
  const press = (t) => p.evaluate((t) => [...document.querySelectorAll('.mv-card button')].find((x) => x.textContent.trim() === t).click(), t)
  const at = (h) => p.evaluate((h) => __stroke.getState().setHours(h), h)
  const shot = async (n) => (await wait(250), p.screenshot({ path: `${dir}/${n}.png` }))
  await shot('1-dwi-planes')
  await press('Hamma rejim')
  await p.waitForFunction(() => document.querySelectorAll('.mv-plane').length === 4)
  // Mean of a patch of white matter in the infarct against the same patch of the healthy side (the patient's left is on the right).
  const ratios = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.mv-plane')].map((f) => {
        const cv = f.querySelector('canvas')
        const g = cv.getContext('2d')
        const z = Number(f.querySelector('figcaption span').textContent.match(/-?[\d.]+/)[0])
        const patch = (mx, my) => {
          const u = Math.round(cv.width - (mx + 94) * 2 - 0.5),
            v = Math.round(cv.height - (my + 130) * 2 - 0.5)
          const d = g.getImageData(u - 4, v - 4, 9, 9).data
          let s = 0
          for (let i = 0; i < d.length; i += 4) s += d[i]
          return s / 81
        }
        return { k: f.querySelector('b').textContent, z, dead: patch(-32, 22), well: patch(32, 22) }
      }),
    )
  // [DWI, ADC, FLAIR, T2] against healthy tissue: the ranges the studies give.
  const want = {
    2: { DWI: [1.2, 1.6], ADC: [0.5, 0.75], FLAIR: [0.95, 1.08], T2: [0.95, 1.08] },
    24: { DWI: [1.5, 2.2], ADC: [0.5, 0.7], FLAIR: [1.25, 1.6], T2: [1.15, 1.45] },
    96: { DWI: [1.8, 2.5], ADC: [0.5, 0.7], FLAIR: [1.4, 1.8], T2: [1.3, 1.7] },
    264: { DWI: [1.05, 1.5], ADC: [0.9, 1.1], FLAIR: [1.4, 1.8], T2: [1.1, 1.35] },
    4320: { DWI: [0, 0.95], ADC: [1.5, 3], FLAIR: [0, 0.8], T2: [1.4, 2.4] },
  }
  for (const [h, w] of Object.entries(want)) {
    await at(Number(h))
    await wait(150)
    const r = await ratios()
    for (const q of r) {
      const x = q.dead / q.well
      check(x >= w[q.k][0] && x <= w[q.k][1], `${h} h ${q.k} at z ${q.z}: ${q.dead.toFixed(0)} / ${q.well.toFixed(0)} = ${x.toFixed(2)}`)
    }
    await shot(`2-four-${String(h).padStart(4, '0')}h`)
  }
  await at(3)
  await press("Mutaxassis uchun: signal vaqt bo'yicha")
  await wait(200)
  check(await p.evaluate(() => document.querySelector('.mv-card').innerText.includes("FLAIR da yo'q")), 'mismatch is named at 3 h')
  await p.evaluate(() => document.querySelector('.sa-chart').scrollIntoView({ block: 'center' }))
  await shot('3-expert')
  const drag = (what) =>
    p.evaluate(async (what) => {
      const t = []
      for (let i = 0; i < 40; i++) {
        const a = performance.now()
        if (what === 'time') __stroke.getState().setHours(2 + i * 20)
        else __stroke.getState().setMm(i * 1.5)
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        t.push(performance.now() - a)
      }
      return t.sort((x, y) => x - y)[20]
    }, what)
  for (const w of ['time', 'clot', 'clot in an old infarct']) {
    if (w.endsWith('infarct')) await at(4320)
    const ms = await drag(w)
    check(ms < 70, `${w} slider, two frames: ${ms.toFixed(1)} ms`)
  }
  const wide = await p.evaluate(() => {
    const c = document.querySelector('.mv-card .morph-body')
    return c.scrollWidth - c.clientWidth
  })
  check(wide <= 1, `nothing runs over the card (${wide} px)`)
} finally {
  await b.close()
}
console.log(bad ? `${bad} failed` : 'all ok')
process.exit(bad ? 1 : 0)
