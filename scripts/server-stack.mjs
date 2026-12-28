/**
 * The whole of Quark Neuro AI on this machine, without accounts or money: the real database rules (Postgres) and the real
 * server function (Deno), between a stand-in for Supabase's gateway and Google and a stand-in for OpenRouter.
 */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import http from 'node:http'
import { Readable } from 'node:stream'
import { database } from './server-db.mjs'

const SECRET = 'sb_secret_test'
export const PUBLIC = 'sb_publishable_test'
export const GOOGLE = 'test.apps.googleusercontent.com'
const read = async (req) => {
  const parts = []
  for await (const c of req) parts.push(c)
  return Buffer.concat(parts).toString()
}
const json = (res, status, body, headers = {}) => (res.writeHead(status, { 'content-type': 'application/json', ...headers }), res.end(JSON.stringify(body)))
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`)
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function stack({ gate = 54421, fn = 54422, ai = 54423, pg = 54992, origin = 'http://localhost:3027' } = {}) {
  const db = database(pg)
  /** What OpenRouter was sent, and which streams were cut. */
  const seen = { bodies: [], cut: 0, keys: new Set() }
  const people = new Map()
  const person = (email, name, provider = 'google') => {
    const u = { id: randomUUID(), email, user_metadata: { full_name: name }, app_metadata: { providers: [provider] } }
    people.set(email, u)
    db.sql(`insert into auth.users values ('${u.id}')`)
    return u
  }
  const access = new Map()
  const refresh = new Map()
  const codes = new Map()
  const life = { seconds: 3600 }
  const issue = (u) => {
    const s = { access_token: `at_${randomUUID()}`, refresh_token: `rt_${randomUUID()}`, expires_in: life.seconds, token_type: 'bearer' }
    access.set(s.access_token, u)
    refresh.set(s.refresh_token, u)
    return s
  }
  const next = { email: '', refuse: false, state: '' }

  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type', 'access-control-allow-methods': '*' }
  const gateway = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${gate}`)
    const p = url.pathname
    if (p.startsWith('/functions/v1/')) {
      const stop = new AbortController()
      res.on('close', () => res.writableEnded || stop.abort())
      const body = req.method === 'POST' ? await read(req) : undefined
      try {
        const r = await fetch(`http://localhost:${fn}${p}`, { method: req.method, headers: { ...req.headers, host: 'x', connection: 'close' }, body, signal: stop.signal })
        const h = Object.fromEntries(r.headers)
        delete h['content-encoding']
        delete h['content-length']
        res.writeHead(r.status, h)
        if (r.body)
          Readable.fromWeb(r.body)
            .on('error', () => res.destroy())
            .pipe(res)
        else res.end()
      } catch {
        res.destroy()
      }
      return
    }
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
    const body = req.method === 'POST' ? JSON.parse((await read(req)) || '{}') : {}
    const token = (req.headers.authorization ?? '').replace('Bearer ', '')
    // Google's own page: the browser test sends accounts.google.com here.
    if (p === '/google') {
      const q = url.searchParams
      const back = new URLSearchParams({ state: next.state || q.get('state') })
      if (q.get('client_id') !== GOOGLE || q.get('response_type') !== 'id_token' || q.get('redirect_uri') !== `${origin}/`) return res.writeHead(400).end('invalid_request')
      if (next.refuse) back.set('error', 'access_denied')
      else {
        const token = randomUUID()
        codes.set(token, { u: people.get(next.email), nonce: q.get('nonce') })
        back.set('id_token', token)
      }
      return res.writeHead(302, { location: `${origin}/#${back}` }).end()
    }
    if (p === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'id_token') {
        const c = codes.get(body.id_token)
        codes.delete(body.id_token)
        if (!c || body.provider !== 'google' || createHash('sha256').update(body.nonce).digest('hex') !== c.nonce) return json(res, 400, {}, cors)
        return json(res, 200, issue(c.u), cors)
      }
      const u = refresh.get(body.refresh_token)
      refresh.delete(body.refresh_token)
      return u ? json(res, 200, issue(u), cors) : json(res, 400, {}, cors)
    }
    if (p === '/auth/v1/logout') return (access.delete(token), json(res, 200, {}, cors))
    if (p === '/auth/v1/user') return access.has(token) ? json(res, 200, access.get(token)) : json(res, 403, {})
    if (p.startsWith('/rest/v1/rpc/')) {
      if (req.headers.apikey !== SECRET || req.headers.authorization) return json(res, 401, {})
      const args = Object.entries(body).map(([k, v]) => `${k} => ${lit(v)}`)
      try {
        const out = await db.later(`set role service_role; select public.${p.split('/').pop()}(${args.join(',')})`)
        res.writeHead(out ? 200 : 204, { 'content-type': 'application/json' }).end(out)
      } catch (e) {
        console.error(e.message)
        json(res, 400, {})
      }
      return
    }
    json(res, 404, {})
  })

  const router = http.createServer(async (req, res) => {
    seen.keys.add(req.headers.authorization)
    if (req.url.startsWith('/generation'))
      return json(res, 200, { data: { total_cost: 0.0042, native_tokens_prompt: 1000, native_tokens_completion: 40, native_tokens_cached: 0 } })
    const b = JSON.parse(await read(req))
    seen.bodies.push(b)
    const last = b.messages.at(-1)
    const said = JSON.stringify(b.messages.findLast((m) => m.role === 'user')?.content ?? '')
    if (said.includes('#busy')) return json(res, 429, { error: { message: 'busy' } })
    if (said.includes('#broke')) return json(res, 402, { error: { message: 'Insufficient credits on account secret@owner' } })
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    let open = true
    res.on('close', () => {
      if (!res.writableEnded) seen.cut++
      open = false
    })
    const send = (delta, more = {}) => open && res.write(`data: ${JSON.stringify({ id: 'gen-1', choices: [{ index: 0, delta, ...more }] })}\n\n`)
    res.write(': OPENROUTER PROCESSING\n\n')
    // #greedy: a model that goes on acting for as long as it is let.
    if (said.includes('#greedy') || (said.includes('#tool') && last.role !== 'tool')) {
      send({ reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'I should ' }] })
      send({ reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'look.' }] })
      send({ reasoning_details: [{ type: 'reasoning.text', index: 0, signature: 'sig==' }] })
      send({ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'find_structure', arguments: '{"query":"thal' } }] })
      send({ tool_calls: [{ index: 0, function: { arguments: 'amus"}' } }] }, { finish_reason: 'tool_calls' })
    } else if (said.includes('#fail')) {
      send({ content: 'Boshlan' })
      res.write('data: {"error":{"code":502,"message":"upstream secret"}}\n\n')
    } else
      for (const w of said.includes('#slow') ? Array(100).fill('sekin ') : ['Talamus ', '— sezgi ', 'darvozasi. ', 'Ўзбекча ✓']) {
        send({ content: w })
        await sleep(said.includes('#slow') ? 80 : 15)
        if (!open) return
      }
    if (open)
      res.end(
        `data: ${JSON.stringify({ id: 'gen-1', choices: [], usage: { prompt_tokens: 5000, completion_tokens: 200, prompt_tokens_details: { cached_tokens: 1000 }, cost: 0.01 } })}\n\ndata: [DONE]\n\n`,
      )
  })
  await new Promise((r) => gateway.listen(gate, r))
  await new Promise((r) => router.listen(ai, r))
  const deno = spawn('deno', ['run', '--no-remote', '--allow-net', '--allow-env', 'supabase/functions/atlas-ai/index.ts'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(fn),
      SUPABASE_URL: `http://localhost:${gate}`,
      SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }),
      OPENROUTER_URL: `http://localhost:${ai}`,
      OPENROUTER_KEY: 'or-test',
      ALLOWED_ORIGINS: origin,
    },
  })
  const log = { text: '' }
  for (const s of [deno.stdout, deno.stderr]) s.on('data', (d) => (log.text += d))
  for (let i = 0; i < 60 && !/Listening/.test(log.text); i++) await sleep(100)
  const close = () => {
    deno.kill()
    gateway.closeAllConnections()
    router.closeAllConnections()
    gateway.close()
    router.close()
    db.close()
  }
  return { url: `http://localhost:${gate}`, db, seen, person, issue, access, refresh, life, next, log, close }
}
