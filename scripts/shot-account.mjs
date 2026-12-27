#!/usr/bin/env node
/**
 * Neuro Atlas AI, stage 1: sign-in, the three strengths and the daily limit, used as a reader would.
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
const level = (i) => p.click(`.ai-levels button:nth-child(${i})`)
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
      return [...document.querySelectorAll('.ai-panel button, .ai-panel .ai-limit-row span, .ai-panel p, .ai-panel li, .ai-panel b')]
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
await fits('sign-in')
await p.click('.ai-google')
check((await text('.ai-google')).match(/Kirilmoqda|Signing in/), 'the button says it is working')
await p.waitForSelector('.ai-levels')
check((await p.$$('.ai-levels button')).length === 3, 'three strengths')
check((await p.$$('.ai-modes:not(.ai-levels) button')).length === 3, 'research is offered once')
check((await text('.ai-limit')).includes('60'), `fast covers 60: ${(await text('.ai-limit')).replace(/\n/g, ' ')}`)
await fits('chat')
await ask(en ? 'Where is the thalamus?' : 'Talamus qayerda?')
let d = await db()
check(d.spent > 0 && !Object.keys(d.holds).length, `a fast answer was charged (${d.spent} µ$) and its hold returned`)
const fast = d.spent
await level(2)
await shot('2-strong')
await ask(en ? 'Show me a Wallenberg lesion' : "Wallenberg o'chog'ini ko'rsat")
d = await db()
check(d.spent - fast > 10000 && !Object.keys(d.holds).length, `a strong question with a tool, two requests: ${d.spent - fast} µ$`)
check((await text('.ai-msg.assistant:last-of-type .ai-meta')).includes('Claude Opus 5.6'), 'the answer names its model')
await p.evaluate(() => __atlas.getState().openSection(null))
await shot('3-answer')
// Failures are free.
const before = (await db()).spent
await ask('error:bad')
check((await db()).spent === before, 'an answer that never came costs nothing')
// Stopped half way: charged for what was used, hold returned.
await p.type('.ai-composer textarea', en ? 'Explain the thalamus' : 'Talamusni tushuntir')
await level(1)
await p.focus('.ai-composer textarea')
await p.keyboard.press('Enter')
await wait(250)
await p.click('.ai-send.stop')
await idle()
check(!Object.keys((await db()).holds).length, 'a stopped answer gives its hold back')
// Today's limit runs out for the stronger answers.
await p.evaluate(() => {
  const k = 'na:ai:fake-server'
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), spent: 98000 }))
  return __ai.getState().refreshAccount()
})
await level(2)
await p.waitForSelector('.ai-out')
await p.type('.ai-composer textarea', 'draft')
await p.keyboard.press('Enter')
await wait(200)
check(!(await p.evaluate(() => __ai.getState().busy)) && (await p.$eval('.ai-composer textarea', (e) => e.value)) === 'draft', 'nothing is sent and the draft stays')
await shot('4-limit')
await fits('limit')
await p.click('.ai-out button')
check(!(await p.$('.ai-out')) && (await p.evaluate(() => __ai.getState().level)) === 'fast', 'one press moves to the strength that still fits')
await p.evaluate(() => __ai.getState().setView('accounts'))
await shot('5-account')
await fits('account')
check(!(await p.$eval('.ai-extra', (e) => e.open)), 'own keys are folded away')
await p.click('.ai-extra summary')
await wait(200)
check(await p.$eval('.ai-extra', (e) => e.innerText.includes('OpenRouter')), 'and still there')
// Ten at once cannot spend the same money.
const ran = await p.evaluate(async () => {
  const { fakeServer: s } = await import('/src/ai/atlas/fakeServer.ts')
  const k = 'na:ai:fake-server'
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), spent: 0, holds: {} }))
  const t = __ai.getState().creds.atlas.key
  const r = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => s.begin(t, `q${i}`, 'strong')))
  for (let i = 0; i < 10; i++) await s.end(t, `q${i}`)
  // Yesterday's spending is gone today.
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), spent: 99999, day: JSON.parse(localStorage.getItem(k)).day - 1 }))
  const me = await s.me(t)
  return { ok: r.filter((x) => x.status === 'fulfilled').length, spent: me.quota.spent, hours: (me.quota.resetAt - Date.now()) / 3.6e6 }
})
check(ran.ok === 2, `ten strong questions at once: ${ran.ok} start`)
check(ran.spent === 0 && ran.hours > 0 && ran.hours <= 24, `a new day starts at zero, next one in ${ran.hours.toFixed(1)} h`)
await p.evaluate(() => (__ai.getState().setView('chat'), __ai.getState().clear(), __ai.getState().refreshAccount()))
await wait(300)
await level(3)
check(!(await p.$('.ai-modes:not(.ai-levels)')), 'research brings its own way of teaching')
await shot('6-research')
await fits('research')
// Still signed in after a reload; a session the server ended asks for sign-in.
await load()
await p.evaluate(() => __ai.setState({ open: true }))
await p.waitForSelector('.ai-avatar.small')
check((await p.evaluate(() => __ai.getState().level)) === 'research', 'account and strength survive a reload')
await p.evaluate(() => {
  const k = 'na:ai:fake-server'
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), sessions: [] }))
  return __ai.getState().refreshAccount()
})
check(await p.waitForSelector('.ai-google', { timeout: 3000 }).catch(() => null), 'an ended session returns to sign-in')
await b.close()
console.log(`\n${bad} failed`)
process.exit(bad ? 1 : 0)
