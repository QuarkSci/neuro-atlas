#!/usr/bin/env node
/**
 * The panel against the real server code (scripts/server-stack.mjs): Google and back, an answer with a tool, stop,
 * a session renewed and ended, not invited. Starts its own copy of the app on port 3027.
 *   scripts/or-lock.sh node scripts/shot-server.mjs <dir>
 */
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
import { GOOGLE, PUBLIC, sleep, stack } from './server-stack.mjs'
const dir = process.argv[2] ?? '/tmp'
mkdirSync(dir, { recursive: true })
const APP = 'http://localhost:3027/'
const s = await stack({ origin: 'http://localhost:3027' })
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--mode', 'servertest', '--port', '3027', '--strictPort'], {
  env: { ...process.env, VITE_ATLAS_URL: s.url, VITE_ATLAS_KEY: PUBLIC, VITE_GOOGLE_CLIENT: GOOGLE },
  stdio: 'ignore',
})
let bad = 0
const check = (ok, what) => (console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`), ok || bad++)
let b
try {
  for (let i = 0; i < 100 && !(await fetch(APP).catch(() => null)); i++) await sleep(100)
  b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--hide-scrollbars'] })
  const p = await b.newPage()
  p.on('pageerror', (e) => check(false, e.message))
  await p.setViewport({ width: 1280, height: 800 })
  await p.evaluateOnNewDocument(() => (localStorage.setItem('na:lang', 'uz'), localStorage.setItem('na:theme', 'light')))
  const ready = () => p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 50000 })
  const ai = (f, ...a) => p.evaluate(f, ...a)
  const text = (q) => p.$eval(q, (e) => e.textContent).catch(() => '')
  // Google's page is played by the stack; the address the app builds stays the real one.
  await p.setRequestInterception(true)
  p.on('request', (r) => {
    const u = new URL(r.url())
    if (u.hostname === 'accounts.google.com') r.respond({ status: 302, headers: { location: `${s.url}/google${u.search}` } })
    else r.continue()
  })
  const google = async (email, refuse = false, state = '') => {
    Object.assign(s.next, { email, refuse, state })
    await p.waitForSelector('.ai-google')
    await Promise.all([p.waitForNavigation(), p.click('.ai-google')])
    await ready()
    await p.waitForFunction(() => __ai.getState().googleLogin !== 'working', { timeout: 8000 })
    await sleep(300)
  }
  const clean = () => p.url() === start
  const send = async (t) => {
    await ai((t) => void __ai.getState().send(t), t)
    await sleep(100)
  }
  const idle = () => p.waitForFunction(() => !__ai.getState().busy, { timeout: 15000 })
  const last = () => ai(() => __ai.getState().messages.at(-1))

  s.person('ali@x.uz', 'Ali Valiyev')
  s.person('eve@x.uz', 'Eve')
  s.db.sql("insert into public.ai_testers values ('ali@x.uz')")
  const start = `${APP}uz/?from=test`
  await p.goto(start)
  await ready()
  await ai(() => __ai.setState({ open: true }))
  await p.waitForSelector('.ai-google')
  check(!(await p.$('.ai-sample')), 'the "sample" note is gone')
  check((await text('.ai-closed')).trim() === 'Yopiq sinov' && (await text('.ai-connect')).includes('faqat taklif qilinganlar'), 'the closed test is announced before Google')
  await p.click('.ai-connect .ai-secondary')
  await p.waitForSelector('.ai-extra')
  check(await p.$eval('.ai-extra', (e) => e.open), 'no invitation: the own keys open at once')
  check(!(await text('.ai-extra')).includes("serveri yo'q"), 'the keys note no longer says there is no server')
  await ai(() => __ai.getState().setView('chat'))
  await p.waitForSelector('.ai-google')
  const links = await p.$$eval('a[href*="/privacy/"]', (a) => a.map((e) => e.getAttribute('href')))
  const policy = await ai(async () => Promise.all(['/uz/privacy/', '/privacy/'].map(async (u) => (await fetch(u)).text())))
  check(
    links.length > 1 && links.every((x) => x === '/uz/privacy/') && policy[0].includes('Maxfiylik siyosati</h1>') && policy[1].includes('Privacy policy</h1>'),
    'the privacy policy is linked and opens in both languages',
  )

  await google('ali@x.uz', true)
  check((await text('.ai-error')).length > 0 && clean(), 'refusing at Google returns with a message and a clean address')
  await google('ali@x.uz', false, 'someone-else')
  check(
    (await text('.ai-error')).length > 0 && !p.url().includes('id_token') && !(await ai(() => localStorage.getItem('na:ai:session'))),
    'an answer this tab did not ask for signs nobody in',
  )
  await p.goto(start)
  await ready()
  await ai(() => __ai.setState({ open: true }))
  await google('eve@x.uz')
  check((await text('.ai-error')).includes('taklif'), 'not invited: said in words')
  await p.screenshot({ path: `${dir}/closed.png` })
  await google('ali@x.uz')
  check((await ai(() => __ai.getState().account?.name)) === 'Ali Valiyev' && clean(), 'signed in, the address is clean')

  await send('talamus nima?')
  await idle()
  check((await last()).text.includes('Ўзбекча ✓') && !(await last()).error, 'an answer arrives')
  check((await ai(() => __ai.getState().quota.spent)) === 10000 && (await ai(() => __ai.getState().quota.held)) === 0, 'the limit moves by the real cost')

  await send('#tool talamusni top')
  await idle()
  const sent = s.seen.bodies.at(-1).messages
  const turn = sent.findLast((m) => m.role === 'assistant')
  check((await last()).actions?.length === 1 && sent.at(-1).role === 'tool', 'the model used a tool of the app')
  check(JSON.stringify(turn.reasoning_details) === '[{"type":"reasoning.text","index":0,"text":"I should look.","signature":"sig=="}]', 'its reasoning went back whole')
  await send('yana savol')
  await idle()
  check(!JSON.stringify(s.seen.bodies.at(-1).messages).includes('reasoning_details'), 'and not with the next question')
  await p.screenshot({ path: `${dir}/chat.png` })

  s.db.sql('delete from public.ai_days')
  await send('#slow')
  await p.waitForFunction(() => __ai.getState().messages.at(-1).text.length > 20, { timeout: 5000 })
  await ai(() => __ai.getState().stop())
  await idle()
  await sleep(1500)
  await ai(() => __ai.getState().refreshAccount())
  const q = await ai(() => __ai.getState().quota)
  check(s.seen.cut === 1 && q.spent === 4200 && q.held === 0, `stop: charged ${q.spent}, held ${q.held}`)

  const greedy = async (spent) => {
    await ai(() => __ai.getState().clear())
    s.db.sql(`update public.ai_days set spent = ${spent}`)
    await ai(() => __ai.getState().refreshAccount())
    await ai(() => __ai.setState((x) => ({ atlasModel: { ...x.atlasModel, [x.env]: 'anthropic/claude-sonnet-5.6' } })))
    const n = s.seen.bodies.length
    await send('#greedy')
    await idle()
    return { rounds: s.seen.bodies.length - n, answered: (await last()).text.includes('Ўзбекча ✓') && !(await last()).error }
  }
  const poor = await greedy(90000)
  check(poor.answered && poor.rounds < 5, `little of the limit left: answers in time (${poor.rounds} requests)`)
  const rich = await greedy(0)
  check(rich.answered && rich.rounds === 6, `plenty left: may act to the end (${rich.rounds} requests)`)

  await send('#broke')
  await idle()
  check((await last()).error?.kind === 'full' && !(await text('.ai-messages, .ai-body')).includes('secret'), 'our own trouble is not shown to the reader')
  await sleep(200)
  await p.screenshot({ path: `${dir}/full.png` })

  // Five answers at once with an old token: the refresh token works once.
  await ai(() => localStorage.setItem('na:ai:session', JSON.stringify({ ...JSON.parse(localStorage.getItem('na:ai:session')), until: 0 })))
  await ai(() => Promise.all(Array.from({ length: 5 }, () => __ai.getState().refreshAccount())))
  check(await ai(() => !!__ai.getState().account && JSON.parse(localStorage.getItem('na:ai:session')).until > Date.now()), 'an old token is renewed once')
  await p.reload()
  await ready()
  await ai(() => __ai.setState({ open: true }))
  await p.waitForFunction(() => __ai.getState().account, { timeout: 5000 }).catch(() => {})
  check(await ai(() => !!__ai.getState().account), 'still signed in after a reload')
  s.access.clear()
  s.refresh.clear()
  await ai(() => __ai.getState().refreshAccount())
  check(await p.waitForSelector('.ai-google', { timeout: 3000 }).catch(() => null), 'an ended session returns to sign-in')
} catch (e) {
  check(false, e.message)
} finally {
  await b?.close()
  vite.kill()
  s.close()
}
console.log(`\n${bad} failed`)
if (bad) console.log(s.log.text.slice(-1200))
process.exit(bad ? 1 : 0)
