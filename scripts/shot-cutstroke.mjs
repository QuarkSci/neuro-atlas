#!/usr/bin/env node
/**
 * The stroke on the cut faces of the 3D model: node scripts/shot-cutstroke.mjs <dir> [--phone] [--only acha,pons]
 * Every sequence is compared, point by point, with the three-plane viewer's own picture of the same plane (mriStroke.ts, drawStroke).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const dir = process.argv[2]
mkdirSync(dir, { recursive: true })
const phone = process.argv.includes('--phone')
const url = process.env.NA_URL ?? 'http://localhost:3025/'
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars'],
})
const p = await b.newPage()
let bad = 0
const check = (ok, text) => {
  if (!ok) bad++
  console.log(ok ? 'ok  ' : 'FAIL', text)
}
p.on('pageerror', (e) => check(false, `page error ${e.message}`))
p.on('console', (m) => m.type() === 'error' && check(false, `console ${m.text().slice(0, 600)}`))
await p.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { width: 1280, height: 860 })
await p.evaluateOnNewDocument(() => {
  localStorage.setItem('na:theme', 'light')
  localStorage.setItem('na:lang', 'uz')
})
await p.goto(url)
await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 60000 })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const picture = async (n) => {
  await p.evaluate(async () => {
    __scene.dirty = true
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
  })
  const shot = await p.screenshot({ encoding: 'base64' })
  if (n) writeFileSync(`${dir}/${n}.png`, Buffer.from(shot, 'base64'))
  return shot
}
// The first T1 is a file of its own: until it arrives the app rightly shows tissue and says so.
const press = async (t) => {
  await p.evaluate((t) => [...document.querySelectorAll('.planes-panel .cut-face button')].find((x) => x.textContent.trim() === t).click(), t)
  await p.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
  })
  await p.waitForFunction(() => __mri.getState().cut === 'ready', { timeout: 30000 })
}
await p.evaluate(() => {
  __atlas.setState({ sidebar: false })
  __atlas.getState().setMode('stroke')
})
await p.waitForFunction(() => __stroke.getState().status === 'ready', { timeout: 30000 })
await wait(1500)
await p.click('[data-opens="cutaway"]')
await p.waitForFunction(() => __atlas.getState().clip.axial.enabled && __atlas.getState().clip.sagittal.mm < -5, { timeout: 30000 })
await wait(2500)
await picture('1-tissue')
await press('DWI')
await p.waitForFunction(() => __mri.getState().cut === 'ready' && __scene.mriHead !== null, { timeout: 30000 })
await wait(700)
await picture('2-dwi')
await p.evaluate(() => __stroke.getState().setBorder(false))

/** Mean and worst difference (grey levels) between the screen and the viewer's picture, inside and outside the infarct. */
const compare = (shot, kind, axis, step = 5, flat = 10) =>
  p.evaluate(
    async (shot, kind, axis, step, flat) => {
      const V = await import('/src/scene/mriVolume.ts')
      const S = await import('/src/scene/mriStroke.ts')
      const P = await import('/src/scene/mriPlan.ts')
      const D = await import('/src/data/strokeMri.ts')
      const A = await import('/src/data/stroke.ts')
      const [scan, mask, fed] = await Promise.all([V.loadScan(kind === 't1' ? 't1' : 't2'), S.loadMask(), P.loadFed()])
      const st = __stroke.getState()
      const at = A.place(st.artery, st.side, st.branch, st.mm)
      const lesion = S.lesionOf(fed, at.first, at.last)
      const id = { 0: 'sagittal', 1: 'coronal', 2: 'axial' }[axis]
      const plane = [0, 0, 0]
      plane[axis] = __atlas.getState().clip[id].mm
      const { w, h } = V.PLANES[id]
      const draw = (l) => {
        const cv = document.createElement('canvas')
        cv.width = w
        cv.height = h
        S.drawStroke(cv, scan, mask, kind, l, D.lookAt(st.hours), id, plane)
        return cv.getContext('2d').getImageData(0, 0, w, h).data
      }
      const want = draw(lesion),
        whole = draw(null)
      const img = new Image()
      img.src = `data:image/png;base64,${shot}`
      await img.decode()
      const cv = document.createElement('canvas')
      cv.width = img.width
      cv.height = img.height
      const g = cv.getContext('2d')
      g.drawImage(img, 0, 0)
      const px = g.getImageData(0, 0, cv.width, cv.height).data
      const r = __scene.host.getBoundingClientRect()
      const k = devicePixelRatio
      const T = __scene.controls.target.constructor
      const n = { stray: 0, line: 0, ill: 0, well: 0, dIll: 0, dWell: 0, worst: [] }
      for (let j = 4; j < h - 4; j += step)
        for (let i = 4; i < w - 4; i += step) {
          const o = (j * w + i) * 4
          // Flat spots only: the screen is coarser than the scan, an edge there says nothing.
          let lo = 255,
            hi = 0
          for (let y = -2; y <= 2; y++)
            for (let x = -2; x <= 2; x++) {
              const v = want[o + (y * w + x) * 4]
              lo = Math.min(lo, v)
              hi = Math.max(hi, v)
            }
          if (hi - lo > flat) continue
          const m = V.fromPicture(id, [i + 0.5, j + 0.5], plane)
          if (__scene.mri.at({ x: -m[0], y: m[2], z: m[1] }, false) === null || whole[o] + want[o] < 6) continue
          const q = new T(-m[0], m[2], m[1]).project(__scene.camera)
          const X = r.left + ((q.x + 1) / 2) * r.width,
            Y = r.top + ((1 - q.y) / 2) * r.height
          if (document.elementFromPoint(X, Y)?.tagName !== 'CANVAS') continue
          const s = (Math.round(Y * k) * cv.width + Math.round(X * k)) * 4
          // The border is the only purple there is: near the infarct it belongs, elsewhere it is a stray line.
          if (px[s + 2] - px[s + 1] > 30) {
            let near = false
            for (let y = -8; y <= 8 && !near; y += 2)
              for (let x = -8; x <= 8 && !near; x += 2) near = Math.abs((want[o + (y * w + x) * 4] ?? 0) - (whole[o + (y * w + x) * 4] ?? 0)) > 2
            n[near ? 'line' : 'stray']++
          }
          const d = Math.abs(px[s] - want[o])
          const ill = Math.abs(want[o] - whole[o]) > 4
          n[ill ? 'ill' : 'well']++
          n[ill ? 'dIll' : 'dWell'] += d
          n.worst.push(d)
        }
      n.worst.sort((a, b) => a - b)
      return {
        stray: n.stray,
        line: n.line,
        ill: n.ill,
        well: n.well,
        dIll: n.dIll / Math.max(1, n.ill),
        dWell: n.dWell / Math.max(1, n.well),
        p95: n.worst[Math.floor(n.worst.length * 0.95)],
      }
    },
    shot,
    kind,
    axis,
    step,
    flat,
  )
