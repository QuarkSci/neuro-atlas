#!/usr/bin/env node
/** The MRI on the cut faces of the 3D model, driven through the cutaway panel as a reader would: node scripts/shot-cutmri.mjs <dir> */
import puppeteer from 'puppeteer-core'
const dir = process.argv[2]
const phone = process.argv.includes('--phone')
const dark = process.argv.includes('--dark')
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars'],
})
const p = await b.newPage()
let bad = 0
let blocked = false
p.on('pageerror', (e) => (bad++, console.log('FAIL page error', e.message)))
p.on('console', (m) => m.type() === 'error' && !blocked && (bad++, console.log('FAIL console', m.text().slice(0, 600))))
await p.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { width: 1280, height: 860 })
await p.evaluateOnNewDocument((dark) => {
  localStorage.setItem('na:theme', dark ? 'dark' : 'light')
  localStorage.setItem('na:lang', 'uz')
}, dark)
await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 60000 })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const shot = async (n) => {
  await p.evaluate(() => (__scene.dirty = true))
  await wait(500)
  await p.screenshot({ path: `${dir}/${n}.png` })
}
const press = (text) => p.evaluate((t) => [...document.querySelectorAll('.planes-panel button')].find((x) => x.textContent.trim() === t).click(), text)
const set = (o) =>
  p.evaluate((o) => {
    const a = __atlas.getState()
    for (const k of ['sagittal', 'coronal', 'axial']) a.setClipAxis(k, { enabled: k in o, mm: o[k] ?? 0, flip: k !== 'sagittal' })
  }, o)
await p.evaluate(() => __atlas.setState({ sidebar: false }))
await p.click('[data-opens="cutaway"]')
await wait(800)
await p.evaluate(() => __atlas.getState().setView('front'))
await set({ coronal: 0 })
await wait(4000)
await shot('1-tissue')
const t0 = Date.now()
await press('MRI T1')
await p.waitForFunction(() => __scene.mriHead !== null, { timeout: 30000 })
console.log('ready ms', Date.now() - t0)
await wait(600)
await shot('2-t1-brain')
await press('Butun bosh')
await shot('3-t1-head')
await press('Faqat miya')
// A scan that cannot be loaded says so, T1 still works, and choosing it again tries again.
const note = () => p.evaluate(() => document.querySelector('.cut-note[role=status]')?.textContent ?? '')
await p.setCacheEnabled(false)
await p.setRequestInterception(true)
p.on('request', (r) => (blocked && r.url().includes('/t2-') ? r.abort() : r.continue()))
blocked = true
await press('MRI T2')
await p
  .waitForFunction(() => document.querySelector('.cut-note[role=status]')?.textContent === 'MRI yuklanmadi.', { timeout: 15000 })
  .catch(() => (bad++, console.log('FAIL no failure note')))
await press('MRI T1')
await wait(500)
const back = await note()
console.log('failed scan: note after going back to T1:', back || 'none')
if (back) bad++
blocked = false
await press('MRI T2')
await p.waitForFunction(() => __scene.mriKey.includes('t2'), { timeout: 30000 })
await shot('4-t2-brain')
await p.evaluate(() => __atlas.getState().setView('three-quarter'))
await press('MRI T1')
await set({ coronal: 0, axial: 10 })
await wait(1800)
await shot('5-two-planes')
await set({ sagittal: 2 })
await p.evaluate(() => __atlas.getState().setView('medial'))
await wait(1800)
await shot('6-sagittal')
await p.evaluate(() => {
  const a = __atlas.getState()
  a.setView('front')
  a.selectParts(['g-left-putamen', 'g-right-putamen'], { kind: 'part', id: 'g-left-putamen' })
})
await set({ coronal: 0 })
await wait(1800)
await shot('7-putamen')
await press('Yorqinlik va kontrast')
await press('Kulrang / oq modda')
await p.evaluate(() => __atlas.getState().clearSelection())
await wait(900)
await shot('8-grey-white')
await press('Oddiy')
await p.evaluate(() => __atlas.getState().setCutMix(45))
await shot('9-mix')
const drawn = () => p.evaluate(() => `${!!__scene.tissueGroup}/${!!__scene.mriGroup}`)
const mixed = await drawn()
await p.evaluate(() => __atlas.getState().setCutMix(100))
await wait(400)
const full = await drawn()
await press("To'qima")
await wait(400)
const plain = await drawn()
await press('MRI T1')
await wait(400)
console.log('tissue/scan drawn: mixed', mixed, 'full', full, 'tissue', plain)
if (mixed !== 'true/true' || full !== 'false/true' || plain !== 'true/false') bad++
// Names under the pointer come from the atlas drawn on the scan.
const want = ['g-left-putamen', 'g-right-putamen', 'g-left-lateral-ventricle']
const got = await p.evaluate(() => {
  const V = __scene.controls.target.constructor
  const r = __scene.host.getBoundingClientRect()
  return [
    [-26, 0, 2],
    [26, 0, 2],
    [-8, 0, 12],
  ].map(([x, y, z]) => {
    const q = new V(-x, z, y).project(__scene.camera)
    return __scene.pick(((q.x + 1) / 2) * r.width, ((1 - q.y) / 2) * r.height)
  })
})
console.log('names', got.join(), got.join() === want.join() ? 'ok' : 'WRONG')
if (got.join() !== want.join()) bad++
// Nothing of the panel runs over its own edge.
const over = await p.evaluate(() => {
  const box = document.querySelector('.planes-panel').getBoundingClientRect()
  return [...document.querySelectorAll('.cut-face *')]
    .filter(
      (e) =>
        e.getBoundingClientRect().right > box.right - 8 ||
        (/^(BUTTON|P|SPAN)$/.test(e.tagName) && !e.closest('[data-slot=slider]') && e.clientWidth && e.scrollWidth > e.clientWidth + 1),
    )
    .map((e) => e.className || e.textContent)
})
if (over.length) (bad++, console.log('FAIL too wide', over.join()))
const t = await p.evaluate(async () => {
  const o = []
  for (let i = 0; i < 40; i++) {
    const a = performance.now()
    __atlas.getState().setClipAxis('coronal', { mm: i - 20 })
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    o.push(performance.now() - a)
  }
  return o.sort((a, b) => a - b)[20]
})
console.log('slider ms per 2 frames', t.toFixed(1))
await b.close()
console.log(bad ? `${bad} problems` : 'all ok')
process.exit(bad ? 1 : 0)
