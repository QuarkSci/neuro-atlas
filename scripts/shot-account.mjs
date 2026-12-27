#!/usr/bin/env node
/**
 * Neuro Atlas AI, stage 1: sign-in, the model tiers, the two rooms and the daily limit, used as a reader would.
 * NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/shot-account.mjs <dir> [--phone] [--dark] [--en]
 */
import { mkdirSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const dir = process.argv[2]
mkdirSync(dir, { recursive: true })
const has = (f) => process.argv.includes(f)
const phone = has('--phone')
const en = has('--en')
let bad = 0
const check = (ok, text) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--hide-scrollbars'],
})
const p = await b.newPage()
p.on('pageerror', (e) => check(false, e.message))
p.on('console', (m) => m.type() === 'error' && check(false, m.text().slice(0, 300)))
await p.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 860 })
await p.evaluateOnNewDocument((dark, en) => (localStorage.setItem('na:lang', en ? 'en' : 'uz'), localStorage.setItem('na:theme', dark ? 'dark' : 'light')), has('--dark'), en)
const load = async () => (await p.goto(process.env.NA_URL ?? 'http://localhost:3025/'), p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 60000 }))
const shot = async (n) => (await wait(600), p.screenshot({ path: `${dir}/${n}.png` }))
const text = (s) => p.$eval(s, (e) => e.innerText).catch(() => '')
const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('na:ai:fake-server')))
/** Open the list, take a tier (1-3), then the n-th model in it. */
const pick = async (tier, n) => {
  await p.click('.ai-model-btn')
  await wait(700)
  await p.click(`.ai-tiers button:nth-child(${tier})`)
  await wait(150)
  await p.evaluate((n) => document.querySelectorAll('.ai-pick')[n - 1].click(), n)
  await wait(500)
}
const room = (n) => p.click(`.ai-rooms button:nth-child(${n})`).then(() => wait(500))
const spend = (spent) =>
  p.evaluate((spent) => {
    const k = 'na:ai:fake-server'
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), spent }))
    return __ai.getState().refreshAccount()
  }, spent)
const idle = () => p.waitForFunction(() => !__ai.getState().busy, { timeout: 40000 })
const ask = async (q) => {
  const n = await p.evaluate(() => __ai.getState().messages.length)
  await p.type('.ai-composer textarea', q)
  await p.keyboard.press('Enter')
  await p.waitForFunction((n) => __ai.getState().messages.length > n && !__ai.getState().busy, { timeout: 15000 }, n)
}
/** Text cut off or spilling out of the panel. */
const fits = (name) =>
  p
    .evaluate(() => {
      const box = document.querySelector('.ai-panel').getBoundingClientRect()
      return [...document.querySelectorAll('.ai-panel button, .ai-panel .ai-pick b, .ai-panel .ai-pick small, .ai-panel p, .ai-panel li, .ai-panel b')]
        .filter((e) => e.offsetWidth && !e.closest('.ai-context-row'))
        .filter((e) =>
          e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden'
            ? true
            : e.getBoundingClientRect().right > box.right + 1 || e.getBoundingClientRect().left < box.left - 1,
        )
        .map((e) => e.innerText.slice(0, 40))
    })
    .then((x) => check(!x.length, `${name}: all text fits ${x.join(' | ')}`))