const large = ['ica', 'mca', 'aca', 'pca']
const only = process.argv.includes('--only') && process.argv[process.argv.indexOf('--only') + 1].split(',')
const all = await p.evaluate(async () => (await import('/src/data/stroke.ts')).ARTERY_IDS)
const cases = phone
  ? [{ artery: 'mca', axis: 2, hours: [24] }]
  : [
      { artery: 'mca', axis: 2, hours: [3, 24, 180 * 24] },
      { artery: 'mca', axis: 1, hours: [24] },
      ...all.filter((a) => a !== 'mca').map((artery) => ({ artery, axis: 2, hours: [24, 180 * 24] })),
    ]
for (const c of cases.filter((c) => !only || only.includes(c.artery))) {
  await p.evaluate((c) => {
    if (__stroke.getState().artery !== c.artery) __stroke.getState().setArtery(c.artery)
    const a = __atlas.getState()
    a.setClipAxis('axial', { enabled: c.axis === 2 })
    a.setClipAxis('coronal', { enabled: c.axis === 1 })
    a.setView(c.axis === 1 ? 'front' : 'bottom')
  }, c)
  await wait(2200)
  await press('DWI')
  await p.evaluate(() => {
    __stroke.getState().setHours(24)
    __stroke.getState().setBorder(true)
  })
  const lined = await compare(await picture(`${c.artery}-${c.axis}-border`), 'dwi', c.axis, 1, 255)
  // A handful may shine through the hairline between the two halves of the cerebellum; a stray line has hundreds.
  check(lined.line > 20 && lined.stray < 12, `${c.artery}, axis ${c.axis}: border ${lined.line} points, ${lined.stray} astray`)
  await p.evaluate(() => __stroke.getState().setBorder(false))
  for (const hours of c.hours) {
    await p.evaluate((h) => __stroke.getState().setHours(h), hours)
    for (const kind of ['dwi', 'adc', 'flair', 't2', 't1']) {
      await press(kind.toUpperCase())
      const name = `${c.artery}-${['', 'cor', 'ax'][c.axis]}-${hours}h-${kind}`
      const shot = await picture(name)
      let r = await compare(shot, kind, c.axis, large.includes(c.artery) ? 5 : 3)
      // A small old infarct is all rim: nowhere flat, so its slopes are compared instead.
      if (!r.ill && hours > 3) r = await compare(shot, kind, c.axis, 1, 45)
      const early = hours <= 3 && ['flair', 't2', 't1'].includes(kind)
      check(
        r.well > 60 && (early || r.ill > (large.includes(c.artery) && !phone ? 40 : 2)) && r.dIll < 4 && r.dWell < 4 && r.p95 < 12,
        `${name}: infarct ${r.ill} points, off by ${r.dIll.toFixed(1)}; healthy ${r.well}, off by ${r.dWell.toFixed(1)}; 95 % within ${r.p95} of 255`,
      )
    }
  }
}
const speed = (what) =>
  p.evaluate(async (what) => {
    const o = []
    const s = __stroke.getState()
    for (let i = 0; i < 30; i++) {
      const a = performance.now()
      if (what === 'time') s.setHours(2 + i * 100)
      else if (what === 'clot') s.setMm(i / 2)
      else __atlas.getState().setClipAxis('axial', { mm: i - 5 })
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      o.push(performance.now() - a)
    }
    return o.sort((a, b) => a - b)[15]
  }, what)
