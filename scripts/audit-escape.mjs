#!/usr/bin/env node
/**
 * One press of Escape closes one thing, the last one opened. Real clicks and keys.
 *   NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/audit-escape.mjs
 */
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--hide-scrollbars'],
})
const p = await b.newPage()
await p.setViewport({ width: 1600, height: 900 })
await p.evaluateOnNewDocument(() => (localStorage.setItem('na:lang', 'uz'), localStorage.setItem('na:sidebar', '0')))
await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 50000 })
await p.evaluate(async () => {
  const { PARTS } = await import('/src/data/index.ts')
  const part = PARTS.find((q) => /superior temporal gyrus/i.test(q.name.en)).id
  const section = (await import('/src/data/sections/index.ts')).SECTIONS[0].id
  const topic = (await import('/src/data/topics.ts')).TOPICS[0].id
  const lesson = (await import('/src/data/lessons/index.ts')).LESSONS[0].id
  const s = () => __atlas.getState()
  window.__do = {
    ai: () => __ai.setState({ open: true }),
    signin: () => __ai.getState().signInGoogle(),
    inspector: () => s().selectParts([part], { kind: 'part', id: part }),
    lesson: () => s().setLesson(lesson),
    section: () => s().openSection(section),
    mri: () => __mri.getState().show([part], 'x'),
    quiz: () => s().openQuiz(topic),
    about: () => s().setAboutOpen(true),
  }
  window.__on = () => {
    const a = s()
    const on = {
      ai: __ai.getState().open,
      inspector: a.inspectorOpen,
      lesson: !!a.lesson,
      section: !!a.sectionId,
      mri: __mri.getState().open,
      quiz: !!a.quizTopic,
      about: a.aboutOpen,
      search: a.panel === 'search',
    }
    const menu = (q, n) => (on[n] = !!document.querySelector(q))
    menu('.view-wrap .menu.open', 'menu')
    menu('.ai-model-menu.open, .ai-model-list.open', 'model')
    menu('.ai-attach-menu.open', 'attach')
    return Object.keys(on).filter((k) => on[k])
  }
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLICK = { menu: '[data-opens=hands]', search: '[data-opens=search]', model: '.ai-model-btn', attach: '.ai-attach-btn' }
const CASES = [
  ['ai', 'menu'],
  ['ai', 'search'],
  ['ai', 'inspector'],
  ['inspector', 'ai'],
  ['ai', 'attach'],
  ['ai', 'section'],
  ['section', 'ai'],
  ['ai', 'mri'],
  ['ai', 'about'],
  ['quiz', 'section'],
  ['lesson', 'inspector'],
  ['lesson', 'ai', 'menu'],
  ['inspector', 'ai', 'menu'],
  ['section', 'ai', 'attach'],
]
await p.evaluate(() => __do.signin())
await wait(1500)
let bad = 0
for (const names of CASES) {
  for (let i = 0; i < 8 && (await p.evaluate(() => __on().length)); i++) (await p.keyboard.press('Escape'), await wait(120))
  await wait(350)
  for (const n of names) {
    if (CLICK[n]) await p.click(CLICK[n])
    else await p.evaluate((n) => __do[n](), n)
    await wait(450)
  }
  const left = [...names]
  const log = [(await p.evaluate(() => __on())).join('+')]
  let ok = names.every((n) => log[0].split('+').includes(n))
  while (left.length && ok) {
    left.pop()
    await p.keyboard.press('Escape')
    await wait(200)
    const now = (await p.evaluate(() => __on())).sort().join('+')
    log.push(now || 'none')
    ok = now === [...left].sort().join('+')
  }
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${names.join(' > ')}: ${log.join(' | ')}`)
}
await b.close()
console.log(`${CASES.length} orders, ${bad} wrong`)
process.exit(bad ? 1 : 0)
