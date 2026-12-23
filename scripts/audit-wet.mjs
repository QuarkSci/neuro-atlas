#!/usr/bin/env node
/**
 * The wet-tissue shader in company: (1) with the operative-field mask and the bone cutout on one material, in both orders, every patch still does its
 * work and no shader fails; (2) a material patched on a second visit is bound to its new uniforms; (3) in the trauma craniotomy cortex, vessels, dura
 * and the flap's underside carry it, no atlas material does, and nothing of it is left after leaving the room.
 *   NA_URL=http://localhost:3024/ NA_GPU=1 scripts/or-lock.sh node --import ./scripts/or-preload.mjs scripts/audit-wet.mjs
 */
import puppeteer from 'puppeteer-core'

let pass = 0,
  fail = 0
const check = (ok, msg) => {
  ok ? pass++ : fail++
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
}
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars'],
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1286, height: 800, deviceScaleFactor: 0.7 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 600)))
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })

  const r = await page.evaluate(async () => {
    // The app's own copy of three (the dev server adds a version to its address).
    const src = await (await fetch('/src/or/anatomy/wetTissue.ts')).text()
    const T = await import(/from "([^"]*three[^"]*)"/.exec(src)[1])
    const { patchWetTissueMaterial, setWetTissue } = await import('/src/or/anatomy/wetTissue.ts')
    const { FieldMask } = await import('/src/or/anatomy/fieldMask.ts')
    const { BoneCutout } = await import('/src/or/drill/cutout.ts')
    const R = window.__scene.renderer
    const mesh = new T.Mesh(new T.SphereGeometry(50, 64, 48))
    const S = new T.Scene()
    S.add(mesh, new T.SpotLight(0xffffff, 3, 0, 0.6, 0.5, 0))
    S.children[1].position.set(60, 200, 80)
    const cam = new T.OrthographicCamera(-60, 60, 60, -60, 1, 1000)
    cam.position.set(0, 400, 0)
    cam.up.set(0, 0, 1)
    cam.lookAt(0, 0, 0)
    const rt = new T.WebGLRenderTarget(240, 240)
    const px = new Uint8Array(240 * 240 * 4)
    const draw = () => {
      R.setRenderTarget(rt)
      R.setClearColor(0, 0)
      R.clear()
      R.render(S, cam)
      R.readRenderTargetPixels(rt, 0, 0, 240, 240, px)
      R.setRenderTarget(null)
      let n = 0,
        sum = 0
      for (let i = 0; i < px.length; i += 4) if (px[i + 3]) (n++, (sum += px[i] + px[i + 1] + px[i + 2]))
      return { n, mean: sum / Math.max(1, n) / 3 }
    }
    const V = (x, y, z) => new T.Vector3(x, y, z)
    const V3 = { X: V(1, 0, 0), Y: V(0, 1, 0), Z: V(0, 0, 1) }
    const run = (order) => {
      const mask = new FieldMask()
      mask.setFrame({ c: V(0, 0, 0), n: V3.Y, u: V3.X, v: V3.Z, R: 50 })
      mask.set('dura', [{ kind: 'circle', c: [-18, 0], r: 10 }])
      const m = new T.MeshPhysicalMaterial({ color: 0xa8746b, roughness: 0.4, clearcoat: 0 })
      mesh.material = m
      let cut
      for (const o of order)
        if (o === 'wet') patchWetTissueMaterial(m, 'cortex', { pulseAmp: 0 })
        else if (o === 'mask') mask.patch(m, [{ ch: 'dura', keep: 'outside' }], 'world')
        else cut = new BoneCutout([mesh])
      const out = { whole: draw() }
      mask.setOn(true)
      out.masked = draw()
      // A box 20 × 20 mm wide on the other side of the sphere (MNI x runs against scene x).
      cut.set({ nu: 41, nv: 41, nw: 61, h: 0.5, z0: -15, u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1], pos: () => [-20, 0, 45] })
      out.both = draw()
      setWetTissue(false)
      out.dry = draw()
      setWetTissue(true)
      cut.clear()
      mask.dispose()
      m.dispose()
      return out
    }
    const a = run(['wet', 'mask', 'cut']),
      b = run(['cut', 'mask', 'wet'])

    // Second visit: the hooks are taken off and put on again; the renderer must be bound to the new uniform objects.
    const m = new T.MeshStandardMaterial({ color: 0x999999 })
    mesh.material = m
    const hooks = [m.onBeforeCompile, m.customProgramCacheKey]
    const fresh = []
    for (let k = 0; k < 3; k++) {
      m.onBeforeCompile = hooks[0]
      m.customProgramCacheKey = hooks[1]
      m.needsUpdate = true
      draw()
      patchWetTissueMaterial(m, 'dura')
      draw()
      fresh.push(R.properties.get(m).uniforms.uWetness === m.userData.wetUniforms.uWetness)
    }
    m.dispose()
    mesh.geometry.dispose()
    rt.dispose()
    window.__wetKeys = () => R.info.programs.filter((p) => /\|?wet\d+:/.test(p.cacheKey)).length
    return { a, b, fresh, left: window.__wetKeys() }
  })
  for (const [k, o] of [
    ['wet → mask → cutout', r.a],
    ['cutout → mask → wet', r.b],
  ]) {
    check(
      o.whole.n > 25000 && o.masked.n < o.whole.n - 700 && o.both.n < o.masked.n - 700,
      `${k}: pixels ${o.whole.n} whole, ${o.masked.n} with the mask, ${o.both.n} with mask and cutout`,
    )
    check(
      o.dry.n === o.both.n && Math.abs(o.dry.mean - o.both.mean) > 1,
      `${k}: the switch changes the shading only (mean ${o.both.mean.toFixed(1)} wet, ${o.dry.mean.toFixed(1)} dry)`,
    )
  }
  check(r.a.both.n === r.b.both.n, 'both orders cut the same pixels')
  check(r.fresh.every(Boolean), `patched again on later visits, the material uses its new uniforms (${r.fresh})`)
  check(r.left === 0, `no wet program is left after disposal (${r.left})`)

  for (let visit = 1; visit <= 2; visit++) {
    await page.evaluate(() => window.__orMode.enterOR())
    await page.waitForFunction(() => window.__orMode.real()?.pial, { timeout: 60000 })
    await page.evaluate(() => [...document.querySelectorAll('.or-panel .or-chip')].find((x) => /Travma kraniotomiyasi|Trauma craniotomy/.test(x.textContent))?.click())
    await page.waitForFunction(() => window.__orMode.trauma(), { timeout: 60000 })
    await page.evaluate(() => document.querySelector('[data-jump="main"]')?.click())
    await page.waitForFunction(() => window.__orMode.trauma().step === 'main' && !window.__orMode.trauma().view().busy, { timeout: 60000 })
    await page.evaluate(() => window.__scene.redraw())
    await new Promise((q) => setTimeout(q, 1500))
    const got = await page.evaluate(() => {
      const wet = {},
        stale = [],
        P = window.__scene.renderer.properties
      window.__scene.scene.traverse((o) => {
        for (const m of [o.material].flat().filter(Boolean)) {
          if (!/wet\d+:/.test(m.customProgramCacheKey())) continue
          wet[o.name] = m.clearcoat ?? 0
          const u = P.get(m).uniforms
          if (u && u.uWetness !== m.userData.wetUniforms.uWetness) stale.push(o.name)
        }
      })
      return { wet, stale }
    })
    const names = Object.keys(got.wet)
    check(
      ['real-pial', 'real-vessels', 'field-dura', 'field-flap-bottom'].every((n) => names.includes(n)) && names.every((n) => /^(real-|field-)/.test(n)),
      `visit ${visit}: wet meshes are ${names.join(', ')}`,
    )
    check(!got.stale.length && Object.values(got.wet).every((c) => c === 0), `visit ${visit}: uniforms are current, clearcoat 0`)
    await page.evaluate(() => window.__orMode.exitOR())
    await new Promise((q) => setTimeout(q, 1200))
    const left = await page.evaluate(() => window.__wetKeys())
    check(left === 0, `visit ${visit}: after leaving, ${left} wet programs are left`)
  }
  check(!errors.length, `no page or shader errors${errors.length ? `: ${errors.join(' | ')}` : ''}`)
} catch (e) {
  fail++
  console.error('✗', e)
} finally {
  await browser.close()
}
console.log(`${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
