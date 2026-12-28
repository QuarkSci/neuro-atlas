/**
 * Quark Neuro AI, the server: a Supabase Edge Function between the panel and OpenRouter.
 * It holds the model key, checks who is asking, keeps the limit (migrations/0001_atlas_ai.sql) and passes the answer on
 * as it is written. One file on purpose: it can be pasted into the dashboard's editor.
 *
 *   GET  /atlas-ai/me                 the account and today's limit
 *   POST /atlas-ai/chat/completions   one request of a question (OpenAI's format, streamed)
 *   POST /atlas-ai/end                the question is over
 *
 * Secrets: OPENROUTER_KEY; ALLOWED_ORIGINS (comma separated). No question or answer is stored or logged.
 */
const env = (k: string) => Deno.env.get(k) ?? ''
const URL_BASE = env('SUPABASE_URL')
/** The project's own key. The new kind (sb_secret_…) goes in `apikey` only, the old one is a JWT and goes in both headers. */
const SECRET = (() => {
  try {
    return (JSON.parse(env('SUPABASE_SECRET_KEYS')) as Record<string, string>).default || env('SUPABASE_SERVICE_ROLE_KEY')
  } catch {
    return env('SUPABASE_SERVICE_ROLE_KEY')
  }
})()
const OPENROUTER = env('OPENROUTER_URL') || 'https://openrouter.ai/api/v1'
const ORIGINS = (env('ALLOWED_ORIGINS') || 'http://localhost:3026').split(',').map((s) => s.trim().replace(/\/$/, ''))

/** Offered models: USD per million tokens, in and out. The same as src/ai/atlas/levels.ts (scripts/audit-server.mjs compares them). */
export const PRICES: Record<string, [number, number]> = {
  'anthropic/claude-haiku-5.5': [0.1, 0.5],
  'openai/gpt-6-luna': [0.1, 0.5],
  'google/gemini-helium': [1.5, 7.5],
  'anthropic/claude-sonnet-5.6': [2, 10],
  'openai/gpt-6.2-sol': [2, 10],
  'google/gemini-4-neon': [3, 15],
  'anthropic/claude-opus-5.6': [4, 20],
  'anthropic/claude-fable-5.2': [8, 40],
  'openai/gpt-6.3-astra': [8, 40],
  'google/gemini-4-carbon': [4, 20],
}
/** A free project's function is cut off after 150 s: stop before that, while the cost can still be written down. */
const TIME = 135_000
const MAX_BODY = 4_000_000
const MAX_TOKENS = 8_000
/** The longest answer in money, in millionths of a dollar: a dear model gets a shorter one. */
const MAX_ANSWER = 200_000

type Json = Record<string, unknown>

class Refusal extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code)
  }
}
/** Why the database said no → the status the panel understands. */
const STATUS: Record<string, number> = { closed: 403, off: 503, credit: 402, full: 402, rate: 429, bad: 400 }

async function rpc(name: string, args: Json) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: SECRET, ...(SECRET.startsWith('sb_') ? {} : { authorization: `Bearer ${SECRET}` }) },
    body: JSON.stringify(args),
  })
  if (!res.ok) {
    console.error(`${name}: ${res.status}`)
    throw new Refusal(503, 'server')
  }
  const out = await res.text()
  const value = out ? JSON.parse(out) : null
  if (value?.error) throw new Refusal(STATUS[value.error] ?? 400, value.error)
  return value
}

interface User {
  id: string
  email: string
  name: string
}

/** Asks Supabase who the token belongs to, so a signed-out or deleted account is refused at once. */
async function who(req: Request): Promise<User> {
  const authorization = req.headers.get('authorization')
  if (!authorization) throw new Refusal(401, 'auth')
  const res = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { authorization, apikey: SECRET } })
  if (res.status >= 500) throw new Refusal(503, 'server')
  if (!res.ok) throw new Refusal(401, 'auth')
  const u = await res.json()
  // Google has checked the address; an account made any other way has not proved it is theirs.
  if (!u.id || !u.email || !u.app_metadata?.providers?.includes('google')) throw new Refusal(403, 'closed')
  return { id: u.id, email: u.email, name: u.user_metadata?.full_name || u.user_metadata?.name || u.email }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const str = (v: unknown): v is string => typeof v === 'string'
const bad = (): never => {
  throw new Refusal(400, 'bad')
}

