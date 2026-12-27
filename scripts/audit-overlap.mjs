#!/usr/bin/env node
/**
 * Panels in each other's way: opens every panel, menu and viewer while another one is open, and asks the page what
 * is on top. What was opened last is wholly reachable, and two panels that stay never lie over each other. Allowed:
 * menus, search and pages over anything; on a phone the bottom sheets over the bars and each other; the AI panel over a
 * page under 1200 px, if it is solid; a structure's card stepping aside for an open AI panel (it shows as its context).
 *   NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/audit-overlap.mjs [--w 1280 --h 800] [--sidebar] [--only ai] [--shots dir]
 */
import { mkdirSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const opt = (n, d) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d)
const [W, H] = [+opt('w', 1280), +opt('h', 800)]
const only = opt('only', '')
const dir = opt('shots', '')
if (dir) mkdirSync(dir, { recursive: true })
const phone = W < 768
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--hide-scrollbars'],
})
const p = await b.newPage()
await p.setViewport({ width: W, height: H, isMobile: phone, hasTouch: phone })
await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
await p.evaluateOnNewDocument(() => (localStorage.setItem('na:lang', 'uz'), localStorage.setItem('na:theme', 'light')))
await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 50000 })
await p.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' })
await p.evaluate(async () => {
  const { PARTS } = await import('/src/data/index.ts')
  const { LESSONS } = await import('/src/data/lessons/index.ts')
  const { SECTIONS } = await import('/src/data/sections/index.ts')
  const { TOPICS } = await import('/src/data/topics.ts')
  const part = PARTS.find((q) => /superior temporal gyrus/i.test(q.name.en))
  const s = () => __atlas.getState()
  const menu = (n) => document.querySelectorAll('.view-group [aria-haspopup=menu]')[n].click()
  window.__open = {
    ai: () => __ai.setState({ open: true }),
    sidebar: () => s().setSidebar(true),
    inspector: () => s().selectParts([part.id], { kind: 'part', id: part.id }),
    corridor: () => s().setMode('corridor'),
    stroke: () => s().setMode('stroke'),
    planes: () => s().setCutaway(true),
    lesson: () => s().setLesson(LESSONS[0].id),
    search: () => s().panel !== 'search' && s().setPanel('search'),
    view: () => menu(0),
    more: () => menu(1),
    section: () => s().openSection(SECTIONS[0].id),
    mri: () => __mri.getState().show([part.id], 'x'),
    quiz: () => s().openQuiz(TOPICS[0].id),
    about: () => s().setAboutOpen(true),
  }
  window.__reset = () => {
    window.dispatchEvent(new PointerEvent('pointerdown'))
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    __ai.setState({ open: false })
    __mri.getState().close()
    s().openQuiz(null)
    s().openSection(null)
    s().setAboutOpen(false)
    if (s().panel) s().setPanel(null)
    s().setLesson(null)
    s().setMode('explode')
    s().setCutaway(false)
    s().clearSelection()
    s().setSidebar(false)
  }
  const NAMES = {
    '.ai-panel.open': 'ai',
    '.sidebar.open': 'sidebar',
    '.corridor-panel.open:not(.stroke-panel)': 'corridor',
    '.stroke-panel.open': 'stroke',
    '.inspector.open:not(.corridor-panel)': 'inspector',
    '.planes-panel.open': 'planes',
    '.lesson-panel.open': 'lesson',
    '.search-panel.open': 'search',
    '.view-wrap .view-menu.open': 'view',
    '.view-wrap .menu.open:not(.view-menu)': 'more',
    '.section-viewer:not(.qz):not(:has(.mri-card)) .sv-card': 'section',
    '.sv-card:not(.qz-card)': 'viewer',
    '.qz-card': 'quiz',
    '.about-panel': 'about',
    '.view-group': 'bar-right',
    '.tab-bar': 'bar-tabs',
    '.bottom-dock > *': 'dock',
    '.identity-mark': 'logo',
  }
  /** For each panel on screen: how much of it something else covers, and what. */
  window.__cover = () => {
    const els = new Map()
    for (const [q, n] of Object.entries(NAMES)) for (const e of document.querySelectorAll(q)) if (![...els.keys()].includes(e)) els.set(e, n)
    const out = {}
    for (const [e, name] of els) {
      const r = e.getBoundingClientRect()
      const c = getComputedStyle(e)
      if (r.width < 20 || c.visibility === 'hidden' || +c.opacity < 0.1 || c.pointerEvents === 'none') continue
      const by = {}
      let n = 0
      for (let i = 0; i < 14; i++)
        for (let j = 0; j < 14; j++) {
          const x = r.left + 8 + ((r.width - 16) * i) / 13
          const y = r.top + 8 + ((r.height - 16) * j) / 13
          n++
          const t = x < 0 || y < 0 || x >= innerWidth || y >= innerHeight ? 'edge' : document.elementFromPoint(x, y)
          if (t === 'edge') by.edge = (by.edge ?? 0) + 1
          else if (!e.contains(t)) {
            const o = [...els].find(([k]) => k !== e && k.contains(t))
            const k = o ? o[1] : t?.closest('.section-viewer, .about-backdrop') ? 'page' : null
            if (k) by[k] = (by[k] ?? 0) + 1
          }
        }
      out[name] = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, Math.round((100 * v) / n)]))
    }
    return out
  }
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const STAY = ['ai', 'sidebar', 'inspector', 'corridor', 'stroke', 'planes', 'lesson', 'search']
const MENUS = ['view', 'more']
const PAGES = ['section', 'mri', 'quiz', 'about']
const VIEWER = { mri: ['viewer', 'section'], section: ['section', 'viewer'] }
const pairs = []
for (const a of [...STAY, 'section', 'mri', 'quiz'])
  for (const c of [...STAY, ...MENUS, ...PAGES]) if (a !== c && (!PAGES.includes(a) || c === 'ai') && (!only || a === only || c === only)) pairs.push([a, c])
