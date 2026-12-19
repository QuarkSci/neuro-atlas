#!/usr/bin/env node
/**
 * RL-A A-3 provisional membrane layers, headless: LayerStack (dura, arachnoid, CSF under the bone), the local dura opening of the operative field,
 * the bone-to-cortex gap map, and three screenshots (dura closed, opened with the flap back, brain with CSF and arachnoid only).
 *
 *   NA_URL=http://localhost:3021/ node scripts/shot-layers.mjs <out-dir>
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'layers-out'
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
    const an = window.__orMode.anatomy()
    const room = window.__orMode.activeRoom()
    const res = { have: !!an && !!window.__orMode.field() }
    if (!res.have) return res
    res.buildMs = an.buildMs
    res.kinds = an.layers.map((l) => `${l.kind}:${l.mesh.geometry.getAttribute('position').count}`)
    res.bvh = an.layers.every((l) => !!l.mesh.geometry.boundsTree)
    res.unpickable = an.layers.every((l) => {
      const hits = []
      l.mesh.raycast({}, hits)
      return hits.length === 0
    })
    // Grid coverage and the gap map.
    const csv = an.gapCsv().split('\n')
    res.gapRows = csv.length - 1
    const gaps = csv.slice(1).map((r) => +r.split(',')[5])
    res.gapMin = Math.min(...gaps)
    res.gapMean = gaps.reduce((a, b) => a + b, 0) / gaps.length
    // Layer visibility by skin.
    const vis = () => Object.fromEntries(an.layers.map((l) => [l.kind, l.mesh.visible]))
    res.visBone = (an.setSkin('bone'), vis())
    res.visOff = (an.setSkin('off'), vis())
    an.setLayer('dura', true)
    res.visOffDura = vis()
    an.setLayer('dura', undefined)
    an.setSkin('bone')
    // Dura opening: the local opening of the operative field.
    const fl = window.__orMode.field()
    res.planned = fl.plan('pterional')
    fl.setStep('boneoff', 1)
    res.centreUv = fl.proc.dura[0].pts.reduce((x, q, _, l) => [x[0] + q[0] / l.length, x[1] + q[1] / l.length], [0, 0])
    const at = fl.frame.point(res.centreUv[0], res.centreUv[1], fl.grid.inner(...res.centreUv))
    res.shut = !fl.isOpen('dura', at)
    res.boneOpen = fl.isOpen('bone', at)
    fl.setStep('duracut', 0.5)
    res.cutting = !fl.isOpen('dura', at)
    fl.setStep('duraflap', 1)
    res.open = fl.isOpen('dura', at)
    res.rep = fl.report()
    fl.setStep('boneoff', 1)
    res.shutAgain = !fl.isOpen('dura', at)
    fl.close()
    res.closed = !fl.active
    return res
  })
  check(R.have, 'LayerStack and DuraOpening exist in the room')
  if (R.have) {
    console.log(`  build ${f(R.buildMs, 0)} ms; layers ${R.kinds.join(', ')}`)
    check(R.kinds.length === 3 && R.bvh, 'three layers, each with a BVH (the audit reads them)')
    check(R.unpickable, 'layers are not pickable')
    check(R.gapRows > 5000, `gap map has ${R.gapRows} cells`)
    console.log(`  bone→cortex gap: min ${f(R.gapMin)} mean ${f(R.gapMean)} mm`)
    check(R.visBone.dura && R.visBone.arachnoid && R.visBone.csf, 'bone skin: dura, arachnoid and CSF shown')
    check(!R.visOff.dura && R.visOff.arachnoid && R.visOff.csf, 'brain-only skin: dura hidden, films shown')
    check(R.visOffDura.dura, 'dura can be forced on over the brain')
    check(R.planned && R.shut && R.boneOpen, 'bone window open, dura still closed')
    check(R.cutting, 'half the dural incision: nothing open yet')
    check(R.open && R.rep.duraWindowMm2 > 300, `dura reflected: window ${f(R.rep.duraWindowMm2, 0)} mm²`)
    check(Number.isFinite(R.rep.gapMm) && R.rep.gapMm > 0, `bone → cortex under the window ${f(R.rep.gapMm)} mm`)
    check(R.shutAgain && R.closed, 'back one step the dura is closed again; closing removes the field')
  }

  // Screenshots from the microscope view: the pterional opening, dura closed, reflected, arachnoid open.
  for (const [name, step] of [
    ['1-dura-closed', 'boneoff'],
    ['2-dura-open', 'duraflap'],
    ['3-arachnoid-open', 'arach'],
  ]) {
    await page.evaluate((step) => {
      const fl = window.__orMode.field()
      if (!fl.active) fl.plan('pterional')
      fl.setStep(step, 1)
      window.__orMode.applyCamera('microscope', false)
    }, step)
    await shot(name)
  }
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