await load()
await p.evaluate(() => __ai.setState({ open: true }))
await p.waitForSelector('.ai-google')
await shot('1-sign-in')
await p.click('.ai-google')
await p.waitForSelector('.ai-model-btn')
check((await p.$$('.ai-rooms button')).length === 2 && (await p.$$('.ai-modes button')).length === 3, 'two rooms, three ways to study')
check((await text('.ai-model-btn')).includes('Claude Haiku 5.5'), 'the model stands in the box')
await wait(700)
check(
  (await p.$$('.ai-hello .quark-mark')).length === 1 && (await p.$$('.ai-messages button')).length === 0,
  `an empty room holds the logo and one line: ${await text('.ai-hello')}`,
)
{
  const gap = await p.evaluate(() => document.querySelector('.ai-context').getBoundingClientRect().top - document.querySelector('.ai-hello').getBoundingClientRect().bottom)
  check(gap > 8 && gap < 40, `the line stands just over the box: ${Math.round(gap)} px`)
}
await fits('chat')
await shot('0-empty')
await ask(en ? 'Where is the thalamus?' : 'Talamus qayerda?')
let d = await db()
check(d.spent > 0 && !Object.keys(d.holds).length, `an answer was charged (${d.spent} µ$) and its hold returned`)
const first = d.spent
// Every tier offers all three makers.
await p.click('.ai-model-btn')
await wait(800)
for (const n of [1, 2, 3]) {
  await p.click(`.ai-tiers button:nth-child(${n})`)
  await wait(100)
  const makers = await p.$$eval('.ai-pick .maker', (x) => x.map((e) => e.innerText))
  check(
    ['Anthropic', 'OpenAI', 'Google'].every((m) => makers.includes(m)),
    `tier ${n}: ${makers.join(', ')}`,
  )
}
await p.click('.ai-tiers button:nth-child(2)')
await shot('2-models')
const menu = await p.$eval('.ai-model-menu', (e) => ({ w: e.offsetWidth, h: e.offsetHeight }))
check(menu.w <= 290 && menu.h < 215, `the model list is small: ${menu.w} x ${menu.h}`)
await fits('models')
await p.keyboard.press('Escape')
await wait(600)
check((await p.evaluate(() => __ai.getState().open)) && !(await p.$('.ai-model-menu')), 'Escape closes the list and leaves the panel')
await pick(2, 2)
check((await text('.ai-model-btn')).includes('GPT-6.2 Sol'), 'another maker is chosen')
await ask(en ? 'Show me a Wallenberg lesion' : "Wallenberg o'chog'ini ko'rsat")
d = await db()
check(d.spent - first > 5000 && !Object.keys(d.holds).length, `a question with a tool, billed at its model: ${d.spent - first} µ$`)
check((await p.$$eval('.ai-meta', (x) => x.at(-1).innerText)).includes('Nucleus · GPT-6.2 Sol'), 'the answer names its tier and model')
await p.evaluate(() => __atlas.getState().openSection(null))
// A picture from the 3D view goes under the box, and the other panels stay glass.
if (!phone) {
  await p.evaluate(async () => {
    const { PARTS } = await import('/src/data/index.ts')
    const x = PARTS.find((q) => /superior temporal gyrus/i.test(q.name.en))
    __atlas.setState({ sidebar: false })
    __atlas.getState().selectParts([x.id], { kind: 'part', id: x.id })
  })
  await wait(1800)
}
const lum = (box) => p.screenshot({ clip: box, encoding: 'base64' })
const card = await p.evaluate(() => {
  const b = document.querySelector('.inspector')?.getBoundingClientRect()
  return b && b.width ? { x: b.x + 4, y: b.y + 130, width: b.width - 8, height: 260 } : null
})
const before3d = card && (await lum(card))
await p.click('.ai-attach-btn')
await wait(800)
await p.click('.ai-attach-menu .menu-item')
await wait(1500)
check(
  await p.evaluate(() => document.querySelector('.ai-attachments').getBoundingClientRect().top >= document.querySelector('.ai-composer').getBoundingClientRect().bottom),
  'the picture waits below the box',
)
if (!phone) check(!!card, 'the card beside is open')
if (!phone) {
  const c = await p.evaluate(() => ({ off: __scene.camera.view.offsetX, free: (document.querySelector('.inspector').getBoundingClientRect().left + 24) / 2 }))
  check(Math.abs(640 - c.off - c.free) < 30, `the model stands in the free width: centre ${Math.round(640 - c.off)}, free centre ${Math.round(c.free)}`)
}
if (card) {
  // How far the pixels behind the card's foot moved on average (0-255): a lost pane gives sharp vessels there.
  const after3d = await lum(card)
  const diff = await p.evaluate(
    async (pair) => {
      const [a, b] = await Promise.all(
        pair.map(async (s) => {
          const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob())
          const c = new OffscreenCanvas(im.width, im.height).getContext('2d')
          c.drawImage(im, 0, 0)
          return c.getImageData(0, 0, im.width, im.height).data
        }),
      )
      return a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length
    },
    [before3d, after3d],
  )
  check(diff < 1, `the card beside keeps its glass after a picture is taken (change ${diff.toFixed(2)})`)
}
await shot('3-study')
await fits('study')
await p.click('.ai-thumb button')
// The lab: its own look, conversation and model.
const n = await p.evaluate(() => __ai.getState().messages.length)
await room(2)
check(await p.$eval('.ai-panel', (e) => e.classList.contains('lab')), 'the lab looks different')
check((await p.evaluate(() => __ai.getState().messages.length)) === 0 && (await text('.ai-model-btn')).includes('Claude Opus 5.6'), 'it has its own conversation and model')
await shot('4-lab')
await fits('lab')
await room(1)
check((await p.evaluate(() => __ai.getState().messages.length)) === n && (await text('.ai-model-btn')).includes('GPT-6.2 Sol'), 'going back finds the study room as it was')
const before = (await db()).spent
await ask('error:bad')
check((await db()).spent === before, 'an answer that never came costs nothing')
await p.type('.ai-composer textarea', en ? 'Explain the thalamus' : 'Talamusni tushuntir')
await p.keyboard.press('Enter')
await wait(250)
check(await p.$eval('.ai-rooms button:nth-child(2)', (e) => e.disabled), 'no leaving the room while it answers')
await p.click('.ai-send.stop')
await idle()
check(!Object.keys((await db()).holds).length, 'a stopped answer gives its hold back')
// The limit runs out.
await spend(100000)
await p.waitForSelector('.ai-limit')
check(
  (await p.$$('.ai-context')).length === 1 && (await p.$eval('.ai-limit', (e) => e.offsetHeight)) < 60,
  `the limit is one quiet line behind the box: ${(await text('.ai-limit')).replace(/\s+/g, ' ')}`,
)
await p.type('.ai-composer textarea', 'draft')
await p.keyboard.press('Enter')
await wait(200)
check(!(await p.evaluate(() => __ai.getState().busy)) && (await p.$eval('.ai-composer textarea', (e) => e.value)) === 'draft', 'nothing is sent and the draft stays')
await wait(700)
await shot('5-limit')
await fits('limit')
await p.click('.ai-limit button')
check(!(await p.$('.ai-limit')) && (await text('.ai-model-btn')).includes('GPT-6 Luna'), 'one press moves to a model of the same maker that still fits')
await spend(120000)
await wait(900)
check(
  !!(await p.$('.ai-limit')) && !(await p.$('.ai-limit button')) && (await p.$eval('.ai-brain-btn .ai-brain', (e) => getComputedStyle(e).getPropertyValue('--gone'))) === '100%',
  'with nothing left no other model is offered and the brain is empty',
)
await shot('5-empty')
await spend(36000)
await p.click('.ai-brain-btn')
await wait(900)
await shot('6-account')
await fits('account')
check(!(await p.$eval('.ai-extra', (e) => e.open)), 'own keys are folded away')
const ran = await p.evaluate(async () => {
  const { fakeServer: s } = await import('/src/ai/atlas/fakeServer.ts')
  const k = 'na:ai:fake-server'
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), spent: 0, holds: {} }))
  const t = __ai.getState().creds.atlas.key
  const r = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => s.begin(t, `q${i}`, 'anthropic/claude-opus-5.6')))
  for (let i = 0; i < 10; i++) await s.end(t, `q${i}`)
  const no = await s.begin(t, 'x', 'someone/else').then(
    () => false,
    () => true,
  )
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), spent: 99999, day: JSON.parse(localStorage.getItem(k)).day - 1 }))
  const me = await s.me(t)
  return { ok: r.filter((x) => x.status === 'fulfilled').length, no, spent: me.quota.spent }
})
check(ran.ok === 2, `ten Opus questions at once: ${ran.ok} start`)
check(ran.no, 'a model that is not offered is refused')
check(ran.spent === 0, 'a new day starts at zero')
await p.evaluate(() => __ai.getState().setView('chat'))
await wait(200)
await room(2)
await load()
await p.evaluate(() => __ai.setState({ open: true }))
await p.waitForSelector('.ai-avatar.small')
check((await p.evaluate(() => __ai.getState().env)) === 'lab' && (await text('.ai-model-btn')).includes('Claude Opus 5.6'), 'account, room and model survive a reload')
await p.evaluate(() => {
  const k = 'na:ai:fake-server'
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), sessions: [] }))
  return __ai.getState().refreshAccount()
})
check(await p.waitForSelector('.ai-google', { timeout: 3000 }).catch(() => null), 'an ended session returns to sign-in')
await b.close()
console.log(`\n${bad} failed`)
process.exit(bad ? 1 : 0)
