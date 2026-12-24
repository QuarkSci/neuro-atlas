#!/usr/bin/env node
/**
 * MRI view of the plates, used the way a reader does (mouse, buttons, slider): every plate and contrast loads, the scanner view keeps
 * picture, outlines and MNI read-out together, the ruler agrees with the MNI coordinates of its ends, stimulation targets sit at their
 * coordinates, the fade reaches the stained slice. Screenshots of the main states.
 *
 *   NA_URL=http://localhost:3025/ node scripts/shot-mri.mjs <out-dir> [--lang en] [--theme light] [--w 390 --h 800]
 */
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'

const args = process.argv.slice(2)
const out = args[0] ?? 'mri-out'
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const lang = opt('lang', 'uz')
const W = +opt('w', 1280)
const T = {
  uz: { labels: 'Nomlar', contours: 'Konturlar', numbers: 'Raqamlar', clinical: "Klinik ko'rinish", measure: "O'lchash", targets: 'DBS nishonlari' },
  en: { labels: 'Labels', contours: 'Contours', numbers: 'Numbers', clinical: 'Scanner view', measure: 'Measure', targets: 'DBS targets' },
}[lang]
const manifest = JSON.parse(readFileSync('src/data/sections/mri.json', 'utf8'))
// Horn et al. 2017, table 1 (MNI, ICBM 2009b), typed here apart from the app's own copy.
const aims = { stn: [12.58, -13.41, -5.87], gpi: [22.37, -5.57, -4.97], vim: [13.05, -18.38, -2.01] }
mkdirSync(out, { recursive: true })
let failed = false
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
  if (!ok) failed = true
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars'],
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: W, height: +opt('h', 800), deviceScaleFactor: 1.5 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`))
  await page.evaluateOnNewDocument((l, th) => (localStorage.setItem('na:lang', l), localStorage.setItem('na:theme', th)), lang, opt('theme', 'dark'))
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 90000 })
  const button = (sel, text) =>
    page.evaluate(
      (sel, text) => {
        const b = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === text)
        if (!b || b.disabled) return false
        b.click()
        return true
      },
      sel,
      text,
    )
  const tool = async (t) => {
    const ok = await button('.sv-tools button', t)
    await wait(250)
    return ok
  }
  const has = (t) => page.evaluate((t) => [...document.querySelectorAll('.sv-tools button')].some((e) => e.textContent.trim() === t), t)
  const open = async (id) => {
    await page.evaluate((i) => window.__atlas.getState().openSection(i), id)
    await wait(500)
  }
  const mri = async () => {
    const ok = await button('.sv-views button', 'MRI')
    if (ok) await page.waitForSelector('image.as-real', { timeout: 30000 })
    return ok
  }
  const shot = async (name) => (await page.$(W < 700 ? '.sv-card' : '.sv-figure')).screenshot({ path: `${out}/${name}.png` })
  /** Screen point of plane coordinates as drawn (b up), and the MNI the read-out shows there. */
  const toScreen = (a, b) =>
    page.$eval(
      '.as-svg',
      (s, a, b) => {
        const p = new DOMPoint(a, -b).matrixTransform(s.getScreenCTM())
        return [p.x, p.y]
      },
      a,
      b,
    )
  const mniAt = async (a, b) => {
    await page.mouse.move(...(await toScreen(a, b)))
    await wait(60)
    const t = await page.$eval('.as-readout code', (e) => e.textContent).catch(() => '')
    return [...t.replace(/−/g, '-').matchAll(/[xyz] ([+-]?[\d.]+)/g)].map((m) => +m[1])
  }
  const near = (p, q, e = 0.25) => p.length === 3 && q.length === 3 && p.every((x, i) => Math.abs(x - q[i]) <= e)

  // Every plate, every contrast: the picture is there and has the window of its plate.
  await page.evaluate(() => window.__atlas.getState().setMode('learn'))
  let n = 0
  for (const [id, kinds] of Object.entries(manifest)) {
    await open(id)
    if (!(await mri())) check(false, `${id}: MRI button works`)
    for (const [k, m] of Object.entries(kinds)) {
      await button('.sv-mri button', k.toUpperCase())
      await wait(60)
      const im = await page.$eval('image.as-real', async (e) => {
        const i = new Image()
        i.src = e.href.baseVal
        await i.decode()
        return { src: e.href.baseVal, w: i.naturalWidth, x: +e.getAttribute('x'), y: +e.getAttribute('y') }
      })
      if (im.src.endsWith(m.file) && im.w === m.px[0] && Math.abs(im.x - m.window[0]) < 1e-3 && Math.abs(im.y + m.window[3]) < 1e-3) n++
      else check(false, `${id} ${k}: ${JSON.stringify(im)}`)
    }
  }
  const total = Object.values(manifest).reduce((s, k) => s + Object.keys(k).length, 0)
  check(n === total, `${n}/${total} pictures load in their own window`)

  // Plates without MRI, and maps that borrow a plate.
  await open('medulla-pyramidal-decussation')
  check(!(await button('.sv-views button', 'MRI')), 'U1: no MRI, the button is off')
  await open('thalamus-nuclei-map')
  check((await mri()) && (await page.$('.sv-standin')) !== null, 'T2 map: borrows the axial plate and says so')
  await open('bg-subthalamic')
  await mri()
  await button('.sv-mri button', '7T')
  await open('medulla-sensory-decussation')
  await wait(400)
  check(await page.evaluate(() => document.querySelector('image.as-real')?.href.baseVal.endsWith('medulla-sensory-decussation-t2.webp')), 'U2 has no 7T: falls back to T2')

  // Scanner view: same tissue, same MNI, axis words swapped.
  await open('midbrain-superior-colliculus')
  await wait(400)
  check(await page.evaluate(() => document.querySelector('image.as-real')?.href.baseVal.endsWith('-7t.webp')), '7T choice comes back on the next plate')
  const before = await mniAt(6, 7)
  const axes = () => page.$$eval('.as-axis', (e) => e.map((x) => x.textContent))
  const a0 = await axes()
  await shot('o2-7t')
  check(await tool(T.clinical), 'scanner view button')
  const after = await mniAt(6, -7)
  check(near(before, after, 0.11), `turned over: mirrored point reads the same MNI (${before} / ${after})`)
  const a1 = await axes()
  check(a1[0] === a0[1] && a1[1] === a0[0] && a1[2] === a0[2], 'top and bottom words swap, left and right stay')
  const reg = await page.evaluate(() => {
    const i = document.querySelector('image.as-real').getBoundingClientRect()
    const f = document.querySelector('.as-frame').getBoundingClientRect()
    return Math.max(Math.abs(i.x - f.x), Math.abs(i.y - f.y), Math.abs(i.bottom - f.bottom))
  })
  check(reg < 1.5, `turned picture fills its frame (${reg.toFixed(2)} px)`)
  await shot('o2-7t-scanner')

  // The words around every plate against the MNI read-out, as drawn and in the scanner view.
  const words = async (id, state) => {
    const [, y0, , y1] = await page.$eval('.as-frame', (e) => ['x', 'y', 'width', 'height'].map((k) => +e.getAttribute(k))).then(([x, y, w, h]) => [x, -(y + h), x + w, -y])
    const mid = (y0 + y1) / 2
    const [top, bottom] = [await mniAt(0, mid + 5), await mniAt(0, mid - 5)]
    const [w0, w1, w2, w3] = await axes()
    // The first word of each pair, in either language: which way it points in MNI.
    const dir = (w) => (/^(Anterior|Old|Ventral)/.test(w) ? 'front' : /^(Posterior|Orqa|Dorsal)/.test(w) ? 'back' : w)
    const level = Math.abs(top[1] - bottom[1]) > Math.abs(top[2] - bottom[2])
    const up = level ? (top[1] > bottom[1] ? 'front' : 'back') : top[2] > bottom[2] ? 'back' : 'front'
    if (dir(w0) !== up || dir(w1) === up) check(false, `${id} ${state}: "${w0}" on top, MNI there ${top}, below ${bottom}`)
    const [l, r] = [await mniAt(-3, mid), await mniAt(3, mid)]
    if (/^(Right|O'ng)/.test(w2) ? !(l[0] > r[0] && /^(Left|Chap)/.test(w3)) : !(Math.abs(l[1] - r[1]) > 5 && l[1] > r[1] === (dir(w2) === 'front')))
      check(false, `${id} ${state}: "${w2}" | "${w3}", MNI ${l} | ${r}`)
    return level && up === 'front'
  }
  await tool(T.clinical)
  let turned = 0
  const front = []
  for (const id of Object.keys(manifest)) {
    await open(id)
    await wait(350)
    if (await words(id, 'as drawn')) front.push(id)
    if (!(await tool(T.clinical))) continue
    turned++
    if (!(await words(id, 'scanner view'))) check(false, `${id}: scanner view is front side up`)
    await tool(T.clinical)
  }
  check(
    turned > 0 && front.join() === 'bg-capsule-axial',
    `axis words follow the MNI on ${Object.keys(manifest).length} plates and ${turned} scanner views; drawn front up: ${front}`,
  )
  await open('midbrain-superior-colliculus')
  await wait(400)
  await tool(T.clinical)

  // The plate must not move under the pointer when the read-out changes (long names, targets, coordinates).
  const height = () => page.$eval('.as-frame', (e) => e.getBoundingClientRect().height)
  await page.mouse.move(2, 2)
  await wait(150)
  const h0 = await height()
  let shift = 0
  for (let i = -8; i <= 8; i++) {
    await page.mouse.move(...(await toScreen(i, i / 2)))
    await wait(30)
    shift = Math.max(shift, Math.abs((await height()) - h0))
  }
  check(shift < 0.5, `the plate keeps its size while the pointer moves (${shift.toFixed(1)} px)`)

  // Ruler, with real clicks.
  await tool(T.measure)
  const p = await mniAt(-8, -6)
  await page.mouse.click(...(await toScreen(-8, -6)))
  await page.mouse.move(...(await toScreen(2, 3)))
  await wait(80)
  check((await page.$$('.as-ruler line')).length === 1, 'line follows the pointer')
  const q = await mniAt(8, 6)
  await page.mouse.click(...(await toScreen(8, 6)))
  await wait(200)
  const mm = parseFloat(await page.$eval('.as-measured b', (e) => e.textContent).catch(() => 'NaN'))
  const want = Math.hypot(...p.map((x, i) => x - q[i]))
  check(Math.abs(mm - 20) < 0.25 && Math.abs(mm - want) < 0.25, `ruler ${mm} mm; from the plane 20.0, from the two MNI read-outs ${want.toFixed(1)}`)
  check(await page.evaluate(() => !document.querySelector('.sv-card.full') && !document.querySelector('.as-region.dim')), 'measuring neither opens full screen nor picks a region')
  await shot('ruler')
  await page.keyboard.press('Escape')
  await wait(250)
  check((await page.$('.sv-card')) !== null && (await page.$('.as-ruler')) === null, 'Esc ends the ruler, not the viewer')
  await tool(T.clinical)

  // Fade to the stained slice.
  const slide = (v) =>
    page.$eval(
      '.sv-blend input',
      (e, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v)
        e.dispatchEvent(new Event('input', { bubbles: true }))
      },
      String(v),
    )
  const fade = () => page.$eval('image.as-blend', (e) => +getComputedStyle(e).opacity)
  check((await fade()) === 0, 'fade starts at the MRI')
  await slide(50)
  await wait(150)
  check(Math.abs((await fade()) - 0.5) < 0.01 && (await page.$$('.as-credit span')).length === 2, 'half way: both sources credited')
  await shot('blend-50')
  await slide(100)
  check((await fade()) === 1, 'ends at the stained slice')
  await open('bg-subthalamic')
  await wait(400)
  check((await fade()) === 0, 'a new plate starts at the MRI again')

  // Stimulation targets at their coordinates.
  const seen = {}
  for (const id of Object.keys(manifest)) {
    await open(id)
    await wait(350)
    if (!(await has(T.targets))) continue
    if (!(await page.$eval('.sv-tools', (e, t) => [...e.querySelectorAll('button')].find((b) => b.textContent.trim() === t).classList.contains('on'), T.targets)))
      await tool(T.targets)
    const drawn = await page.$$eval('.as-aim', (g) =>
      g.map((x) => ({ name: x.querySelector('text').textContent.trim(), a: +x.querySelector('circle').getAttribute('cx'), b: -x.querySelector('circle').getAttribute('cy') })),
    )
    for (const d of drawn) {
      const m = await mniAt(d.a, d.b)
      const [x, ...yz] = aims[d.name.toLowerCase()]
      const t = [Math.sign(m[0]) * x, ...yz]
      const off = Math.hypot(...t.map((x, i) => x - m[i]))
      if (!(off <= 3.1 && Math.abs(t[0] - m[0]) < 0.15)) check(false, `${id} ${d.name}: drawn at ${m}, target ${t}`)
      ;(seen[d.name] ??= []).push(`${id} (${off.toFixed(1)} mm)`)
    }
    if (id === 'bg-subthalamic') await shot('targets-b4')
    if (id === 'bg-pallidal') await shot('targets-b3')
  }
  const overlap = await page.evaluate(() => {
    const [c, r, s] = ['.as-credit', '.as-readout', '.as-svg'].map((q) => document.querySelector(q).getBoundingClientRect())
    return c.bottom <= r.top + 1 && s.bottom <= c.top + 1
  })
  check(overlap, 'picture, credit and read-out do not overlap')
  check(
    ['STN', 'GPi', 'Vim'].every((k) => seen[k]),
    `targets: ${JSON.stringify(seen)}`,
  )
  await open('bg-capsule-axial')
  await button('.sv-mri button', 'PD')
  check(!(await has(T.clinical)), 'axial capsule plate is already the clinical way up: no button')
  await wait(300)
  await shot('b5-pd')
  const box = await page.$eval('.as-frame', (e) => (({ left, right, width }) => ({ left, right, width }))(e.getBoundingClientRect()))
  check(box.left >= 0 && box.right <= W && box.width > (W < 700 ? W * 0.55 : 400), `the plate is on screen, ${Math.round(box.width)} px wide`)
  if (W < 700) check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: no sideways scroll')
  check(errors.length === 0, `no page errors ${errors.slice(0, 3)}`)
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