/** Copies only what the panel sends: nothing else in the body may reach OpenRouter (its paid tools, plugins, other models). */
function clean(body: Json) {
  let chars = 0
  let pictures = 0
  const text = (v: unknown) => {
    if (!str(v)) return bad()
    chars += v.length
    return v
  }
  const content = (v: unknown) => {
    if (v === null || str(v)) return v === null ? null : text(v)
    if (!Array.isArray(v)) return bad()
    return v.map((p: Json) => {
      if (p?.type === 'text') return { type: 'text', text: text(p.text) }
      const url = (p?.image_url as Json)?.url
      if (p?.type !== 'image_url' || !str(url) || !/^data:image\/(jpeg|png|webp);base64,/.test(url)) return bad()
      pictures++
      return { type: 'image_url', image_url: { url } }
    })
  }
  if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > 200) return bad()
  const messages = body.messages.map((m: Json, i: number) => {
    if (m?.role === 'system' && i === 0) return { role: 'system', content: text(m.content) }
    if (m?.role === 'user') return { role: 'user', content: content(m.content) }
    if (m?.role === 'tool') return { role: 'tool', tool_call_id: text(m.tool_call_id), content: text(m.content) }
    if (m?.role !== 'assistant') return bad()
    const calls = m.tool_calls as Json[] | undefined
    // The model's own reasoning goes back unchanged between the tool rounds of a question.
    const reasoning = m.reasoning_details
    if (reasoning !== undefined) {
      if (!Array.isArray(reasoning)) return bad()
      chars += JSON.stringify(reasoning).length
    }
    return {
      role: 'assistant',
      content: content(m.content),
      ...(reasoning ? { reasoning_details: reasoning } : {}),
      ...(calls?.length
        ? {
            tool_calls: calls.map((c) => ({
              id: text(c.id),
              type: 'function',
              function: { name: text((c.function as Json)?.name), arguments: text((c.function as Json)?.arguments) },
            })),
          }
        : {}),
    }
  })
  const list = (body.tools ?? []) as Json[]
  if (!Array.isArray(list) || list.length > 40) return bad()
  const tools = list.map((t) => {
    const f = t?.function as Json
    if (t?.type !== 'function' || !f) return bad()
    chars += JSON.stringify(f.parameters ?? {}).length
    return { type: 'function', function: { name: text(f.name), description: text(f.description), parameters: f.parameters } }
  })
  return { messages, tools, input: Math.ceil(chars / 3.5) + pictures * 1_600 }
}

interface Usage {
  cost?: number
  prompt_tokens?: number
  completion_tokens?: number
  prompt_tokens_details?: { cached_tokens?: number }
}

/** Keeps working after the answer is closed (Supabase stops an idle function otherwise). */
const later = (p: Promise<unknown>) => {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime
  rt ? rt.waitUntil(p) : p.catch(() => {})
}

