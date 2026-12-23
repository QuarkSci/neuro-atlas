#!/usr/bin/env node
/**
 * RL-B3: the operating room must give every atlas material back as it found it. All materials of the scene are recorded before entering,
 * inside and after leaving (depth offset, side, blending, depth, clipping), and compared one by one: plain visit, with a trauma craniotomy
 * planned, with a section plane on, and with an atlas layer that is loaded while the room is open.
 *
 *   NA_URL=http://localhost:3022/ NA_GPU=1 node scripts/audit-materials.mjs [out-dir]
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2]
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 600000,
  args: [...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--no-sandbox'],
})
let fail = 0
const check = (ok, msg) => (console.log(`${ok ? '✓' : '✗'} ${msg}`), ok || fail++)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const report = []
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 560 })
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 180000 })
  await page.evaluate(async () => {
    await window.__orMode.preloadHead()
    const KEYS = [
      'polygonOffset',
      'polygonOffsetFactor',
      'polygonOffsetUnits',
      'side',
      'transparent',
      'opacity',
      'depthWrite',
      'depthTest',
      'depthFunc',
      'blending',
      'colorWrite',
      'visible',
    ]
    window.__snap = () => {
      const m = new Map()
      window.__scene.scene.traverse((o) => {
        for (const k of [o.material].flat())
          if (k) m.set(k.uuid, { on: o.name || `${o.parent?.name}/child`, v: Object.fromEntries([...KEYS.map((n) => [n, k[n]]), ['clip', k.clippingPlanes?.length ?? null]]) })
      })
      return m
    }
    window.__diff = (a, b) => {
      const d = []
      let rebuilt = 0
      for (const [id, x] of a) {
        const y = b.get(id)
        if (!y) {
          // The filled section faces are rebuilt on demand (new material objects): one with the same values must stand in their place.
          const twin = [...b].find(([k, z]) => !a.has(k) && JSON.stringify(z.v) === JSON.stringify(x.v))
          twin ? rebuilt++ : d.push(`${x.on}: gone`)
        } else for (const k in x.v) if (x.v[k] !== y.v[k]) d.push(`${x.on}.${k}: ${x.v[k]} -> ${y.v[k]}`)
      }
      window.__rebuilt = rebuilt
      return d
    }
    window.__caps = () => window.__scene.parts.flatMap((p) => p.mesh.children.map((c) => c.material))
  })
  const visit = async (name, before, during) => {
    if (before) await page.evaluate(before)
    await wait(2500)
    const n = await page.evaluate(() => {
      window.__a = window.__snap()
      return { all: window.__a.size, caps: window.__caps().length, on: window.__caps().filter((m) => m.polygonOffset).length }
    })
    if (!(await page.evaluate(() => window.__orMode.enterOR()))) return check(false, `${name}: the room did not open`)
    await wait(2500)
    if (during) await page.evaluate(during)
    await wait(during ? 5000 : 500)
    const inside = await page.evaluate(() => ({ caps: window.__caps().length, on: window.__caps().filter((m) => m.polygonOffset).length }))
    await page.evaluate(() => window.__orMode.exitOR())
    await wait(2500)
    const r = await page.evaluate(() => {
      const b = window.__snap()
      return { diff: window.__diff(window.__a, b), rebuilt: window.__rebuilt, all: b.size, caps: window.__caps().length, on: window.__caps().filter((m) => m.polygonOffset).length }
    })
    report.push({ name, before: n, inside, after: r })
    const line = `caps with offset ${n.on}/${n.caps} before, ${inside.on}/${inside.caps} inside, ${r.on}/${r.caps} after`
    check(n.on === n.caps && inside.on === 0 && r.on === r.caps, `${name}: ${line}`)
    check(
      r.diff.length === 0,
      `${name}: ${n.all} materials compared, ${r.diff.length} differ, ${r.rebuilt} rebuilt with equal values${r.diff.length ? ': ' + r.diff.slice(0, 6).join('; ') : ''}`,
    )
  }
  await visit('plain visit')
  await visit('trauma craniotomy planned', null, () => window.__orMode.field().plan('trauma'))
  await visit('layer loaded inside', null, () => window.__atlas.getState().setLayers(['gross', 'desikan']))
  await visit('section plane on', () => window.__atlas.setState({ cutaway: true }))
} finally {
  await browser.close()
}
if (out) {
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(`${out}/materials.json`, JSON.stringify(report, null, 1))
}
process.exit(fail ? 1 : 0)