await p.evaluate(() => {
  __stroke.getState().setArtery('mca')
  __atlas.getState().setClipAxis('axial', { enabled: true })
  __atlas.getState().setClipAxis('coronal', { enabled: false })
})
await wait(1500)
const old = await speed('clot')
check(old < 60, `clot slider, half a year old: ${old.toFixed(0)} ms per two frames`)
// While the clot moves the hollow lags behind; once it rests it must be the true one.
await press('FLAIR')
await wait(900)
const rested = await compare(await picture('8-rested'), 'flair', 2)
check(rested.ill > 2 && rested.dIll < 4 && rested.p95 < 12, `clot at rest after a drag: infarct ${rested.ill} points, off by ${rested.dIll.toFixed(1)}, 95 % within ${rested.p95}`)
await press('DWI')
await p.evaluate(() => __stroke.getState().setHours(24))
for (const what of ['clot', 'plane', 'time']) {
  const ms = await speed(what)
  check(ms < 60, `${what} slider: ${ms.toFixed(0)} ms per two frames`)
}
// Leaving the stroke leaves nothing of it on the cut.
await p.evaluate(() => {
  __atlas.getState().setCutFace('dwi')
  __atlas.getState().setMode('explode')
  __atlas.getState().setCutaway(true)
})
await wait(1800)
const after = await p.evaluate(() => ({ key: __scene.mriKey, buttons: [...document.querySelectorAll('.planes-panel .cut-face .seg button')].map((x) => x.textContent) }))
check(after.key.includes('@t2:false') && !after.buttons.includes('DWI'), `after the stroke: ${after.key.split('@')[1]}, ${after.buttons.slice(0, 3).join(' | ')}`)
await picture('9-after')
await b.close()
console.log(bad ? `${bad} problems` : 'all ok')
process.exit(bad ? 1 : 0)
