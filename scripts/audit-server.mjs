#!/usr/bin/env node
/** The server function end to end (scripts/server-stack.mjs): who may ask, what is passed on, what is charged. */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PUBLIC, sleep, stack } from './server-stack.mjs'
const O = 'http://localhost:3027'
const s = await stack({ origin: O })
let bad = 0
const check = (ok, what) => (console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`), ok || bad++)
const FN = `${s.url}/functions/v1/atlas-ai`
const go = (path, token, body, extra = {}) =>
  fetch(FN + path, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: PUBLIC, origin: O, ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
    body: body && JSON.stringify(body),
  })
const ask = (token, text, o = {}) =>
  go('/chat/completions', token, {
    model: 'anthropic/claude-opus-5.6',
    question: randomUUID(),
    messages: [
      { role: 'system', content: 's' },
      { role: 'user', content: text },
    ],
    ...o,
  })
const code = async (r) => `${r.status} ${(await r.json()).error?.message}`
const fresh = () => s.db.sql('truncate public.ai_questions, public.ai_requests, public.ai_days, public.ai_totals')
const me = async (t) => (await (await go('/me', t)).json()).quota
try {
  const src = readFileSync('src/ai/atlas/levels.ts', 'utf8')
  const app = [...src.matchAll(/m\('\w+', '\w+', '([^']+)', '[^']+', ([\d.]+), ([\d.]+),/g)].map((m) => `${m[1]} ${+m[2]} ${+m[3]}`).sort()
  const fn = [...readFileSync('supabase/functions/atlas-ai/index.ts', 'utf8').matchAll(/'([\w-]+\/[\w.-]+)': \[([\d.]+), ([\d.]+)\]/g)]
    .map((m) => `${m[1]} ${+m[2]} ${+m[3]}`)
    .sort()
  check(app.length === 10 && app.join() === fn.join(), `${fn.length} models and prices are the same in the app and on the server`)

  const ali = s.issue(s.person('Ali@x.uz', 'Ali')).access_token
  const eve = s.issue(s.person('eve@x.uz', 'Eve')).access_token
  const mail = s.issue(s.person('mail@x.uz', 'Mail', 'email')).access_token
  s.db.sql("insert into public.ai_testers values ('ali@x.uz'),('mail@x.uz')")

  check((await code(await go('/me'))) === '401 auth' && (await code(await ask('at_wrong', 'x'))) === '401 auth', 'no session, no answer')
  check((await code(await go('/me', eve))) === '403 closed' && (await code(await ask(eve, 'x'))) === '403 closed', 'not invited, no answer')
  check((await code(await ask(mail, 'x'))) === '403 closed', 'an address Google did not confirm is not trusted')
  const other = await go('/me', ali, undefined, { origin: 'https://evil.example' })
  check(other.status === 403 && !other.headers.get('access-control-allow-origin'), 'another site cannot call it')
  check(s.seen.bodies.length === 0, 'none of these reached the model')

  const r = await ask(ali, 'savol')
  const out = await r.text()
  check(r.headers.get('content-type') === 'text/event-stream' && out.includes('Ўзбекча ✓') && out.trimEnd().endsWith('[DONE]'), 'the answer streams through whole')
  check((await me(ali)).spent === 10000, 'the real cost is charged by the time it ends')
  const b = s.seen.bodies.at(-1)
  check(b.provider.data_collection === 'deny' && b.max_tokens === 8000 && b.cache_control && !('question' in b), 'sent with no data kept, a length limit and a cache')
  check([...s.seen.keys].join() === 'Bearer or-test', 'with our key')

  const n = s.seen.bodies.length
  const u = { role: 'user', content: 'x' }
  const no = [
    [{ model: 'openai/gpt-9' }, 'a model that is not offered'],
    [{ model: 'constructor' }, 'a trick name'],
    [{ question: 'x' }, 'a bad question id'],
    [{ tools: [{ type: 'openrouter:web_search' }] }, "OpenRouter's paid tools"],
    [{ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'https://x/y.png' } }] }] }, 'a picture by address'],
    [{ messages: [u, { role: 'system', content: 'x' }] }, 'a second system prompt'],
    [{ messages: [] }, 'nothing'],
  ]
  for (const [o, what] of no) check((await code(await ask(ali, 'x', o))) === '400 bad', `refused: ${what}`)
  check(s.seen.bodies.length === n, 'and none of them reached the model')
  await (await ask(ali, 'x', { plugins: [{ id: 'web' }], models: ['a/b'], max_tokens: 99999 })).text()
  const p = s.seen.bodies.at(-1)
  check(!p.plugins && !p.models && p.max_tokens === 8000, 'extra fields are dropped')

  fresh()
  const q = randomUUID()
  await (await ask(ali, 'x', { question: q })).text()
  check((await me(ali)).held === 40000, 'the rest of the hold waits for the next round')
  await go('/end', ali, { question: q })
  check((await me(ali)).held === 0, 'and goes back at the end')

  fresh()
  const stop = new AbortController()
  const slow = await fetch(`${FN}/chat/completions`, {
    method: 'POST',
    signal: stop.signal,
    headers: { apikey: PUBLIC, origin: O, authorization: `Bearer ${ali}` },
    body: JSON.stringify({ model: 'anthropic/claude-opus-5.6', question: q.replace(/^./, 'a').replace(/.$/, '1'), messages: [{ role: 'user', content: '#slow' }] }),
  })
  await slow.body.getReader().read()
  await sleep(200)
  stop.abort()
  await sleep(1300)
  const row = s.db.sql('select how, cost from public.ai_requests')
  check(s.seen.cut === 1 && row === 'stopped|4200', `a stopped answer stops the model and is charged what it cost (${row})`)

  fresh()
  check((await code(await ask(ali, '#busy'))) === '429 rate', 'a busy model says so')
  check((await code(await ask(ali, '#broke'))) === '402 full', 'our empty balance reads as a used-up day')
  // Those two were not ended, and a reader has two questions open at most.
  check((await code(await ask(ali, 'x'))) === '429 rate', 'a third open question waits')
  s.db.sql('delete from public.ai_questions')
  const f = await (await ask(ali, '#fail')).text()
  check(f.includes('Boshlan') && f.includes('"server"') && !f.includes('secret'), 'a broken answer does not tell our details')
  s.db.sql('delete from public.ai_questions')
  check((await code(await ask(ali, 'x'.repeat(300_000)))) === '402 credit', 'a very long text does not fit the free limit')
  const ten = await Promise.all(Array.from({ length: 10 }, () => ask(ali, 'x').then(async (x) => (await x.text(), x.status))))
  check(ten.filter((x) => x === 200).length <= 2, `ten at once: ${ten.filter((x) => x === 200).length} answered`)
  check(!/savol|slow|x{20}/.test(s.log.text.replace(/Listening.*/, '')), 'no question is written to the log')
} finally {
  s.close()
}
console.log(`\n${bad} failed`)
if (bad) console.log(s.log.text.slice(-1500))
process.exit(bad ? 1 : 0)
