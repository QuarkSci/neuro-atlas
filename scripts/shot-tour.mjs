#!/usr/bin/env node
/**
 * The introduction (src/ui/tour) used as a visitor does: through every window, the pointer taken into one, the atlas opened
 * from it and from the end of the page. Three browsers share the windows, so frame rates are those of a busy computer.
 *   NA_URL=http://localhost:3031/ scripts/or-lock.sh node scripts/shot-tour.mjs <dir> [desktop|phone] [uz|en|ru|kaa]
 */
import { mkdirSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const [dir, size = 'desktop', lang = 'uz'] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const phone = size === 'phone'
// 390 x 664 is what Safari's bars leave of an 844 px tall phone.
const [W, H] = phone ? [390, 664] : [1360, 800]
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const check = (ok, what, more = '') => (ok || bad++, console.log(ok ? 'ok  ' : 'FAIL', what, more))
/** Name, how long to watch, and what the hand must have done by then. */
const WINDOWS = [
  ['hold', 2800, () => true],
  ['find', 6800, (s) => s.selected.length > 0],
  ['apart', 4000, (s) => s.explode > 0.05],
  ['depth', 6500, (s) => s.peel > 0.1],
  ['maps', 6500, (s) => s.layers.length === 2],
  ['cut', 8200, (s) => s.cutFace === 't1' && s.clip.coronal.mm < 40],
  ['corridor', 6000, (s, w) => s.mode === 'corridor' && w.at > 0.3],
  ['stroke', 7600, (s, w) => s.mode === 'stroke' && w.clot < 60],
  ['lesson', 5000, (s) => s.lesson?.id === 'ventricles' && s.lesson.step === 6],
  ['plates', 7000, (s) => !!s.sectionCut],
  ['path', 5200, (s) => s.lesson?.id === 'path-cst'],
  ['lesion', 5200, (s) => s.lesson?.id.startsWith('lesion:')],
  ['quiz', 5600, (s) => s.selected.length > 0],
  ['ai', 7000, (s) => s.selected.length > 0],
]
async function visit(from, to, after) {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal'] })
  try {
    const p = await b.newPage()
    p.on('pageerror', (e) => check(false, 'page error', e.message))
    await p.setViewport(phone ? { width: W, height: H, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: W, height: H })
    await p.evaluateOnNewDocument((l) => (localStorage.setItem('na:lang', l), l === 'kaa' && localStorage.setItem('na:invited', 'kaa')), lang)
    await p.goto(`${process.env.NA_URL}?tour`)
    const shot = (n) => p.screenshot({ path: `${dir}/${size}-${lang}-${n}.png` })
    const go = (i) => p.evaluate((i) => document.querySelectorAll('.tour-dots button')[i].click(), i)
    const state = async () => {
      const [s, w] = await p.evaluate(() => {
        const box = (q) => {
          const r = document.querySelector(q)?.getBoundingClientRect()
          return r && [r.x, r.y, r.width, r.height].map(Math.round)
        }
        const s = JSON.parse(JSON.stringify(__atlas.getState()))
        const w = {
          clot: window.__stroke?.getState().mm,
          at: window.__corridor?.getState().at,
          tour: !!document.querySelector('.tour'),
          taken: !!document.querySelector('.tour-top.taken'),
        }
        return [s, { ...w, ring: box('.tour-ring'), control: box('.tour-control'), text: box('.tour-scene.here .tour-text') }]
      })
      return { ...w, s }
    }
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
    for (let i = from; i < to; i++) {
      const [name, dwell, done] = WINDOWS[i]
      if (i) await go(i)
      const [moving] = await Promise.all([fps(), wait(dwell)])
      await shot(`${String(i + 1).padStart(2, '0')}-${name}`)
      const w = await state()
      check(done(w.s, w), name, `${moving} fps on the way`)
      const c = w.control
      if (c) check(c[0] >= 0 && c[0] + c[2] <= W && c[1] + c[3] <= (phone ? w.text[1] + 32 : H), `     ${name}: controls on the screen`, c.join())
      check(w.text[1] > 50 && w.text[1] + w.text[3] <= H, `     ${name}: text fits`, w.text.join())
    }
    await after({ p, go, state, shot })
  } finally {
    // Closing hangs now and then once the page has played for a minute.
    await Promise.race([b.close(), wait(4000)])
    b.process()?.kill('SIGKILL')
  }
}
const opened = async ({ p, state }, what) => {
  await wait(3000)
  check(!(await state()).tour, what)
  check(
    (await p.evaluate(() => localStorage.getItem('na:tour') + location.search + document.querySelector('.scene').style.clipPath)) === 'seen',
    '     remembered, address clean, no cut left',
  )
}
await Promise.all([
  visit(0, 5, async (v) => {
    if (phone) await v.p.evaluate(() => document.querySelector('.tour-scene.here .tour-open').click())
    else {
      await v.go(2)
      await wait(2400)
      const [x, y, w, h] = (await v.state()).ring
      await v.p.mouse.move(x + w * 0.45, y + h * 0.4, { steps: 5 })
      await wait(600)
      await v.shot('15-you')
      const was = await v.state()
      check(was.taken, 'the pointer takes the window over')
      await wait(700)
      check(Math.abs((await v.state()).s.explode - was.s.explode) < 1e-6, 'the hand stands still meanwhile')
      await v.p.mouse.click(x + w * 0.45, y + h * 0.4)
    }
    await opened(v, 'the atlas opens from the window')
    check(phone || (await v.state()).s.selected.length > 0, 'with what was chosen in it')
    await v.shot('16-atlas')
  }),
  visit(5, 10, async () => {}),
  visit(10, 14, async (v) => {
    // The end of the page: the same button goes on into the atlas, and so does scrolling on.
    await v.p.evaluate(() => document.querySelector('.tour-scene.here .tour-down').click())
    await opened(v, '"down" on the last window opens the atlas')
    if (phone) return
    await v.p.goto(`${process.env.NA_URL}?tour`)
    await v.p.waitForSelector('.tour-top.ready', { timeout: 50000 })
    await v.go(12)
    await wait(1600)
    await v.p.mouse.move(200, 400)
    for (let i = 0; i < 14; i++) await v.p.mouse.wheel({ deltaY: 120 }).then(() => wait(30))
    await wait(900)
    check((await v.state()).tour, 'the push that came to the last window does not go through it')
    for (let i = 0; i < 4; i++) await v.p.mouse.wheel({ deltaY: 100 }).then(() => wait(40))
    await opened(v, 'the next one opens the atlas')
  }),
])
process.exit(bad ? 1 : 0)
