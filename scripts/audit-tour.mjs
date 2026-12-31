#!/usr/bin/env node
/**
 * Does the introduction fit? Every window's words and buttons, the head and the row of chapters are measured in every
 * language on the sizes a page really gets: phones are taken without the room of the browser's bars (~30 s).
 *   NA_URL=http://localhost:3031/ scripts/or-lock.sh node scripts/audit-tour.mjs
 */
import puppeteer from 'puppeteer-core'
const SIZES = [[360, 600], [375, 553], [390, 664], [412, 760], [430, 740], [768, 954], [820, 1100], [1024, 700], [1100, 720], [1280, 640], [1440, 800], [1920, 960]]
const LANGS = ['uz', 'en', 'ru', 'kaa']
/** The least a window can be and still show the brain above its controls. */
const LEAST = 160
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal'] })
let bad = 0
try {
  const p = await b.newPage()
  p.on('pageerror', (e) => (bad++, console.log('FAIL page error', e.message)))
  await p.evaluateOnNewDocument(() => localStorage.setItem('na:invited', 'kaa'))
  await p.goto(`${process.env.NA_URL}?tour`)
  await p.waitForSelector('.tour-top.ready', { timeout: 50000 })
  for (const lang of LANGS) {
    await p.evaluate((l) => __atlas.getState().setLang(l), lang)
    await wait(1200)
    for (const [width, height] of SIZES) {
      await p.setViewport({ width, height })
      await wait(250)
      const found = await p.evaluate((least) => {
        const out = []
        const [W, H] = [innerWidth, innerHeight]
        // offset* are taken before any transform of the entrance.
        const place = (e) => {
          let [x, y] = [0, 0]
          for (let n = e; n && !n.classList.contains('tour-pin'); n = n.offsetParent) [x, y] = [x + n.offsetLeft, y + n.offsetTop]
          return { l: x, t: y, r: x + e.offsetWidth, b: y + e.offsetHeight }
        }
        const nav = document.querySelector('.tour-dots').getBoundingClientRect()
        const foot = nav.width > nav.height ? nav.top : H
        const head = document.querySelector('.tour-head').getBoundingClientRect().bottom - 14
        document.querySelectorAll('.tour-scene').forEach((s, i) => {
          const say = (what) => out.push(`${i + 1}: ${what}`)
          const text = place(s.querySelector('.tour-text'))
          if (text.b > foot) say(`words end ${Math.round(text.b - foot)} px too low`)
          if (text.t < head) say(`words start ${Math.round(head - text.t)} px too high`)
          let right = 0
          let line = null
          for (const e of s.querySelector('.tour-go').children) {
            if (!e.offsetWidth) continue
            const c = place(e)
            if ((line ??= c.t) !== c.t && Math.abs(c.t - line) > 30) say('buttons on two lines')
            else if (c.l < right - 0.5) say('buttons overlap')
            if (c.r > W - 8 || e.scrollWidth > e.offsetWidth + 1 || e.offsetHeight > 46) say(`button does not fit: ${e.textContent}`)
            right = c.r
          }
          const slot = s.querySelector('.tour-slot').offsetHeight
          if (slot < least) say(`window only ${slot} px high`)
        })
        let last = 0
        const row = [...document.querySelectorAll('.tour-head > *')].concat(nav.width > nav.height ? [null, ...document.querySelectorAll('.tour-dots button')] : [])
        for (const e of row) {
          if (!e) { last = 0; continue }
          const r = e.getBoundingClientRect()
          if (r.left < last + 2 || r.right > W) out.push(`row too tight at "${e.textContent.trim().slice(0, 24)}"`)
          last = r.right
        }
        return out
      }, LEAST)
      bad += found.length
      console.log(found.length ? 'FAIL' : 'ok  ', lang, `${width}x${height}`, found.join('; '))
    }
  }
} finally {
  b.process()?.kill('SIGKILL')
}
console.log(bad ? `${bad} problems` : 'all fit')
process.exit(bad ? 1 : 0)
