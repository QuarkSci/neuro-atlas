#!/usr/bin/env node
/**
 * RL-D2 trauma craniotomy, headless, driven like a surgeon would: the panel's own buttons and real mouse events on the canvas (press, drag,
 * hold). One screenshot per step, numeric checks on the way, then the errors (artery cut, burr plunge, fast craniotome), undo, jump, exit.
 *
 *   NA_URL=http://localhost:3024/ node scripts/shot-craniotomy.mjs <out-dir> [--quick] [--lang uz|en] [--turn 30]
 *
 * The page is laid out at 1286×800 CSS px and captured at 0.7 → 900×560 images.
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const args = process.argv.slice(2)
const out = args[0] && !args[0].startsWith('--') ? args[0] : 'craniotomy-out'
const quick = args.includes('--quick')
const lang = args.includes('--lang') ? args[args.indexOf('--lang') + 1] : 'uz'
const url = process.env.NA_URL ?? 'http://localhost:3019/'
fs.mkdirSync(out, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0,
  fail = 0
const check = (ok, msg) => {
  ok ? pass++ : fail++
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
}

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 600000,
  // NA_GPU=1: the Mac's own GPU (several times faster, and free of the software rasterizer's sliver artefacts).
  args: [
    ...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--no-sandbox',
    '--hide-scrollbars',
  ],
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1286, height: 800, deviceScaleFactor: 0.7 })
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && console.error('[console]', m.text()))
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })
  const before = await page.evaluate((lang) => {
    const a = window.__atlas.getState()
    a.setLang?.(lang)
    const s = window.__scene
    return { visible: [...a.visible], pos: s.camera.position.toArray(), children: s.scene.children.length, clips: s.renderer.domElement.style.cursor }
  }, lang)
  if (!(await page.evaluate(() => window.__orMode.enterOR()))) throw new Error('operating room did not open')
  await page.waitForFunction(() => window.__orMode.real()?.pial, { timeout: 60000 })
  // Choose the procedure in the panel.
  const opened = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.or-panel .or-chip')].find((x) => /Travma kraniotomiyasi|Trauma craniotomy/.test(x.textContent))
    b?.click()
    return !!b
  })
  check(opened, 'the procedure is in the panel')
  await page.waitForFunction(() => window.__orMode.trauma(), { timeout: 60000 })
  // --turn 0|30|60: the same operation with the head turned less or more than the usual 45°.
  if (args.includes('--turn')) {
    const deg = +args[args.indexOf('--turn') + 1]
    await page.evaluate((d) => [...document.querySelectorAll('[data-turn] .seg button')].find((b) => b.textContent === `${d}°`)?.click(), deg)
    check(await page.evaluate((d) => window.__orMode.activeRoom().headTurn === d, deg), `the head is turned ${deg}°`)
  }
  await page.evaluate(() => window.__orMode.applyCamera('surgeon', false))
  await sleep(2500)

  const view = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__orMode.trauma().view())))
  const todo = async () => {
    const v = await view()
    return v.steps[v.todo] ?? 'done'
  }
  let n = 0
  const shot = async (name) => {
    await page.mouse.move(1270, 20)
    await page.evaluate(() => window.__scene.redraw())
    await sleep(900)
    await page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` })
  }
  /** Patch points → client pixels on the surface the step works on. */
  const px = (pts, which) =>
    page.evaluate(
      (pts, which) => {
        const f = window.__orMode.field(),
          s = window.__scene
        const r = f.surface(which)
        const b = s.renderer.domElement.getBoundingClientRect()
        s.camera.updateMatrixWorld()
        return pts.map(([u, v]) => {
          const q = f.frame.point(u, v, r(u, v)).project(s.camera)
          const x = b.left + ((q.x + 1) / 2) * b.width,
            y = b.top + ((1 - q.y) / 2) * b.height
          return [x, y, document.elementFromPoint(x, y) === s.renderer.domElement]
        })
      },
      pts,
      which,
    )
  /** A real drag through patch points; `ms` between moves. */
  const drag = async (pts, which, { ms = 0, steps = 2, hold = true, mid = null } = {}) => {
    const p = await px(pts, which)
    const covered = p.filter((q) => !q[2]).length
    if (covered) console.log(`  (${covered}/${p.length} points are under another element)`)
    await page.mouse.move(p[0][0], p[0][1])
    await page.mouse.down()
    const half = p.length >> 1
    for (const [i, q] of p.slice(1).entries()) {
      await page.mouse.move(q[0], q[1], { steps })
      if (ms) await sleep(ms)
      if (mid && i === half) await mid()
      else if (mid && i % 4 === 1) await sample()
    }
    if (hold) await page.mouse.up()
  }
  // ── The hands (RL-C2) ────────────────────────────────────────────
  /** Every vertex of both gloves against the field, the instruments and each other, now. */
  const worst = {}
  const sample = async () => {
    const a = await page.evaluate(() => {
      const h = window.__orMode.tools().hands
      return h.group.visible ? { ...h.audit(), live: window.__orMode.trauma().rig.live } : null
    })
    if (!a?.dominant) return null
    for (const d of [a.dominant, a.second].filter(Boolean)) {
      const w = (worst[d.instrument] ??= { n: 0, field: 99, glove: 0, mate: 99, sight: 99, inside: 0, rest: 0, wrist: 0, angle: [999, 0] })
      if (d.minScalpClearMm < 0.4)
        console.log(`    near the field: ${d.instrument} ${d.minScalpClearMm} mm at ${d.nearestBone}, slide ${d.slideMm}, roll ${d.rollDeg}, rest ${d.restMm}`)
      w.n++
      w.field = Math.min(w.field, d.minScalpClearMm)
      w.inside = Math.max(w.inside, d.insideScalp)
      w.glove = Math.max(w.glove, d.afterFlatteningInside)
      w.mate = Math.min(w.mate, d.otherHandMm)
      w.sight = Math.min(w.sight, d.sightMm)
      w.rest += d.restMm !== null ? 1 : 0
      w.wrist = Math.max(w.wrist, d.wristDeg)
      if (d === a.dominant) w.angle = [Math.min(w.angle[0], a.live.angle), Math.max(w.angle[1], a.live.angle)]
    }
    return a
  }
  const handShot = (name) => async () => {
    const a = await sample()
    check(!!a, `hands: ${name} is in the hand${a ? ` (${await page.evaluate(() => document.querySelector('.cranio-grip output')?.textContent ?? '')})` : ''}`)
    await page.evaluate(() => window.__scene.redraw())
    await sleep(250)
    await page.screenshot({ path: `${out}/hand-${name}.png` })
    if (!args.includes('--no-close')) await closeUp(name)
  }
  /** The grip from beside the hand, square to the instrument's plane (the rings), without the panel and the line-of-sight fade. */
  const closeUp = async (name) => {
    const url = await page.evaluate(async () => {
      const { fade } = await import('/src/or/hands3d/glove.ts')
      const s = window.__scene,
        h = window.__orMode.tools().hands,
        slot = h.slots.dom
      if (!slot.driven) return null
      const V = s.camera.position.constructor
      const y = new V(0, 1, 0).applyQuaternion(slot.driven.quat),
        z = new V(0, 0, 1).applyQuaternion(slot.driven.quat)
      const mid = slot.driven.tip.clone().addScaledVector(y, h.gripHeight() + 8)
      const palm = new V(0, -1, 0).applyQuaternion(slot.hand.root.quaternion)
      const back = s.camera.position.clone().sub(mid).normalize()
      const under = z.multiplyScalar(Math.sign(z.dot(palm)) || 1)
      const cams = [under.clone().addScaledVector(back, 0.35), back.clone().addScaledVector(y, 0.2), under.clone().addScaledVector(back, 0.8).addScaledVector(s.camera.up, -0.3)]
      // A lamp at the camera: the underside of the grip lies in its own shadow.
      let lamp = null
      s.scene.traverse((o) => (lamp ??= o.isDirectionalLight ? o.clone() : null))
      if (lamp) {
        lamp.castShadow = false
        lamp.intensity = 1.6
        s.scene.add(lamp, lamp.target)
      }
      const cam = s.camera.clone(),
        keep = h.updateFade
      cam.fov = 24
      cam.near = 20
      cam.updateProjectionMatrix()
      h.updateFade = () => (fade.core.value = 0)
      const urls = cams.map((d) => {
        cam.position.copy(mid).addScaledVector(d.normalize(), 520)
        cam.lookAt(mid)
        cam.updateMatrixWorld()
        lamp?.position.copy(cam.position)
        lamp?.target.position.copy(mid)
        lamp?.target.updateMatrixWorld()
        s.renderer.render(s.scene, cam)
        return s.renderer.domElement.toDataURL('image/png')
      })
      if (lamp) s.scene.remove(lamp, lamp.target)
      h.updateFade = keep
      h.updateFade()
      s.redraw()
      return urls
    })
    for (const [i, u] of (url ?? []).entries()) fs.writeFileSync(`${out}/close-${name}-${['side', 'top', 'low'][i]}.png`, Buffer.from(u.split(',')[1], 'base64'))
  }
  const click = (sel) => page.evaluate((sel) => (document.querySelector(sel)?.click(), !!document.querySelector(sel)), sel)
  const act = async (name) => {
    const s = await todo()
    check(await click('[data-act]'), `${s}: button`)
    await page.waitForFunction((s) => !window.__orMode.trauma().view().busy && window.__orMode.trauma().step !== s, { timeout: 120000 }, s)
    await shot(name)
  }
  const plan = await page.evaluate(() => {
    const p = window.__orMode.field().proc
    return { incision: p.incision, burrs: p.burrs, bone: p.bone, dura: p.duraCuts }
  })
  const every = (p, k) => p.filter((_, i) => i % k === 0 || i === p.length - 1)

  // ── The operation, step by step ──────────────────────────────────
  await shot('start')
  check((await todo()) === 'drape', 'the first step is the drape')
  // Order: the incision cannot be made before its turn.
  await drag(every(plan.incision, 4), 'scalp')
  check((await todo()) === 'drape', 'a drag before its turn cuts nothing')
  await sleep(1500)
  await page.evaluate(() => window.__orMode.applyCamera('surgeon', false))
  await act('drape')
  await act('anaesthetic')

  const camBefore = await page.evaluate(() => window.__scene.camera.position.toArray())
  const line = every(plan.incision, 2)
  await drag(line.slice(0, Math.floor(line.length / 2)), 'scalp', { mid: handShot('scalpel-a') })
  check((await view()).strokes === 1 && (await todo()) === 'incision', 'half the incision is drawn, the step is still open')
  await shot('incision-half')
  await drag(line.slice(Math.floor(line.length / 2) - 1), 'scalp', { mid: handShot('scalpel-b') })
  const camAfter = await page.evaluate(() => window.__scene.camera.position.toArray())
  check(Math.hypot(...camAfter.map((x, i) => x - camBefore[i])) < 0.01, 'the camera stays still while cutting')
  check((await todo()) === 'clips', `the incision is finished (${await todo()})`)
  let v = await view()
  check(
    Math.abs(v.measures.incisionMm - (await page.evaluate((p) => window.__orMode.field().arcMm(p, 'scalp'), plan.incision))) < 25,
    `incision ${v.measures.incisionMm.toFixed(0)} mm, base ${v.measures.baseMm.toFixed(0)}, height ${v.measures.heightMm.toFixed(0)}, artery ${v.measures.staMm.toFixed(1)} mm`,
  )
  check(!v.faults.some((f) => f.level === 'error'), `no error after a careful incision (${v.faults.map((f) => f.id).join(', ') || 'none'})`)
  await shot('incision')
  {
    const going = act('clips')
    await page.waitForFunction(() => window.__orMode.field().progress.clips > 0.3, { timeout: 60000 })
    await handShot('clips')()
    for (let i = 0; i < 8 && (await page.evaluate(() => window.__orMode.trauma().busy)); i++) await sample()
    await going
  }
  await act('flap')

  // The planned holes fit the flap that was really cut.
  plan.burrs = await page.evaluate(() => window.__orMode.trauma().plannedHoles())
  {
    // Frame cost with and without the hands: the drill hovers over the first hole; every frame is drawn and waited for (readPixels).
    const [[x, y]] = await px([plan.burrs[0]], 'bone')
    await page.mouse.move(x, y)
    const cost = () =>
      page.evaluate(async () => {
        const s = window.__scene,
          gl = s.renderer.getContext(),
          b = new Uint8Array(4)
        const t = []
        for (let i = 0; i < 90; i++) {
          const t0 = performance.now()
          s.renderer.render(s.scene, s.camera)
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)
          if (i >= 20) t.push(performance.now() - t0)
          if (i % 10 === 0) await new Promise((r) => setTimeout(r))
        }
        t.sort((p, q) => p - q)
        return { median: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], tris: s.renderer.info.render.triangles }
      })
    const set = (on) => page.evaluate((on) => window.__hands3d.setState({ on }), on)
    const on = await cost()
    await set(false)
    await page.mouse.move(x + 1, y)
    const off = await cost()
    await set(true)
    const f = (c) => `${c.median.toFixed(1)} / ${c.p95.toFixed(1)} ms, ${(c.tris / 1000).toFixed(0)}k triangles`
    console.log(`  frame (median / p95): hands on ${f(on)}; hands off ${f(off)}`)
  }
  for (const c of plan.burrs) {
    const [[x, y]] = await px([c], 'bone')
    await page.mouse.move(x, y)
    await page.mouse.down()
    if (c === plan.burrs[1]) {
      await page.waitForFunction(() => window.__orMode.trauma().view().strokes === 2 && window.__orMode.field().proc.burrDepth[1] > 0.45, { timeout: 60000 })
      await page.evaluate(() => window.__scene.redraw())
      await page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-burr-drilling.png` })
      await handShot('perforator')()
    } else await sample()
    await page
      .waitForFunction(() => window.__orMode.field().proc.burrDepth.at(-1) >= 1, { timeout: 20000 })
      .catch(async () =>
        check(
          false,
          `hole at ${c} px ${[x, y]}: ${await page.evaluate(() => `${document.querySelector('.cranio-msg')?.textContent} ${JSON.stringify(window.__orMode.field().proc.burrDepth)}`)}`,
        ),
      )
    await sleep(700)
    await page.mouse.up()
  }
  v = await view()
  check(v.measures.holes === plan.burrs.length && !v.faults.some((f) => f.id === 'plunge'), `${v.measures.holes} burr holes; the perforator stopped by itself`)
  await shot('burrholes')
  check(await click('[data-finish]'), 'on to the craniotome')
  check((await todo()) === 'saw', 'craniotome step')

  // Craniotome: hole to hole along the guide the scenario shows.
  const guide = await page.evaluate(() => {
    const t = window.__orMode.trauma()
    return t.plannedBone()
  })
  const near = (c) => guide.reduce((b, q, i) => (Math.hypot(q[0] - c[0], q[1] - c[1]) < Math.hypot(guide[b][0] - c[0], guide[b][1] - c[1]) ? i : b), 0)
  const stops = plan.burrs.map(near).sort((a, b) => a - b)
  for (let i = 0; i < stops.length; i++) {
    const a = stops[i],
      b = i + 1 < stops.length ? stops[i + 1] : stops[0] + guide.length
    const seg = []
    for (let k = a; k <= b; k++) seg.push(guide[k % guide.length])
    await drag(seg, 'bone', { ms: 45, steps: 3, mid: handShot(`craniotome-${i}`) })
    if (i === 1) await shot('craniotome-half')
  }
  check((await todo()) === 'boneoff', `the bone cut is closed (${await todo()})`)
  v = await view()
  check(
    v.measures.boneCm2 > 40,
    `bone flap ${v.measures.boneCm2?.toFixed(1)} cm², sinus ${v.measures.sinusMm?.toFixed(0)} mm, holes apart ${v.measures.gapsMm.map((x) => x.toFixed(0))}`,
  )
  check(!v.faults.some((f) => f.id === 'sawFast'), 'a steady craniotome tears nothing')
  await shot('craniotome')
  await act('boneflap-off')

  const cuts = await page.evaluate(() => window.__orMode.trauma().plannedDura())
  await drag(cuts[0], 'dura', { mid: handShot('scissors-a') })
  check((await todo()) === 'duracut' && (await view()).strokes === 1, 'first dural cut')
  await drag(cuts[1], 'dura', { mid: handShot('scissors-b') })
  check((await todo()) === 'duraflap', `cruciate cut made (${await todo()})`)
  v = await view()
  check(v.measures.duraCm2 / v.measures.boneCm2 > 0.3, `dural opening ${v.measures.duraCm2?.toFixed(1)} cm², cuff ${v.measures.cuffMm?.toFixed(1)} mm`)
  await shot('dura-cut')
  await act('brain-open')
  await page.evaluate(() => window.__orMode.applyCamera('microscope', false))
  await shot('brain-microscope')
  await page.evaluate(() => window.__orMode.applyCamera('surgeon', false))

  // No air between the layers: sampled over the bone window and the flap.
  const gaps = await page.evaluate(() => {
    const f = window.__orMode.field()
    let maxScalpBone = 0,
      minBone = 99,
      minDura = 99,
      samples = 0
    for (let u = -60; u <= 60; u += 5)
      for (let v = -60; v <= 60; v += 5) {
        const s = f.grid.scalp(u, v),
          o = f.grid.outer(u, v),
          i = f.grid.inner(u, v),
          d = f.surface('dura')(u, v)
        maxScalpBone = Math.max(maxScalpBone, Math.abs(s - o - f.depths(u, v).floor))
        minBone = Math.min(minBone, o - i)
        minDura = Math.min(minDura, o - d)
        samples++
      }
    return { maxScalpBone, minBone, minDura, samples }
  })
  check(
    gaps.maxScalpBone < 1 && gaps.minBone > 1 && gaps.minDura > 0.5,
    `layers touch: soft tissue to bone ≤ ${gaps.maxScalpBone.toFixed(2)} mm off, bone ≥ ${gaps.minBone.toFixed(1)} mm, dura ≥ ${gaps.minDura.toFixed(1)} mm under the outer table (${gaps.samples} points)`,
  )

  for (const [id, w] of Object.entries(worst)) {
    check(
      w.inside === 0 && w.glove === 0 && w.mate > -0.5,
      `${id}: ${w.n} poses, hand to field ≥ ${w.field} mm (${w.inside} vertices inside), in the instrument ${w.glove}, to the other hand ≥ ${w.mate} mm`,
    )
    console.log(`    sight line ≥ ${w.sight} mm, rests ${w.rest}/${w.n}, wrist ≤ ${w.wrist}°, shaft ${w.angle.map((x) => x.toFixed(0)).join('–')}°`)
  }

  await act('main-done')
  for (const s of ['dura-closed', 'bone-back', 'plates', 'skin-closed']) await act(s)
  check((await todo()) === 'done', 'the operation is finished')
  const sum = await page.evaluate(() => document.querySelector('.cranio')?.innerText ?? '')
  check(/cm²/.test(sum) && /doi/.test(sum), 'the summary lists measurements and sources')
  console.log(sum.split('\n').slice(-40).join(' | '))
  const move = await page.evaluate(() => {
    const m = [...window.__orMode.trauma().moveMs].sort((a, b) => a - b)
    return { n: m.length, median: m[m.length >> 1], p95: m[Math.floor(m.length * 0.95)] }
  })
  check(move.median < 8, `pointer move: median ${move.median?.toFixed(2)} ms, p95 ${move.p95?.toFixed(2)} ms (${move.n} moves)`)

  if (!quick) {
    // ── Errors and their consequences ──────────────────────────────
    const jump = async (s) => {
      await click(`[data-jump="${s}"]`)
      await sleep(400)
      check((await todo()) === s, `jump to ${s}`)
    }
    await jump('incision')
    // The same question mark shifted forward: it crosses the artery.
    const forward = line.map(([u, v], i) => (i < line.length * 0.45 ? [u + 15 * (1 - i / (line.length * 0.45)), v + 4] : [u, v]))
    await drag(forward, 'scalp')
    if ((await todo()) === 'incision') await click('[data-finish]')
    v = await view()
    check(
      v.faults.some((f) => f.id === 'sta'),
      `incision in front of the ear line cuts the artery (${v.faults.map((f) => f.id)})`,
    )
    await click('[data-undo]')
    v = await view()
    check((await todo()) === 'incision' && v.faults.length === 0, 'undo takes the incision and its fault back')

    await jump('burr')
    await page.evaluate(() => window.__orMode.trauma().setDrill('burr'))
    const [[x, y]] = await px([plan.burrs[0]], 'bone')
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page
      .waitForFunction(
        () =>
          window.__orMode
            .trauma()
            .view()
            .faults.some((f) => f.id === 'plunge'),
        { timeout: 60000 },
      )
      .catch(() => {})
    await page.mouse.up()
    v = await view()
    check(
      v.faults.some((f) => f.id === 'plunge'),
      'a burr held too long plunges through the dura',
    )

    // Dragged sideways while it turns, the perforator leans: the read-out and the fault follow.
    await jump('burr')
    await page.evaluate(() => window.__orMode.trauma().setDrill('perforator'))
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 66, y, { steps: 4 })
    await page.waitForFunction(() => window.__orMode.field().proc.burrDepth.at(-1) >= 1, { timeout: 30000 }).catch(() => {})
    await handShot('perforator-tilted')()
    await page.mouse.up()
    v = await view()
    check(
      v.faults.some((f) => f.id === 'tilt' && f.value > 15),
      `a tilted perforator is flagged (${v.faults.map((f) => `${f.id} ${f.value?.toFixed(0)}`)})`,
    )
    // Off with one key, and the bare instrument stays.
    await page.mouse.move(x, y)
    await page.keyboard.press('h')
    await page.mouse.move(x + 2, y + 2)
    const bare = await page.evaluate(() => ({ hands: window.__orMode.tools().hands.group.visible, tool: window.__orMode.trauma().overlay.tool('perforator').visible }))
    check(!bare.hands && bare.tool, 'H takes the hands away, the instrument stays')
    await page.keyboard.press('h')

    await jump('saw')
    const g = await page.evaluate(() => ({ bone: window.__orMode.trauma().plannedBone(), holes: window.__orMode.field().proc.burrs }))
    const i0 = g.bone.reduce(
      (b, q, i) => (Math.hypot(q[0] - g.holes[0][0], q[1] - g.holes[0][1]) < Math.hypot(g.bone[b][0] - g.holes[0][0], g.bone[b][1] - g.holes[0][1]) ? i : b),
      0,
    )
    await drag(
      [0, 6, 12, 18].map((k) => g.bone[(i0 + k) % g.bone.length]),
      'bone',
      { steps: 2 },
    )
    v = await view()
    check(
      v.faults.some((f) => f.id === 'sawFast'),
      'a craniotome pushed fast tears the dura',
    )
    await shot('faults')
    await jump('main')
  }

  // ── Leaving restores the atlas ───────────────────────────────────
  await page.evaluate(() => window.__orMode.exitOR())
  await sleep(1200)
  const after = await page.evaluate(() => {
    const a = window.__atlas.getState(),
      s = window.__scene
    return { visible: [...a.visible], pos: s.camera.position.toArray(), children: s.scene.children.length, trauma: !!window.__orMode.trauma() }
  })
  check(
    after.visible.join() === before.visible.join() && after.children === before.children && !after.trauma,
    `the atlas is restored (${before.children} → ${after.children} objects)`,
  )
  check(Math.hypot(...after.pos.map((x, i) => x - before.pos[i])) < 1, 'the camera is back')
} catch (e) {
  fail++
  console.error('✗', e)
} finally {
  await browser.close()
}
console.log(`${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
