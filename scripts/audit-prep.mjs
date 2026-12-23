#!/usr/bin/env node
/**
 * RL-B3 head preparation, headless: the three clamp pins of each site (bone under the tip, distance to sinuses and to the trauma incision,
 * tip on the outer table), hair/shaved state, cost of the hair (triangles, ms per frame), and the panel with its tables.
 *
 *   NA_URL=http://localhost:3022/ NA_GPU=1 node scripts/audit-prep.mjs <out-dir>
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'prep-out'
fs.mkdirSync(out, { recursive: true })
let fail = 0
const check = (ok, msg) => (console.log(`${ok ? '✓' : '✗'} ${msg}`), ok || fail++)
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 600000,
  args: [...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--no-sandbox'],
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1286, height: 900, deviceScaleFactor: 0.8 })
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 180000 })
  await page.evaluate(async () => {
    await window.__orMode.preloadHead()
    window.__atlas.getState().setLang?.('uz')
    window.__orMode.enterOR()
  })
  await new Promise((r) => setTimeout(r, 3000))
  const pins = await page.evaluate(async () => {
    const { pinReport, PINS } = await import('/src/or/head/pins.ts')
    const room = window.__orMode.activeRoom()
    return Object.keys(PINS).map((site) => {
      room.setPins(site)
      return {
        site,
        rows: pinReport(site, room.scalp.centre, room.scalp.surfaceAt, null).map((r, i) => ({
          ...r,
          tipRoom: room.pins[i].toArray(),
          tipMni: room.toScene(room.pins[i].clone()).toArray(),
        })),
      }
    })
  })
  for (const { site, rows } of pins) {
    check(rows.length === 3, `${site}: three pins on bone`)
    for (const r of rows) {
      const tip = [-r.tipMni[0], r.tipMni[2], r.tipMni[1]]
      const off = Math.hypot(...tip.map((v, k) => v - r.mni[k]))
      check(
        off < 0.1 && r.warn.length === 0,
        `${site} ${r.i}: ${r.bone} ${r.boneMm.toFixed(1)} mm, scalp ${r.scalpMm.toFixed(1)}, ${r.sinus} ${r.sinusMm.toFixed(0)} mm, MNI ${r.mni.map((v) => v.toFixed(0))}, tip off bone ${off.toFixed(2)} mm${r.warn.length ? ' WARN ' + r.warn : ''}`,
      )
    }
  }
  const cost = await page.evaluate(() => {
    const room = window.__orMode.activeRoom(),
      s = window.__scene,
      gl = s.renderer.getContext(),
      px = new Uint8Array(4)
    room.setPins('standard')
    const time = (shaved) => {
      room.setHair(shaved)
      const t = []
      for (let i = 0; i < 60; i++) {
        const a = performance.now()
        s.renderer.render(s.scene, s.camera)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        if (i > 9) t.push(performance.now() - a)
      }
      return t.sort((x, y) => x - y)[25]
    }
    time(false)
    const r = { hair: time(false), shaved: time(true), info: room.hair.info }
    room.setHair(false)
    return r
  })
  console.log(
    `hair: ${cost.info.hairTriangles} + brows ${cost.info.browTriangles} triangles; frame median ${cost.hair.toFixed(1)} ms with hair, ${cost.shaved.toFixed(1)} ms shaved`,
  )
  const shot = async (name) => {
    await page.evaluate(() => {
      document.querySelector('.head-prep')?.scrollIntoView({ block: 'start' })
      window.__scene.dirty = true
    })
    await new Promise((r) => setTimeout(r, 2500))
    await page.screenshot({ path: `${out}/${name}.png` })
  }
  await page.evaluate(() => window.__head.setState({ data: true }))
  await shot('panel-standard')
  const trauma = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.or-panel .or-chip')].find((x) => /Travma kraniotomiyasi|Trauma craniotomy/.test(x.textContent))
    b?.click()
    return !!b
  })
  check(trauma, 'trauma craniotomy opens')
  await new Promise((r) => setTimeout(r, 2500))
  const st = await page.evaluate(() => {
    const room = window.__orMode.activeRoom()
    return {
      shaved: room.isShaved,
      site: room.clampSite,
      hair: room.hair.hair.visible,
      rows: [...document.querySelectorAll('.head-data table:first-child tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ')),
    }
  })
  check(st.shaved && !st.hair, `trauma: head shaved (site ${st.site})`)
  console.log(st.rows.join(' | '))
  await shot('panel-trauma')
} finally {
  await browser.close()
}
process.exit(fail ? 1 : 0)
