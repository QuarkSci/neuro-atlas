#!/usr/bin/env node
/**
 * The introduction (src/ui/tour) used as a visitor does: through every window, the pointer taken into one, the atlas opened from it.
 *   NA_URL=http://localhost:3031/ scripts/or-lock.sh node scripts/shot-tour.mjs <dir> [desktop|phone] [uz|en|ru|kaa]
 */
import { mkdirSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const [dir, size = 'desktop', lang = 'uz'] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const phone = size === 'phone'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const check = (ok, what, more = '') => (ok || bad++, console.log(ok ? 'ok  ' : 'FAIL', what, more))
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal'] })
try {
  const p = await b.newPage()
  p.on('pageerror', (e) => check(false, 'page error', e.message))
  await p.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1360, height: 800 })
  await p.evaluateOnNewDocument((l) => (localStorage.setItem('na:lang', l), l === 'kaa' && localStorage.setItem('na:invited', 'kaa')), lang)
  await p.goto(`${process.env.NA_URL}?tour`)
  const shot = (n) => p.screenshot({ path: `${dir}/${size}-${lang}-${n}.png` })
  const state = () =>
    p.evaluate(() => {
      const { explode, lesson, selected, mode, clip, cutFace } = __atlas.getState()
      const box = (q) => {
        const r = document.querySelector(q)?.getBoundingClientRect()
        return r && [r.x, r.y, r.width, r.height].map(Math.round)
      }
      return {
        explode,
        lesson,
        selected,
        mode,
        cutFace,
        mm: clip.coronal.mm,
        clot: window.__stroke?.getState().mm,
        ring: box('.tour-ring'),
        control: box('.tour-control'),
        text: box('.tour-scene.here .tour-text'),
        taken: !!document.querySelector('.tour-top.taken'),
        tour: !!document.querySelector('.tour'),
      }
    })
  const go = (i) => p.evaluate((i) => document.querySelectorAll('.tour-dots button')[i].click(), i)
  const fps = () =>
    p.evaluate(
      () =>
        new Promise((done) => {
          const t = []
          const f = (x) => (t.push(x), t.length < 50 ? requestAnimationFrame(f) : done(Math.round((49 * 1000) / (t.at(-1) - t[0]))))
          requestAnimationFrame(f)
        }),
    )
  await p.waitForSelector('.tour-top.ready', { timeout: 50000 })
  const NAMES = ['hold', 'apart', 'cut', 'lesion', 'stroke', 'quiz', 'ai']
  const DWELL = [2800, 4000, 8200, 5200, 7600, 5600, 7000]
  for (let i = 0; i < 7; i++) {
    if (i) await go(i)
    const [moving] = await Promise.all([fps(), wait(DWELL[i])])
    await shot(`${i + 1}-${NAMES[i]}`)
    const s = await state()
    const done = {
      hold: () => true,
      apart: () => s.explode > 0.05,
      cut: () => s.cutFace === 't1' && s.mm < 40,
      lesion: () => s.lesson?.id.startsWith('lesion:'),
      stroke: () => s.mode === 'stroke' && s.clot < 60,
      quiz: () => s.selected.length > 0,
      ai: () => s.selected.length > 0,
    }[NAMES[i]]()
    check(done, NAMES[i], `${moving} fps on the way`)
    const [w, h] = phone ? [390, 844] : [1360, 800]
    const c = s.control
    if (c) check(c[0] >= 0 && c[0] + c[2] <= w && c[1] + c[3] <= (phone ? s.text[1] + 20 : h), '     its controls are on the screen', c.join())
    check(s.text[1] + s.text[3] <= h, '     its text fits', s.text.join())
  }
  if (phone) await p.evaluate(() => document.querySelector('.tour-scene.here .tour-open').click())
  else {
    await go(1)
    await wait(2400)
    const [x, y, w, h] = (await state()).ring
    await p.mouse.move(x + w * 0.45, y + h * 0.4, { steps: 5 })
    await wait(600)
    await shot('8-you')
    const s = await state()
    check(s.taken, 'the pointer takes the window over')
    await wait(700)
    check(Math.abs((await state()).explode - s.explode) < 1e-6, 'the hand stands still meanwhile')
    await p.mouse.click(x + w * 0.45, y + h * 0.4)
  }
  await wait(3000)
  await shot('9-atlas')
  const s = await state()
  check(!s.tour && s.selected.length > 0, 'the atlas has opened with what was in the window')
  check(phone ? await p.evaluate(() => !!document.querySelector('.ai-panel, [class*=ai-]')) : true, 'the tutor is open')
  check((await p.evaluate(() => localStorage.getItem('na:tour') + location.search + document.querySelector('.scene').style.clipPath)) === 'seen', 'remembered, address clean, no cut left')
} finally {
  await b.close()
}
process.exitCode = bad ? 1 : 0