const side = process.argv.includes('--sidebar')
const SHEETS = ['ai', 'sidebar', 'inspector', 'corridor', 'stroke', 'lesson']
/** `n` may lie under `k` after opening `c`. */
const allowed = (n, k, c) =>
  ['page', 'search', 'viewer', ...MENUS, ...PAGES].includes(k) ||
  (k === 'edge' && n === 'dock') ||
  (phone && SHEETS.includes(k) && (n.startsWith('bar') || n === 'dock' || (k === c && SHEETS.includes(n)))) ||
  (k === 'ai' && W < 1200 && ['section', 'viewer', 'quiz'].includes(n))
const bad = []
let first = true
for (const [a, c] of pairs) {
  await p.evaluate(() => __reset())
  await wait(first ? 500 : 130)
  first = false
  if (side) await p.evaluate(() => __open.sidebar())
  await p.evaluate((a) => __open[a](), a)
  await wait(130)
  await p.evaluate((c) => __open[c](), c)
  await wait(PAGES.includes(a) || PAGES.includes(c) ? 450 : 200)
  const r = await p.evaluate(() => __cover())
  const say = []
  const clear = await p.evaluate(
    () => !!document.querySelector('.section-viewer') && /, 0\)$|^transparent$/.test(getComputedStyle(document.querySelector('.ai-panel')).backgroundColor),
  )
  if ((a === 'ai' || c === 'ai') && clear) say.push('the page shows through the AI panel')
  const last = (VIEWER[c] ?? [c]).find((n) => r[n])
  // With the sidebar open as well, a card and the AI panel need 1560 px.
  const aside = a === 'ai' && c === 'inspector' && (W < 1100 || (side && W < 1560))
  if (!last) aside || say.push(`${c} is not on screen`)
  else for (const [k, v] of Object.entries(r[last])) if (v > 1 && !(k === 'ai' && allowed(last, k, c))) say.push(`${c} opened last, yet ${v}% is under ${k}`)
  for (const [n, by] of Object.entries(r)) for (const [k, v] of Object.entries(by)) if (v > 1 && n !== last && !allowed(n, k, c)) say.push(`${n}: ${v}% under ${k}`)
  if (say.length) {
    bad.push([a, c])
    console.log(`FAIL ${a} + ${c}: ${say.join('; ')}`)
    if (dir) await p.screenshot({ path: `${dir}/${a}-${c}.png` })
  }
}
await b.close()
console.log(`${W}x${H}${side ? ' + sidebar' : ''}: ${pairs.length} pairs, ${bad.length} in each other's way`)
process.exit(bad.length ? 1 : 0)
