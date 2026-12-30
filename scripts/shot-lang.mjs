#!/usr/bin/env node
/**
 * Pictures and overflow check of a language on computer, tablet and phone:
 *   NA_URL=http://localhost:3031/ scripts/or-lock.sh node scripts/shot-lang.mjs <folder> [ru] [desktop|tablet|phone] [study|clinic]
 * Without the last word: the menu, the start screen, the card of a structure. study: lessons, plates, quiz.
 * clinic: stroke, corridor, MRI, depth, the tutor.
 * The language is chosen the way a reader does it: menu, "Other languages", its name; then the page is reloaded.
 */
import { mkdirSync } from 'node:fs'
import puppeteer from 'puppeteer-core'

const [dir = 'shots', lang = 'ru', only, more] = process.argv.slice(2)
const NAME = { ru: 'Русский', kaa: 'Qaraqalpaqsha' }[lang]
// Karakalpak opens only from its link (src/i18n/invite.ts).
const url = (process.env.NA_URL ?? 'http://localhost:3019/') + (lang === 'kaa' ? '?til=qaraqalpaqsha' : '')
mkdirSync(dir, { recursive: true })
const SIZES = { desktop: [1280, 800], tablet: [820, 1180], phone: [390, 844] }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/** Runs of English words left on the screen; titles of papers and names of atlases stay as they are. */
const LEFT_OK = /^(quark neuro|claude|google|gemini|julich brain|brodmann|desikan killiany|destrieux|glasser)/i
const run = (f, ...a) => ({ f, a })
/** Each screen: what brings it up, called in the page. */
const SCREENS = {
  study: {
    'lesson-1': run(() => __atlas.getState().setLesson('path-als')),
    'lesson-lesion': run(async () => {
      const { lesionLessonId } = await import('/src/data/lessons/lesion.ts')
      __atlas.getState().setLesson(lesionLessonId({ level: 'medulla-rostral', side: 'L', zone: 'lateral' }))
    }),
    plate: run(() => (__atlas.getState().setLesson(null), __atlas.getState().openSection('pons-facial-colliculus'))),
    'plate-level': run(() => document.querySelectorAll('.sv-tabs [role="tab"]')[1]?.click()),
    'plate-lesion': run(() => document.querySelectorAll('.sv-tabs [role="tab"]')[2]?.click()),
    quiz: run(() => (__atlas.getState().openSection(null), __atlas.getState().openQuiz('brainstem'))),
    'quiz-question': run(() => document.querySelector('.qz-primary')?.click()),
    'quiz-answer': run(() => document.querySelector('.qz-opt')?.click()),
  },
  clinic: {
    stroke: run(() => __atlas.getState().setMode('stroke')),
    corridor: run(() => __atlas.getState().setMode('corridor')),
    peel: run(() => __atlas.getState().setMode('peel')),
    cutaway: run(() => (__atlas.getState().setMode('explode'), __atlas.getState().setCutaway(true))),
    tutor: run(() => (__atlas.getState().setCutaway(false), __ai.getState().toggle())),
    about: run(() => (__ai.getState().toggle(), __atlas.getState().setAboutOpen(true))),
  },
}
let bad = 0
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars', '--lang=en-US'],
})
try {
  for (const [size, [width, height]] of Object.entries(SIZES)) {
    if (only && only !== size) continue
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    await page.setViewport({ width, height, deviceScaleFactor: 1, hasTouch: size !== 'desktop', isMobile: size === 'phone' })
    page.on('pageerror', (e) => (bad++, console.error(size, 'page error:', e.message)))
    const ready = () => page.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 90000 })
    const shot = async (name) => {
      // Software rendering is slow: bring every opening panel to its end instead of waiting for it.
      for (let i = 0; i < 3; i++) {
        await page.evaluate(() => window.__morph?.tick(4000))
        await wait(150)
      }
      await page.evaluate(() => (window.__keep = setInterval(() => window.__scene && (window.__scene.dirty = true), 60)))
      await wait(900)
      await page.screenshot({ path: `${dir}/${size}-${name}.png` })
      await page.evaluate(() => clearInterval(window.__keep)) // drawing without pause keeps every core busy
      // Text cut off by its own box, or a control reaching past the screen.
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll('button, a, h1, h2, h3, p, span, strong, small')]
          .filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.textContent.trim() && !e.closest('.sr-only'))
          // Rows of chips that slide sideways, and the one-line title of a folded phone sheet (the whole title is in the text above it), are meant to be cut.
          .filter((e) => !(innerWidth < 600 && e.closest('.sv-chip, .sv-trace-chip, .lesson-panel h2')))
          .filter((e) => {
            const r = e.getBoundingClientRect()
            if (!r.width || r.bottom < 0 || r.top > innerHeight) return false
            const clips = getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1
            const box = e.closest('.menu, .sidebar, .inspector, .view-group, .tab-bar')?.getBoundingClientRect()
            return clips || (r.right > innerWidth + 1 && r.left < innerWidth) || (box && r.right > box.right + 1)
          })
          .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} "${e.textContent.trim().slice(0, 50)}"`),
      )
      const english = await page.evaluate(() => {
        const out = []
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        while (walk.nextNode()) {
          const e = walk.currentNode.parentElement
          if (!e || e.closest('script, style, .sr-only, cite, [lang]:not(html), em') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
          for (const m of walk.currentNode.data.matchAll(/[A-Za-z][a-z]{2,}(?:[ -][A-Za-z]?[a-z]+)*/g)) if (m[0].length > 4) out.push(m[0])
        }
        return [...new Set(out)]
      })
      const left = english.filter((x) => !LEFT_OK.test(x))
      if (left.length) console.log(`${size}-${name}: Latin letters:`, left.slice(0, 25).join(' | '))
      if (cut.length) (bad++, console.log(`${size}-${name}: cut off:`, [...new Set(cut)].slice(0, 12)))
    }
    if (more) {
      await page.evaluateOnNewDocument((l) => localStorage.setItem('na:lang', l), lang)
      await page.goto(url, { waitUntil: 'load' })
      await ready()
      await page.waitForFunction((l) => document.documentElement.lang === l, { timeout: 15000 }, lang)
      await wait(800)
      for (const [name, { f }] of Object.entries(SCREENS[more])) {
        await page.evaluate(f)
        await wait(900)
        await shot(name)
      }
      await context.close()
      continue
    }
    await page.goto(url, { waitUntil: 'load' })
    await ready()
    await wait(1200)
    const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
    await press('[data-opens="hands"]')
    await wait(900)
    await press('[aria-controls="other-languages"]')
    await shot('menu')
    await page.evaluate((n) => [...document.querySelectorAll('.lang-item')].find((b) => b.textContent.includes(n)).click(), NAME)
    await page.waitForFunction((l) => document.documentElement.lang === l, { timeout: 15000 }, lang)
    await shot('menu-chosen')
    await page.reload({ waitUntil: 'load' })
    await ready()
    await wait(1200)
    await page.evaluate(() => document.fonts.ready)
    // Without the site's own font the widths below would mean nothing.
    if (
      !(await page.evaluate(
        (r) => [...document.fonts].some((f) => f.family.includes('Geist') && f.unicodeRange.includes(r) && f.status === 'loaded'),
        lang === 'kaa' ? 'U+1F4' : 'U+301',
      ))
    )
      (bad++, console.error(size, 'Geist did not load the letters of this language'))
    if ((await page.evaluate(() => document.documentElement.lang)) !== lang) (bad++, console.error(size, 'language lost after a reload'))
    await shot('home')
    for (const id of size === 'desktop' ? ['precentral-gyrus', 'thalamus', 'amygdala', 'putamen', 'cerebellum'] : ['thalamus']) {
      await page.evaluate(async (id) => {
        const { conceptLeafIds } = await import('/src/data/index.ts')
        __atlas.getState().selectParts(conceptLeafIds(id), { kind: 'concept', id })
      }, id)
      await wait(700)
      await shot(id)
    }
    if (size !== 'tablet') {
      await page.evaluate(() => __atlas.getState().setMode('learn'))
      await wait(1500)
      await shot('learn')
    }
    await context.close()
  }
} finally {
  await browser.close()
}
console.log(bad ? `${bad} problem(s)` : 'no page errors')
process.exit(bad ? 1 : 0)