async function chat(req: Request, user: User, started: number): Promise<Response> {
  const raw = await req.text()
  if (raw.length > MAX_BODY) throw new Refusal(413, 'bad')
  let body: Json
  try {
    body = JSON.parse(raw)
  } catch {
    return bad()
  }
  const model = body?.model
  const question = body?.question
  if (!str(model) || !Object.hasOwn(PRICES, model) || !str(question) || !UUID.test(question)) return bad()
  const { messages, tools, input } = clean(body)
  const [pin, pout] = PRICES[model]
  // Usually the expected answer (about 2,500 tokens, src/ai/atlas/levels.ts); more when what is sent is long.
  const reserve = Math.ceil(Math.max(2_000, pout * 2_500, input * pin * 1.25 + pout * 1_000))
  const { request } = await rpc('ai_begin', { p_user: user.id, p_email: user.email, p_question: question, p_model: model, p_reserve: reserve })

  const settle = (cost: number, how: string, u: Usage = {}) =>
    rpc('ai_settle', {
      p_request: request,
      p_cost: Math.ceil(cost),
      p_input: u.prompt_tokens ?? null,
      p_cached: u.prompt_tokens_details?.cached_tokens ?? null,
      p_output: u.completion_tokens ?? null,
      p_how: how,
    }).catch(() => console.error('settle failed'))

  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), Math.max(1_000, TIME - (Date.now() - started)))
  let up: Response
  try {
    up = await fetch(`${OPENROUTER}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env('OPENROUTER_KEY')}`, 'x-title': 'Quark Neuro AI' },
      signal: stop.signal,
      body: JSON.stringify({
        model,
        messages,
        ...(tools.length ? { tools } : {}),
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: Math.min(MAX_TOKENS, Math.floor(MAX_ANSWER / pout)),
        // Only companies that do not keep or train on what is sent.
        provider: { data_collection: 'deny' },
        ...(model.startsWith('anthropic/') ? { cache_control: { type: 'ephemeral' } } : {}),
      }),
    })
  } catch {
    clearTimeout(timer)
    // The connection broke before an answer: whether it was billed is not known, so the reserve stands only if time ran out.
    await settle(stop.signal.aborted ? reserve : 0, 'failed')
    throw new Refusal(503, 'server')
  }
  if (!up.ok || !up.body) {
    clearTimeout(timer)
    const said = await up.text().catch(() => '')
    await settle(0, 'failed')
    console.error(`openrouter ${up.status}: ${said.slice(0, 300)}`)
    if (up.status === 429) throw new Refusal(429, 'rate')
    // 401, 402, 403: our key or its balance. The reader can do nothing about it.
    if (up.status === 401 || up.status === 402 || up.status === 403) throw new Refusal(402, 'full')
    throw new Refusal(up.status >= 500 ? 503 : 400, up.status >= 500 ? 'server' : 'bad')
  }

  let id = ''
  let usage: Usage | undefined
  let written = 0
  let settled = false
  const settleOnce = async (how: string) => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    if (usage?.cost !== undefined) return settle(usage.cost * 1e6, how, usage)
    // Cut short: the last line with the cost never came. OpenRouter knows it a moment later.
    for (const ms of [700, 1500, 3000]) {
      if (!id) break
      await new Promise((r) => setTimeout(r, ms))
      const g = await fetch(`${OPENROUTER}/generation?id=${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${env('OPENROUTER_KEY')}` } }).catch(() => null)
      if (!g?.ok) {
        await g?.body?.cancel()
        continue
      }
      const d = (await g.json()).data
      if (typeof d?.total_cost === 'number')
        return settle(d.total_cost * 1e6, how, {
          prompt_tokens: d.native_tokens_prompt,
          completion_tokens: d.native_tokens_completion,
          prompt_tokens_details: { cached_tokens: d.native_tokens_cached },
        })
    }
    return settle(input * pin + Math.ceil(written / 3.5) * pout, how)
  }

  const reader = up.body.getReader()
  const dec = new TextDecoder()
  const enc = new TextEncoder()
  let buf = ''
  let gone = false
  const line = (s: string): string | null => {
    const t = s.trimEnd()
    if (!t.startsWith('data:')) return s
    const data = t.slice(5).trim()
    // Held back until the cost is written: the panel's next request must find the last one settled.
    if (data === '[DONE]') return null
    try {
      const j = JSON.parse(data)
      id ||= j.id ?? ''
      if (j.usage) usage = j.usage
      const d = j.choices?.[0]?.delta
      written += (d?.content?.length ?? 0) + (d?.reasoning?.length ?? 0) + JSON.stringify(d?.tool_calls ?? '').length
      // Its text may name our account.
      if (j.error) {
        console.error(`openrouter stream: ${String(j.error.message).slice(0, 300)}`)
        return 'data: {"error":{"message":"server"}}'
      }
    } catch {}
    return s
  }
  const out = new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) {
            const last = buf ? line(buf) : null
            await settleOnce('done')
            if (!gone) {
              if (last) c.enqueue(enc.encode(last + '\n'))
              c.enqueue(enc.encode('\ndata: [DONE]\n\n'))
              c.close()
            }
            return
          }
          buf += dec.decode(value, { stream: true })
          const parts = buf.split('\n')
          buf = parts.pop()!
          const send = parts.map(line).filter((x) => x !== null)
          if (send.length) return c.enqueue(enc.encode(send.join('\n') + '\n'))
        }
      } catch {
        await settleOnce('stopped')
        if (!gone) {
          c.enqueue(enc.encode('\n\ndata: {"error":{"message":"time"}}\n\n'))
          c.close()
        }
      }
    },
    // The reader pressed stop or closed the page.
    cancel() {
      gone = true
      stop.abort()
      later(settleOnce('stopped'))
    },
  })
  return new Response(out, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } })
}

export async function handle(req: Request): Promise<Response> {
  const started = Date.now()
  const origin = req.headers.get('origin') ?? ''
  const cors: Record<string, string> = ORIGINS.includes(origin)
    ? {
        'access-control-allow-origin': origin,
        'access-control-allow-headers': 'authorization, apikey, content-type',
        'access-control-allow-methods': 'GET, POST',
        'access-control-max-age': '86400',
      }
    : {}
  const reply = (res: Response) => {
    for (const [k, v] of Object.entries({ ...cors, vary: 'origin' })) res.headers.set(k, v)
    return res
  }
  if (req.method === 'OPTIONS') return reply(new Response(null, { status: 204 }))
  try {
    // A browser on another site has no business here.
    if (origin && !cors['access-control-allow-origin']) throw new Refusal(403, 'origin')
    const path = new URL(req.url).pathname.replace(/^.*\/atlas-ai(?=\/|$)/, '')
    const user = await who(req)
    if (req.method === 'GET' && path === '/me')
      return reply(Response.json({ account: { name: user.name, email: user.email }, quota: await rpc('ai_me', { p_user: user.id, p_email: user.email }) }))
    if (req.method === 'POST' && path === '/chat/completions') return reply(await chat(req, user, started))
    if (req.method === 'POST' && path === '/end') {
      const question = (await req.json().catch(() => null))?.question
      if (!str(question) || !UUID.test(question)) return bad()
      await rpc('ai_end', { p_user: user.id, p_question: question })
      return reply(Response.json({}))
    }
    throw new Refusal(404, 'bad')
  } catch (e) {
    const r = e instanceof Refusal ? e : new Refusal(500, 'server')
    if (!(e instanceof Refusal)) console.error((e as Error)?.name)
    return reply(Response.json({ error: { message: r.code } }, { status: r.status }))
  }
}

Deno.serve({ port: Number(env('PORT')) || undefined }, handle)
