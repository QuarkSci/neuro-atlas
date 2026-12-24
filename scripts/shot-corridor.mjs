// The surgical corridor section, driven the way a user would, with pictures and checks.
//   NA_URL=http://localhost:3025/ node scripts/shot-corridor.mjs <dir> [--dump paths.json]     (--dump: every route's numbers, for pipeline/tools/check_corridors.py)
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const dir = process.argv[2] ?? '/tmp'
const dump = process.argv.includes('--dump') ? process.argv[process.argv.indexOf('--dump') + 1] : null
fs.mkdirSync(dir, { recursive: true })
let bad = 0
const check = (ok, text) => {
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`)
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--no-sandbox'] })
try {
  const page = await b.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.setViewport({ width: 1280, height: 800 })
  const open = async (lang, theme) => {
    await page.evaluateOnNewDocument((l, t) => (localStorage.setItem('na:lang', l), localStorage.setItem('na:theme', t)), lang, theme)
    await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0', timeout: 120000 })
    await page.waitForFunction(() => window.__atlas?.getState().progress >= 100 && window.__scene, { timeout: 120000 })
    await wait(1500)
  }
  const shot = async (name) => {
    await wait(1300)
    await page.screenshot({ path: path.join(dir, `${name}.png`) })
  }
  const co = (f) => page.evaluate(`(() => { const c = __corridor.getState(); return (${f})(c) })()`)
  const enter = async () => {
    await page.click('.dock-pill')
    await wait(700)
    await page.click('[data-opens="corridor"]')
    await page.waitForFunction(() => __corridor.getState().status === 'ready', { timeout: 60000 })
    await wait(900)
  }

  await open('uz', 'dark')
  const before = await page.evaluate(() => __scene.camera.position.toArray())
  await enter()
  await shot('1-kocher')
  const k = await co('(c) => ({ L: c.path.length, runs: c.path.runs.length, v: c.path.vessels.slice(0, 4).map((x) => [x.id, x.mm]), bone: c.path.bone })')
  check(Math.abs(k.L - 73.2) < 0.3, `Kocher path ${k.L.toFixed(1)} mm (sample: 73.2)`)
  check(Math.abs(k.v[0][1] - 1.59) < 0.15 && /anterior-choroidal/.test(k.v[0][0]), `nearest vessel ${k.v[0]} (sample: anterior choroidal, 1.59)`)

  // The slider: keyboard moves one millimetre
  await page.focus('.rail-track.banded input')
  const a0 = await co('(c) => c.at * c.path.length')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  const a1 = await co('(c) => c.at * c.path.length')
  check(Math.abs(a1 - Math.round(a0) - 2) < 0.01, `two arrow keys: ${a0.toFixed(1)} → ${a1.toFixed(1)} mm`)
  await page.keyboard.press('Home')
  check((await co('(c) => c.at')) === 0, 'Home goes to the surface')
  await page.keyboard.press('End')
  check((await co('(c) => c.at')) === 1, 'End goes to the target')
  check(
    await page.evaluate(
      () =>
        document.querySelector('.co-row.on span').textContent === document.querySelector('.co-here').textContent &&
        document.querySelector('.rail-name span').textContent === document.querySelector('.co-here').textContent,
    ),
    'slider, heading and list name the same tissue',
  )
  await shot('2-target')

  // Every route, both sides
  const all = await page.evaluate(async () => {
    const out = {}
    const c = __corridor
    for (const r of ['kocher', 'stn', 'gpi', 'vim'])
      for (const side of ['right', 'left']) {
        c.getState().setRoute(r, side)
        const t0 = performance.now()
        const p = c.getState().path
        await new Promise((ok) => setTimeout(ok, 400))
        const s = c.getState()
        const { PART_BY_ID } = await import('/src/data/index.ts')
        out[`${r}-${side}`] = {
          status: s.status,
          through: s.through,
          target: s.target,
          diameter: s.diameter,
          bone: p.bone,
          entry: p.entry,
          dir: p.dir,
          right: p.right,
          up: p.up,
          length: p.length,
          runs: p.runs,
          vessels: p.vessels.map((v) => ({ id: v.id, mm: v.mm, at: v.at })),
          shares: s.shares,
          names: [...p.runs.map((x) => x.id), ...p.vessels.map((v) => v.id)].filter((id) => id && !PART_BY_ID.get(id).name.uz),
          ms: t0,
        }
      }
    return out
  })
  for (const [id, r] of Object.entries(all)) {
    const sum = r.shares.reduce((n, s) => n + s.mm3, 0)
    const want = Math.PI * (r.diameter / 2) ** 2 * r.length
    check(
      r.status === 'ready' && r.length > 40 && r.bone && Math.abs(sum - want) < 1 && !r.names.length,
      `${id}: ${r.length.toFixed(1)} mm, ${r.runs.filter((x) => x.to - x.from >= 1).length} tissues, nearest vessel ${r.vessels[0]?.mm.toFixed(1)} mm, tube ${(sum / 1000).toFixed(2)} cm³${r.names.length ? `, no Uzbek name: ${[...new Set(r.names)]}` : ''}`,
    )
  }
  for (const [id, r] of Object.entries(all))
    if (!id.startsWith('kocher')) check(!r.runs.some((x) => /precentral/.test(x.id)) && r.vessels[0].mm > r.diameter / 2, `${id}: clear of the motor cortex, no vessel in the tube`)
  if (dump) fs.writeFileSync(dump, JSON.stringify(all))
  await page.evaluate(() => (__corridor.getState().setRoute('stn', 'left'), __corridor.getState().setAt(1)))
  await shot('3-stn-left')

  // Choosing points on the model
  const click = async (label) => page.evaluate((l) => [...document.querySelectorAll('.co-points button')].find((x) => x.textContent.includes(l)).click(), label)
  await page.evaluate(() => __corridor.getState().setRoute('kocher', 'right'))
  await wait(1500)
  await click('Kirishni')
  await wait(900)
  check(await page.evaluate(() => __scene.sectionPlanes[3].constant > 1e4), 'choosing the entry gives the whole surface back')
  await shot('4-pick-entry')
  await page.keyboard.press('Escape')
  await wait(200)
  check((await co('(c) => c.pick === null && c.route')) === 'kocher', 'Escape cancels and keeps the route')
  await click('Kirishni')
  await wait(900)
  const spot = await page.evaluate(() => {
    const w = __scene.hostElement.getBoundingClientRect()
    for (let y = 200; y < 600; y += 20)
      for (let x = 300; x < 850; x += 20) {
        const h = __scene.pickPoint(x, y)
        if (h && h.id.includes('gyrus')) return { x: x + w.left + 60, y: y + w.top + 40 }
      }
  })
  await page.mouse.click(spot.x, spot.y)
  await wait(1500)
  check(await co('(c) => c.route === null && c.pick === null && c.status === "ready"'), 'a tap on the cortex sets the entry')
  await shot('5-own-entry')
  await click('Nishonni')
  await wait(300)
  const L0 = await co('(c) => c.target.join()')
  const face = await page.evaluate(() => {
    const p = __corridor.getState().path,
      V = __scene.camera.position.constructor,
      w = __scene.hostElement.getBoundingClientRect()
    const m = p.entry.map((e, i) => e + p.dir[i] * p.length * 0.6 + p.up[i] * 0)
    const q = new V(-m[0], m[2] - 6, m[1]).project(__scene.camera)
    return { x: w.left + ((q.x + 1) / 2) * w.width, y: w.top + ((1 - q.y) / 2) * w.height }
  })
  await page.mouse.click(face.x, face.y)
  await wait(1500)
  check(
    (await co('(c) => c.target.join()')) !== L0 && (await co('(c) => c.targetId !== null && c.status === "ready"')),
    `a tap on the cut face sets the target: ${await co('(c) => c.targetId')}`,
  )
  await page.select('.co-select select', 'g-right-thalamus')
  await wait(500)
  check(await co('(c) => c.targetId === "g-right-thalamus" && c.path.runs.at(-1).id === "g-right-thalamus"'), 'aiming from the list ends inside that structure')
  await page.evaluate(() => __corridor.getState().setDiameter(20))
  await page.evaluate(() => document.querySelector('.co-more').click())
  await wait(400)
  await page.evaluate(() => (document.querySelector('.co-scroll').scrollTop = 9999))
  await shot('6-own-20mm')

  // Tapping a structure opens its card; closing it brings the corridor's back
  await page.evaluate(() => __atlas.getState().selectParts(['g-corpus-callosum'], { kind: 'part', id: 'g-corpus-callosum' }))
  await wait(1200)
  check(
    await page.evaluate(() => !!document.querySelector('.inspector.open:not(.corridor-panel)') && !document.querySelector('.corridor-panel.open')),
    'the structure card takes the place of the corridor card',
  )
  await page.evaluate(() => __atlas.getState().setInspectorOpen(false))
  await wait(1200)
  check(await page.evaluate(() => !!document.querySelector('.corridor-panel.open')), 'and gives it back')

  // Leaving
  await page.evaluate(() => __atlas.getState().clearSelection())
  await page.evaluate(() => [...document.querySelectorAll('.seg-item')].find((x) => x.title === 'Miyani tarqatish').click())
  await wait(1200)
  check(
    await page.evaluate(() => __scene.sectionPlanes[3].constant > 1e4 && !document.querySelector('.corridor-panel') && !__scene.tapOverride),
    'leaving removes the cut, the card and the tap handler',
  )
  await page.evaluate(() => __atlas.getState().reset())
  await shot('7-left')
  const after = await page.evaluate(() => __scene.camera.position.toArray())
  check(Math.hypot(...after.map((v, i) => v - before[i])) < 3, 'the reset view is the one the atlas started with')

  // Light theme, English, fresh-tissue colours
  await open('en', 'light')
  await enter()
  await page.evaluate(() => __atlas.getState().setColorMode(__atlas.getState().colorMode === 'real' ? 'atlas' : 'real'))
  await shot('8-light-en')

  // Phone
  await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  await open('uz', 'dark')
  await page.evaluate(() => __atlas.getState().setSidebar(false))
  await wait(600)
  await enter()
  await shot('9-phone')
  const fit = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect().toJSON()
    return { card: r('.corridor-panel'), strip: r('.tool-strip'), wide: document.documentElement.scrollWidth }
  })
  check(
    fit.card.bottom <= fit.strip.top + 1 && fit.wide <= 390,
    `phone: card ends at ${fit.card.bottom.toFixed(0)}, strip starts at ${fit.strip.top.toFixed(0)}, page ${fit.wide} px wide`,
  )
  await page.evaluate(() => document.querySelector('.co-fold').click())
  await shot('10-phone-folded')
  check(!errors.length, `page errors: ${errors.length} ${errors.slice(0, 3).join(' | ')}`)
} finally {
  await b.close()
}
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
