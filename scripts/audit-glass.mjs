#!/usr/bin/env node
/**
 * Legibility audit of the glass: opens every glass panel over a close-up of
 * the cortex (vessels, dark sulci, highlights: the worst backdrop there is),
 * in both themes, hides the text, and reads the pixels each label sits on.
 *
 *   node scripts/audit-glass.mjs [outDir] [--plain] [--only sidebar,menu] [--min 4.5]
 *
 * --plain drops `lg-gl`, i.e. checks the CSS body used without the scene's lens. A label's
 * score is the 5th percentile of its WCAG contrast over its box. Exits 1 if
 * any label scores below --min. With outDir, saves a page per state.
 */
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'

const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const out = args[0] && !args[0].startsWith('--') ? args[0] : null
const plain = args.includes('--plain')
const only = opt('only', '')
const min = +opt('min', 4.5)
if (out) mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Each state starts from a clean page: everything closed. */
const STATES = {
  bars: () => {},
  peel: () => __atlas.getState().setMode('peel'),
  sidebar: () => __atlas.getState().setSidebar(true),
  inspector: () => {
    const id = __scene.parts.find((p) => /precentral-gyrus/.test(p.mesh.name)).mesh.name
    __atlas.getState().selectParts([id], { kind: 'part', id })
  },
  menu: () => document.querySelector('.view-group .bar-icon:last-of-type').click(),
  planes: () => __atlas.getState().setCutaway(true),
  search: () => __atlas.getState().setPanel('search'),
  about: () => __atlas.getState().setAboutOpen(true),
  ai: () => __ai.setState({ open: true, view: 'chat' }),
  lesson: () => {
    __atlas.getState().setMode('learn')
    __atlas.getState().setLesson('ventricles')
  },
  topics: () => {
    __atlas.getState().setMode('learn')
    __atlas.getState().setSidebar(true)
  },
}

const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--no-sandbox', '--hide-scrollbars'],
})
let bad = 0
try {
  const p = await b.newPage()
  await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 })
  p.on('pageerror', (e) => console.error('[page error]', e.message))
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem('na:lang', 'uz')
    localStorage.setItem('na:sidebar', '0')
  })
  await p.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 90000 })
  await p.addStyleTag({
    content: '.ink-off .glass, .ink-off .glass * { color: transparent !important; transition: none !important; } .ink-off .glass ::placeholder { color: transparent !important; }',
  })
  await p.evaluate(() => __atlas.getState().setView('lateral'))
  await sleep(2500)
  await p.evaluate(() => {
    window.__p0 = __scene.camera.position.clone()
    window.__t0 = __scene.controls.target.clone()
    // Opening things starts camera flights; while held, the close-up wins every time.
    window.__hold = false
    setInterval(() => {
      const s = __scene
      if (window.__hold) {
        s.fly = null
        s.controls.target.copy(__t0)
        s.camera.position.copy(__t0).add(__p0.clone().sub(__t0).multiplyScalar(0.42))
        s.controls.update()
      }
      s.dirty = true
    }, 16)
  })
  if (plain) await p.evaluate(() => document.documentElement.classList.remove('lg-gl'))
  for (const [name, open] of Object.entries(STATES)) {
    if (only && !only.split(',').includes(name)) continue
    for (const theme of ['light', 'dark']) {
      await p.evaluate((t) => {
        const a = __atlas.getState()
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        a.setLesson(null)
        a.setCutaway(false)
        a.setAboutOpen(false)
        a.setPanel(null)
        a.clearSelection()
        a.setMode('explode')
        a.setSidebar(false)
        a.setTheme(t)
        __ai.setState({ open: false })
      }, theme)
      await p.evaluate(() => (window.__hold = false))
      await p.evaluate(open)
      await sleep(350)
      await p.evaluate(() => (window.__hold = true))
      await sleep(name === 'lesson' ? 700 : 300)
      if (out) await p.screenshot({ path: `${out}/${name}-${theme}${plain ? '-plain' : ''}.png` })
      const items = await p.evaluate(() => {
        const list = []
        for (const g of document.querySelectorAll('.glass')) {
          const w = document.createTreeWalker(g, NodeFilter.SHOW_TEXT)
          while (w.nextNode()) {
            const n = w.currentNode,
              el = n.parentElement
            // Separators carry no information, and the wordmark is a logo.
            if (!/[\p{L}\p{N}]/u.test(n.data) || el.closest('.quark-word') || el.closest('.glass') !== g || el.closest(':disabled')) continue
            const r = document.createRange()
            r.selectNodeContents(n)
            const c = r.getBoundingClientRect()
            if (c.width < 2 || c.height < 2 || c.x < 0 || c.y < 0 || c.right > innerWidth || c.bottom > innerHeight) continue
            const hit = document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2)
            if (!hit || !(el.contains(hit) || hit.contains(el))) continue // scrolled out or covered
            let o = 1
            for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity
            if (o < 0.05) continue
            list.push({
              text: n.data.trim().slice(0, 34),
              cls: g.className.split(' ')[0] + ' ' + el.className,
              color: getComputedStyle(el).color,
              o,
              x: Math.floor(c.x),
              y: Math.floor(c.y),
              w: Math.ceil(c.width),
              h: Math.ceil(c.height),
            })
          }
        }
        document.documentElement.classList.add('ink-off')
        return list
      })
      await sleep(150)
      const shot = await p.screenshot({ encoding: 'base64' })
      const rows = await p.evaluate(
        async (b64, items) => {
          document.documentElement.classList.remove('ink-off')
          const im = new Image()
          im.src = 'data:image/png;base64,' + b64
          await im.decode()
          const ctx = (w, h) => {
            const c = document.createElement('canvas')
            c.width = w
            c.height = h
            return c.getContext('2d', { willReadFrequently: true })
          }
          const g = ctx(im.width, im.height)
          g.drawImage(im, 0, 0)
          const one = ctx(1, 1)
          const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
          const L = (r, gg, bb) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(bb)
          return items.map((it) => {
            one.clearRect(0, 0, 1, 1)
            one.fillStyle = it.color
            one.fillRect(0, 0, 1, 1)
            const ink = one.getImageData(0, 0, 1, 1).data,
              a = (ink[3] / 255) * it.o
            const d = g.getImageData(it.x, it.y, it.w, it.h).data,
              cr = []
            for (let i = 0; i < d.length; i += 4) {
              const A = L(...[0, 1, 2].map((k) => ink[k] * a + d[i + k] * (1 - a))),
                B = L(d[i], d[i + 1], d[i + 2])
              cr.push((Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05))
            }
            return { ...it, c: cr.sort((x, y) => x - y)[Math.floor(cr.length * 0.05)] }
          })
        },
        shot,
        items,
      )
      const low = rows.filter((r) => r.c < min).sort((x, y) => x.c - y.c)
      bad += low.length
      console.log(`${name} ${theme}: ${rows.length} labels, lowest ${Math.min(...rows.map((r) => r.c)).toFixed(1)}, below ${min}: ${low.length}`)
      for (const r of low.slice(0, 12)) console.log(`    ${r.c.toFixed(1)}  "${r.text}"  .${r.cls}`)
    }
  }
} finally {
  await b.close()
}
console.log('below', min, 'in total:', bad)
process.exit(bad ? 1 : 0)
