#!/usr/bin/env node
/** A free lesion of the Lesion tab on MRI: node scripts/shot-focalmri.mjs <dir> [--phone]. Clicked as a reader would, then the painted pixels are measured against the other side. */
import { mkdirSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const dir = process.argv[2]
mkdirSync(dir, { recursive: true })
const phone = process.argv.includes('--phone')
let bad = 0
const check = (ok, text) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--hide-scrollbars'],
})
const p = await b.newPage()
p.on('pageerror', (e) => check(false, e.message))
p.on('console', (m) => m.type() === 'error' && check(false, m.text().slice(0, 300)))
await p.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 860 })
await p.evaluateOnNewDocument(() => (localStorage.setItem('na:lang', 'uz'), localStorage.setItem('na:theme', 'light')))
await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 60000 })
const press = (box, text) =>
  p.evaluate(
    (box, text) => {
      const x = [...document.querySelectorAll(`${box} button`)].find((x) => x.textContent.trim().startsWith(text))
      if (!x) throw new Error(`no button ${text} in ${box}`)
      x.scrollIntoView({ block: 'center' })
      x.click()
    },
    box,
    text,
  )
const shot = async (n) => (await wait(300), p.screenshot({ path: `${dir}/${n}.png` }))
/** Mean of a patch at the lesion's middle and of the same patch on the other side, in each axial picture. */
const measure = (at) =>
  p.evaluate((at) => {
    const cv = [...document.querySelectorAll('.mv-plane canvas')]
    return cv.map((c) => {
      const g = c.getContext('2d')
      const patch = (x) => {
        const d = g.getImageData(Math.round(c.width - (x + 94) * 2 - 0.5) - 2, Math.round(c.height - (at[1] + 130) * 2 - 0.5) - 2, 5, 5).data
        let s = 0
        for (let i = 0; i < d.length; i += 4) s += d[i]
        return s / 25
      }
      return patch(at[0]) / Math.max(1, patch(-at[0]))
    })
  }, at)

const cases = [
  { plate: 'bg-capsule-axial', id: 'cst-ic', r: 5 },
  { plate: 'pons-trigeminal', id: 'basis-cst', r: 4 },
]
for (const c of cases) {
  await p.evaluate((c) => __atlas.getState().openSection(c.plate), c)
  await p.waitForSelector('.sv-svg [data-id]')
  await wait(900)
  await press('.section-viewer', 'Shikastlanish')
  await wait(300)
  if (!(await p.evaluate(() => !!document.querySelector('.lz-foci')))) await press('.section-viewer', 'Nuqta')
  await wait(200)
  const spot = await p.evaluate(async (c) => {
    const F = await import('/src/ui/lesionFocal.ts')
    const q = F.structureCentre(c.plate, c.id, 'L')
    if (!q) return [...document.querySelectorAll('.sv-svg [data-id]')].map((x) => x.dataset.id).join(' ')
    const svg = document.querySelector('.sv-svg')
    svg.scrollIntoView({ block: 'center' })
    const m = svg.getScreenCTM()
    return { x: q[0] * m.a + m.e, y: q[1] * m.d + m.f }
  }, c)
  if (typeof spot === 'string') {
    check(false, `${c.plate}: no ${c.id}; has ${spot}`)
    continue
  }
  await p.mouse.click(spot.x, spot.y)
  await wait(300)
  await p.evaluate((r) => {
    const i = document.querySelector('.lz-range')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, r)
    i.dispatchEvent(new Event('input', { bubbles: true }))
  }, c.r)
  await shot(`${c.plate}-0-plate`)
  await press('.lz-actions', 'MRI da')
  await p.waitForFunction(() => document.querySelectorAll('.mv-plane canvas').length === 3 && document.querySelector('.mv-lost'), { timeout: 30000 })
  await wait(500)
  await p.evaluate(() => __stroke.getState().setHours(24))
  await shot(`${c.plate}-1-planes`)
  const text = await p.evaluate(() => [document.querySelector('.mv-head h2').textContent, document.querySelector('.mv-read').textContent])
  const at = text[1]
    .match(/MNI (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)/)
    .slice(1)
    .map(Number)
  check(at[0] < 0, `${text.join(' | ')}`)
  await press('.mv-card', 'Hamma rejim')
  await p.waitForFunction(() => document.querySelectorAll('.mv-plane').length === 4)
  // DWI, ADC, FLAIR, T2 against the healthy side.
  for (const [h, want] of Object.entries({
    24: [
      [1.3, 2.3],
      [0.4, 0.8],
      [1.15, 1.7],
      [1.05, 1.6],
    ],
    4320: [
      [0, 1.05],
      [1.4, 4],
      [0, 1.1],
      [1.2, 3],
    ],
  })) {
    await p.evaluate((h) => __stroke.getState().setHours(h), Number(h))
    await wait(250)
    const r = await measure(at)
    check(
      r.every((v, i) => v >= want[i][0] && v <= want[i][1]),
      `${c.plate} ${h} h: DWI ${r[0].toFixed(2)}, ADC ${r[1].toFixed(2)}, FLAIR ${r[2].toFixed(2)}, T2 ${r[3].toFixed(2)} of the healthy side`,
    )
    await shot(`${c.plate}-2-four-${h}h`)
  }
  await p.keyboard.press('Escape')
  await wait(600)
  check(await p.evaluate(() => !document.querySelector('.mv-card') && !!document.querySelector('.section-viewer')), 'closing the MRI returns to the plate')
}
await b.close()
console.log(bad ? `${bad} problems` : 'all ok')
process.exit(bad ? 1 : 0)
