#!/usr/bin/env node
/**
 * The founder's card in four languages at twelve sizes: everything inside the screen, the portrait and the name apart, no line spilled.
 *   NA_URL=http://localhost:3031/ bash scripts/or-lock.sh node scripts/audit-maker.mjs [folder for pictures]
 */
import puppeteer from 'puppeteer-core'

const URL_ = process.env.NA_URL ?? 'http://localhost:3019/'
const D = process.argv[2]
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal'] })
const SIZES = [
  [1440, 900],
  [1280, 620],
  [1024, 768],
  [820, 700],
  [768, 1024],
  [430, 740],
  [390, 664],
  [375, 560],
  [360, 600],
  [320, 568],
  [844, 390],
  [667, 331],
]
let bad = 0
async function one(lang) {
  const c = await b.createBrowserContext(),
    p = await c.newPage()
  p.on('pageerror', (e) => (bad++, console.log(lang, 'ERR', e.message)))
  await p.setViewport({ width: 1280, height: 760 })
  await p.evaluateOnNewDocument(
    (l) => (localStorage.setItem('na:lang', l), localStorage.setItem('na:theme', 'light'), localStorage.setItem('na:sidebar', '0'), localStorage.setItem('na:tour', '1')),
    lang,
  )
  await p.goto(URL_ + (lang === 'kaa' ? '?til=qaraqalpaqsha' : ''))
  await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 90000 })
  await wait(1500)

  await p.click('.studio-credit')
  await p.waitForSelector('.maker')
  await wait(2500)
  for (const [w, h] of SIZES) {
    await p.setViewport({ width: w, height: h, deviceScaleFactor: w === 390 ? 2 : 1 })
    await wait(700)
    const r = await p.evaluate(() => {
      const q = (s) => document.querySelector(s).getBoundingClientRect(),
        f = q('.maker-photo'),
        n = q('.maker-name'),
        x = q('.maker-box'),
        out = []
      if (f.top < 0) out.push('top ' + Math.round(f.top))
      if (x.bottom > innerHeight + 1) out.push('bottom')
      if (x.left < 0 || x.right > innerWidth) out.push('side')
      if (n.right > x.right + 1) out.push('name past box ' + Math.round(n.right - x.right))
      if (n.left - f.right < 18) out.push('gap ' + Math.round(n.left - f.right))
      for (const e of document.querySelectorAll('.maker-box *')) {
        const r = e.getBoundingClientRect()
        if (r.width && r.right > x.right - 6) out.push('spill ' + (e.className || e.tagName))
      }
      for (const e of document.querySelectorAll('.maker-row small,.maker-row em,.maker-links a'))
        if (e.getClientRects().length > 1 || e.offsetHeight > 46) out.push('wrap ' + e.textContent)
      return out
    })
    if (r.length) (bad++, console.log(lang, w + 'x' + h, r.join('; ')))
    if (D && w === 320) await p.screenshot({ path: `${D}/fit320-${lang}.png` })
    if (D && w === 390) await p.screenshot({ path: `${D}/fit-${lang}.png` })
  }
  console.log(lang, 'done', await p.evaluate(() => document.querySelector('.maker-name p').textContent))
}
await Promise.all(['uz', 'en', 'ru', 'kaa'].map((l) => one(l).catch((e) => (bad++, console.log(l, 'ERR', e.message)))))
console.log('bad', bad)
b.process().kill('SIGKILL')
process.exit(bad ? 1 : 0)
