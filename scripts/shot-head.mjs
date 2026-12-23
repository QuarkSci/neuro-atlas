#!/usr/bin/env node
/**
 * Layered scalp and incision of the operative field, headless: the three procedures (timing, soft tissue, opening order), the study view,
 * the hook from the EVD incision step, and three screenshots of the Kocher wound.
 *
 *   NA_URL=http://localhost:3021/ node scripts/shot-head.mjs <out-dir>
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'head-out'
const url = process.env.NA_URL ?? 'http://localhost:3019/'
fs.mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  // NA_GPU=1: the Mac's own GPU (several times faster).
  args: [...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--no-sandbox', '--hide-scrollbars'],
  protocolTimeout: 600000,
})
let failed = false
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
  if (!ok) failed = true
}
const f = (x, n = 2) => (typeof x === 'number' ? x.toFixed(n) : String(x))
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => {
    console.error('[page error]', e.message)
    failed = true
  })
  page.on('console', (m) => m.type() === 'error' && console.error('[console]', m.text()))
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 180000 })
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  check(await page.evaluate(() => window.__orMode.enterOR()), 'operating room on')
  const shot = async (name) => {
    await new Promise((r) => setTimeout(r, 1800))
    await page.screenshot({ path: `${out}/${name}.png` })
  }

  const R = await page.evaluate(async () => {
    const fl = window.__orMode.field()
    const res = { have: !!fl, plans: {} }
    if (!fl) return res
    for (const id of ['kocher', 'frontal', 'pterional']) {
      const t0 = performance.now()
      const ok = fl.plan(id)
      const ms = performance.now() - t0
      const r0 = fl.report()
      const c = fl.proc.incision[Math.floor(fl.proc.incision.length / 2)]
      // Just inside the flap (or on the line): closed while marking, open once the scalp is reflected.
      const inside = fl.proc.type === 'linear' ? c : fl.proc.bone.reduce((x, q) => [x[0] + q[0] / fl.proc.bone.length, x[1] + q[1] / fl.proc.bone.length], [0, 0])
      const at = fl.frame.point(inside[0], inside[1], fl.grid.scalp(...inside))
      fl.setStep('incision', 1)
      const uncut = !fl.isOpen('skin', at)
      fl.setStep(fl.proc.steps[2], 1)
      const open = fl.isOpen('skin', at)
      res.plans[id] = { ok, ms, soft: r0.softMm, incision: r0.incisionMm, uncut, open, mm2: fl.report().skinOpenMm2, steps: fl.proc.steps.length, skull: fl.skullNeeded }
    }
    const room = window.__orMode.activeRoom()
    fl.setStudy(true)
    res.studyHidden = !fl.group.visible
    fl.setStudy(false)
    res.back = fl.group.visible
    fl.close()
    res.closed = !fl.active && !!room
    return res
  })
  check(R.have, 'the operative field exists in the room')
  for (const [id, r] of Object.entries(R.plans)) {
    check(r.ok && r.ms < 3000, `${id}: planned in ${f(r.ms, 0)} ms, ${r.steps} steps, incision ${f(r.incision, 0)} mm`)
    check(r.soft > 2 && r.soft < 14, `${id}: soft tissue ${f(r.soft)} mm at the site (provisional)`)
    check(r.uncut && r.open && r.mm2 > 400 && r.skull, `${id}: skin closed until reflected, then open ${f(r.mm2, 0)} mm²`)
  }
  check(R.studyHidden && R.back, 'study view hides the local opening and gives it back')
  check(R.closed, 'closing removes the field')

  // The hook: the EVD session reaching the incision step plans the Kocher incision at the mark.
  const H = await page.evaluate(async () => {
    const s = window.__orMode.evd().session
    const fl = window.__orMode.field()
    s.begin({ level: 1, side: 'right', laser: true })
    s.setPosition({ side: 'right', neutralHead: true, headUp30to45: true, coagAndAntibiotic: true })
    s.confirm('position')
    s.placeMark(s.snapshot().kocher.entry)
    const before = fl.active
    s.confirm('mark')
    return { before, step: s.snapshot().step, active: fl.active, proc: fl.report()?.procedure }
  })
  check(H.step === 'incision' && H.active && H.proc === 'kocher', 'EVD incision step plans the Kocher incision')

  await page.evaluate(async () => {
    const { useOR } = await import('/src/or/useOR.ts')
    useOR.setState({ camera: 'microscope' })
  })
  for (const [name, step, p] of [
    ['1-line', 'incision', 1],
    ['2-layers', 'periost', 0.5],
    ['3-bone', 'periost', 1],
  ]) {
    await page.evaluate(
      (step, p) => {
        window.__orMode.field().setStep(step, p)
        window.__orMode.applyCamera('microscope', false)
      },
      step,
      p,
    )
    await shot(name)
  }
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
