#!/usr/bin/env node
/** The limit's rules in the database (supabase/migrations), on a throwaway Postgres. node scripts/audit-server-db.mjs */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { database } from './server-db.mjs'
const db = database(54991)
let bad = 0
const check = (ok, what) => (console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`), ok || bad++)
const A = randomUUID()
const B = randomUUID()
const O = 'anthropic/claude-opus-5.6'
const beginQ = (u, q, reserve = 50000, model = O, mail = u === A ? 'A@x.uz' : 'b@x.uz') => `select public.ai_begin('${u}','${mail}','${q}','${model}',${reserve})`
const begin = (...a) => JSON.parse(db.sql(beginQ(...a)))
const settle = (r, cost, how = 'done') => db.sql(`select public.ai_settle('${r}',${cost},100,0,50,'${how}')`)
const end = (u, q) => db.sql(`select public.ai_end('${u}','${q}')`)
const me = (u) => JSON.parse(db.sql(`select public.ai_me('${u}','${u === A ? 'a@x.uz' : 'b@x.uz'}')`))
const fresh = () => db.sql('truncate public.ai_questions, public.ai_requests, public.ai_days, public.ai_totals')
try {
  db.sql(`insert into auth.users values ('${A}'),('${B}')`)
  check(begin(A, randomUUID()).error === 'closed', 'an address that was not invited cannot ask')
  db.sql("insert into public.ai_testers values ('a@x.uz'),('b@x.uz')")

  const many = await Promise.all(Array.from({ length: 10 }, () => db.later(beginQ(A, randomUUID()))))
  const ran = many.map((x) => JSON.parse(x)).filter((x) => x.request).length
  check(ran === 2 && me(A).held === 100000, `ten strong questions at the same moment: ${ran} start, ${me(A).held} held`)

  fresh()
  const q = randomUUID()
  let r = begin(A, q)
  check(begin(A, q).error === 'rate', 'a question runs one request at a time')
  settle(r.request, 30000)
  settle(r.request, 30000)
  check(me(A).spent === 30000 && me(A).held === 20000, 'a cost reported twice is charged once')
  r = begin(A, q)
  end(A, q)
  check(me(A).held > 0, 'a stopped question keeps its hold until its cost is known')
  settle(r.request, 5000, 'stopped')
  check(me(A).held === 0 && me(A).spent === 35000, 'then the rest of the hold goes back')
  check(begin(A, q).error === 'bad', 'a finished question cannot be opened again')
  check(begin(A, randomUUID(), 90000).error === 'credit', 'a question that does not fit is refused')
  check(begin(B, randomUUID()).request, 'another reader has an allowance of their own')

  fresh()
  const t = randomUUID()
  let n = 0
  for (let i = 0; i < 12; i++) {
    const x = begin(A, t, 2000)
    if (!x.request) break
    n++
    settle(x.request, 10)
  }
  check(n === 8, `requests in one question: ${n}`)

  fresh()
  const g = randomUUID()
  settle(begin(A, g, 100000).request, 150000)
  check(begin(A, g, 60000).request, 'an answer that passed the limit may finish')
  check(me(A).spent === 120000, 'and the reader sees an empty limit, not a debt')
  check(begin(A, randomUUID(), 2000).error === 'credit', 'but nothing new starts')

  fresh()
  db.sql('update public.ai_settings set daily_total = 90000')
  begin(A, randomUUID())
  check(begin(B, randomUUID()).error === 'full', 'all readers together stay under the shared limit')
  db.sql('update public.ai_settings set daily_total = 500000, enabled = false')
  check(begin(B, randomUUID()).error === 'off' && me(B).error === 'off', 'the switch stops everyone')
  db.sql('update public.ai_settings set enabled = true')

  fresh()
  const l = randomUUID()
  begin(A, l)
  db.sql("update public.ai_requests set at = now() - interval '11 minutes'; update public.ai_questions set touched = now() - interval '11 minutes'")
  const m = me(A)
  check(m.spent === 50000 && m.held === 0 && db.sql('select how from public.ai_requests') === 'lost', 'a request the server lost is charged, its hold is freed')
  db.sql('update public.ai_days set day = day - 1')
  check(me(A).spent === 0, 'a new day starts at zero')
  const at = new Date(me(A).resetAt)
  check(at.getUTCHours() === 19 && at.getUTCMinutes() === 0 && at - Date.now() > 0 && at - Date.now() <= 864e5, `the day turns at midnight in Tashkent (${at.toISOString()})`)

  for (const role of ['anon', 'authenticated']) {
    const no = (s) => {
      try {
        db.sql(`set role ${role}; ${s}`)
        return false
      } catch (e) {
        return /permission denied/.test(String(e.stderr))
      }
    }
    check(
      no('select * from public.ai_settings') &&
        no('select * from public.ai_requests') &&
        no('select * from public.ai_costs') &&
        no('update public.ai_settings set daily_free = 9') &&
        no(beginQ(A, randomUUID())) &&
        no(`select public.ai_settle('${A}',0,0,0,0,'done')`),
      `${role} can read, change and call nothing`,
    )
  }
  check(db.sql(`set role service_role; ${beginQ(B, randomUUID())}`).includes('request'), 'the server can')
  fresh()
  const c = randomUUID()
  settle(begin(B, c).request, 12000)
  settle(begin(B, c).request, 8000)
  check(db.sql('select questions, cents_average, requests_each from public.ai_costs') === '1|2.000|2.0', 'the cost table counts a question with two requests as one')
  db.sql(`delete from auth.users where id = '${B}'`)
  check(+db.sql('select sum(spent) from public.ai_totals') > 0, 'deleting an account keeps the shared total')

  // The privacy policy's promise, with the very lines the README tells us to run.
  const erase = /```sql\n(begin;[\s\S]*?commit;)\n```/.exec(readFileSync(new URL('../supabase/README.md', import.meta.url), 'utf8'))[1]
  fresh()
  db.sql(`insert into auth.users values ('${B}', 'b@x.uz'); update auth.users set email = 'a@x.uz' where id = '${A}'`)
  settle(begin(B, randomUUID()).request, 7000)
  begin(B, randomUUID())
  settle(begin(A, randomUUID()).request, 1000)
  db.sql(erase.replaceAll('manzil@gmail.com', 'b@x.uz'))
  const rows = (table, where) => +db.sql(`select count(*) from ${table} where ${where}`)
  check(
    !rows('auth.users', `id = '${B}'`) &&
      !rows('public.ai_days', `user_id = '${B}'`) &&
      !rows('public.ai_questions', `user_id = '${B}'`) &&
      !rows('public.ai_testers', "email = 'b@x.uz'"),
    'erasing a reader removes the account, the daily use, the open questions and the invitation',
  )
  check(rows('public.ai_requests', 'user_id is null') === 2 && !rows('public.ai_requests', `user_id = '${B}'`), 'what the requests cost stays, without a link to anyone')
  check(rows('auth.users', `id = '${A}'`) === 1 && rows('public.ai_testers', "email = 'a@x.uz'") === 1 && me(A).spent === 1000, 'and nobody else is touched')
} finally {
  db.close()
}
console.log(`\n${bad} failed`)
process.exit(bad ? 1 : 0)
