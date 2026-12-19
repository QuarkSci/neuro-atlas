#!/usr/bin/env node
/**
 * Surgeon's gloved hands (RL-C1), checked headless.
 *
 *   NA_URL=http://localhost:3023/ node scripts/shot-hands3d.mjs <out-dir> [--w 900 --h 560] [--only drill,scalpel] [--theme dark|light|both] [--no-shots]
 *
 * For every instrument: the tool is driven through `ToolEngine.setInput` (what the mouse calls) at the Kocher site, the hands
 * are placed, and `hands.audit()` measures with EVERY skinned vertex: how many are inside the instrument (> 0.3 mm), the
 * deepest, how many are under the scalp, the triangle count. Screenshots: surgeon view, a close-up beside the grip,
 * microscope view. Hand-held on the other side (left dominant) is checked too.
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const args = process.argv.slice(2)
const out = args[0] && !args[0].startsWith('--') ? args[0] : 'hands3d-out'
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const W = +opt('w', 900),
  H = +opt('h', 560)
const only = opt('only', '').split(',').filter(Boolean)
const themes = opt('theme', 'dark') === 'both' ? ['dark', 'light'] : [opt('theme', 'dark')]
const shots = !args.includes('--no-shots')
const url = process.env.NA_URL ?? 'http://localhost:3023/'
fs.mkdirSync(out, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 600000,
  // NA_GPU=1: the Mac's own GPU (several times faster).
  args: [
    ...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--no-sandbox',
    '--hide-scrollbars',
  ],
})
let failed = false
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
  if (!ok) failed = true
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  const page = await browser.newPage()
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => {
    console.error('[page error]', e.message)
    failed = true
  })
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.error(`[console ${m.type()}]`, m.text().slice(0, 300)))
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })
  if (!args.includes('--ui')) await page.addStyleTag({ content: '.or-panel, .or-warn, .tool-hud, .tool-pulse { display: none !important }' })
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  check(await page.evaluate(() => window.__orMode.enterOR()), 'operating room on')
  await page.evaluate(() => window.__or.getState().set({ skin: 'on' }))
  await page.evaluate(() => window.__tool.getState().set({ tool: 'probe' }))
  // The hand mesh is fetched after the room opens: nothing can be measured before it is there.
  const ready = await page.waitForFunction(() => window.__orMode.tools()?.hands?.ready, { timeout: 60000 }).then(
    () => true,
    () => false,
  )
  check(ready, 'the hand model is loaded')

  // Where the instrument works: the Kocher region, tip a little above the skin along the inward normal.
  const setup = (id, o) =>
    page.evaluate(
      async (id, o) => {
        const eng = window.__orMode.tools()
        const room = window.__orMode.activeRoom()
        const V = window.__scene.camera.position.constructor
        const kind = ['probe', 'catheter', 'drill'].includes(id) ? id : 'probe'
        const hs = window.__hands3d.getState()
        hs.set({
          held: ['probe', 'catheter', 'drill'].includes(id) ? 'auto' : id,
          dominant: o.dominant ?? 'right',
          second: o.second ?? 'suction',
          squeeze: !!o.squeeze,
          vent: !!o.vent,
          tremor: 0,
        })
        if (window.__tool.getState().tool !== kind) window.__tool.getState().set({ tool: kind })
        const site = room.scalp.surfaceAt(new V(0.28, 0.88, 0.38))
        const n = site.clone().sub(room.scalp.centre).normalize()
        // Tilted off the normal a little, as a hand really holds it.
        const side = new V(1, 0, 0).addScaledVector(n, -n.x).normalize()
        const dir = n
          .clone()
          .negate()
          .addScaledVector(side, o.tilt ?? 0.25)
          .normalize()
        eng.setInput(site.clone().addScaledVector(dir, o.depth ?? -4), dir)
        // Until the second hand has arrived and the grip has closed.
        for (let t = performance.now(); !eng.hands.settled && performance.now() - t < 20000; ) await new Promise((r) => setTimeout(r, 30))
        return { site: site.toArray(), n: n.toArray(), dir: dir.toArray(), gy: window.__orMode.tools().hands.gripHeight() }
      },
      id,
      o,
    )
  const audit = () => page.evaluate(() => window.__orMode.tools().hands.audit())
  const camTo = (mode, geo) =>
    page.evaluate(
      async (mode, geo) => {
        const V = window.__scene.camera.position.constructor
        const room = window.__orMode.activeRoom()
        const site = new V(...geo.site)
        const n = new V(...geo.n)
        if (mode === 'surgeon') window.__orMode.applyCamera('surgeon', false)
        else if (mode === 'micro') window.__orMode.applyCamera('microscope', false)
        else if (mode === 'top') {
          // From the other side of the hand (thumb side of a right hand), looking down on the grip.
          const centre = site.clone().addScaledVector(n, geo.gy ?? 70)
          const side = new V(1, 0, 0).addScaledVector(n, -n.x).normalize()
          const pos = centre
            .clone()
            .addScaledVector(side, geo.left ? -230 : 230)
            .addScaledVector(n, 190)
            .add(new V(0, 150, 0))
          window.__scene.flyCamera(pos, centre, { fov: 24, animate: false })
          window.__scene.redraw()
          await new Promise((r) => setTimeout(r, 900))
        } else {
          // Close-up from the side and above the grip, looking at the fingers.
          const centre = site.clone().addScaledVector(n, geo.gy ?? 70)
          const side = new V(1, 0, 0).addScaledVector(n, -n.x).normalize()
          const pos = centre
            .clone()
            .addScaledVector(side, geo.left ? 330 : -330)
            .addScaledVector(n, 120)
            .add(new V(0, -160, 0))
          window.__scene.flyCamera(pos, centre, { fov: 24, animate: false })
        }
        window.__scene.redraw()
        await new Promise((r) => setTimeout(r, 900))
        void room
      },
      mode,
      geo,
    )
  const shot = async (name) => {
    await sleep(500)
    await page.screenshot({ path: `${out}/${name}.png` })
    console.log('  saved', `${out}/${name}.png`)
  }

  const ids = ['probe', 'catheter', 'drill', 'craniotome', 'scalpel', 'bipolar', 'elevator', 'retractor'].filter((i) => !only.length || only.includes(i))
  const report = {}
  for (const theme of themes) {
    await page.evaluate((t) => window.__atlas.setState({ theme: t }), theme)
    for (const id of ids) {
      for (const dominant of ['right', 'left']) {
        if (dominant === 'left' && !['drill', 'scalpel', 'bipolar'].includes(id)) continue
        const geo = await setup(id, { dominant })
        geo.left = dominant === 'left'
        const a = await audit()
        report[`${id}/${dominant}`] = a
        const d = a?.dominant,
          s = a?.second
        check(
          !!d && d.afterFlatteningInside === 0 && d.worstMm < 1.5,
          `${id} (${dominant}): pad compression ${d?.insideInstrument} verts > 0.3 mm, deepest ${d?.worstMm} mm; inside after flattening: ${d?.afterFlatteningInside} (${d?.afterFlatteningWorstMm} mm)`,
        )
        check(!!d && d.insideScalp === 0 && (!s || s.insideScalp === 0), `${id} (${dominant}): hands inside the scalp: ${d?.insideScalp} + ${s?.insideScalp ?? '-'}`)
        console.log(`    tris ${a?.trianglesTotal}  slide ${d?.slideMm} mm  roll ${d?.rollDeg}°  scalp clearance ${d?.minScalpClearMm} mm`)
        if (shots && dominant === 'right') {
          // The close-up shows the grip alone: the other hand would stand in front of it.
          const second = (v) => page.evaluate((v) => window.__hands3d.getState().set({ second: v }), v)
          await second('none')
          await camTo('close', geo)
          await shot(`${id}-close-${theme}`)
          await camTo('top', geo)
          await shot(`${id}-top-${theme}`)
          await second('suction')
          for (const mode of ['surgeon', 'micro']) {
            await camTo(mode, geo)
            await shot(`${id}-${mode}-${theme}`)
          }
        } else if (shots && id === 'drill') {
          await camTo('close', geo)
          await shot(`${id}-left-close-${theme}`)
        }
      }
    }
  }
  // Changing hands must not leave the previous instrument behind.
  for (const dominant of ['right', 'left', 'right']) await setup('scalpel', { dominant })
  await setup('bipolar', { dominant: 'right' })
  const held = await page.evaluate(() =>
    window.__orMode
      .tools()
      .hands.group.children.map((c) => c.name)
      .filter((n) => n.startsWith('held-'))
      .sort(),
  )
  check(held.join() === 'held-bipolar,held-suction', `after switching hands only the held instruments stay: ${held.join(', ')}`)
  // Squeezed forceps and suction with the vent open.
  if (shots && (!only.length || only.includes('bipolar'))) {
    const geo = await setup('bipolar', { squeeze: true })
    check(!!(await audit())?.dominant, 'bipolar squeezed audit')
    await camTo('close', geo)
    await shot('bipolar-squeezed-close-dark')
    const a = await audit()
    check(
      a.dominant.afterFlatteningInside === 0,
      `bipolar squeezed: pad compression ${a.dominant.insideInstrument} verts, deepest ${a.dominant.worstMm} mm; inside after flattening ${a.dominant.afterFlatteningInside}`,
    )
  }
  if (args.includes('--ui')) {
    const geo = await setup('scalpel', {})
    await camTo('surgeon', geo)
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('.or-row .or-label')].find((e) => /Hands|Qo'llar/.test(e.textContent))
      el?.scrollIntoView({ block: 'start' })
    })
    await shot('panel')
  }
  // Frame cost: CPU time of one instrument move, with and without the hands.
  const cost = () =>
    page.evaluate(() => {
      const eng = window.__orMode.tools()
      const V = window.__scene.camera.position.constructor
      const tip = eng.hands.tip.clone()
      const dir = eng.hands.dir.clone()
      const t0 = performance.now()
      for (let i = 0; i < 60; i++) eng.setInput(tip.clone().add(new V((i % 10) * 0.3, 0, 0)), dir)
      return (performance.now() - t0) / 60
    })
  await setup('drill', {})
  const withHands = await cost()
  await page.evaluate(() => window.__hands3d.getState().set({ on: false }))
  await sleep(400)
  const without = await cost()
  console.log(`  ToolEngine.setInput: ${withHands.toFixed(2)} ms/move with hands, ${without.toFixed(2)} ms without (headless CPU; Mac FPS not measured)`)
  fs.writeFileSync(`${out}/audit.json`, JSON.stringify(report, null, 1))
} catch (e) {
  console.error(e)
  failed = true
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
