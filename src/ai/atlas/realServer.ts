import { compat } from '../providers/compat'
import { AIError, call, type Provider } from '../types'
import type { AtlasServer } from './server'
import { PUBLIC_KEY, URL_BASE, accessToken, endSession, startGoogle } from './session'

/** The server of stage 2: supabase/functions/atlas-ai. */
const FN = `${URL_BASE}/functions/v1/atlas-ai`

const headers = (key?: string) => ({ apikey: PUBLIC_KEY, authorization: `Bearer ${key}` })

async function token() {
  let t: string | null
  try {
    t = await accessToken()
  } catch (e) {
    throw new AIError('network', (e as Error).message)
  }
  if (!t) throw new AIError('auth', 'session is over', 401)
  return t
}

/** The server says why in one word; the status alone would read as a wrong key or an empty account. */
function why(e: unknown) {
  if (!(e instanceof AIError)) return e
  const word = /(closed|off|full|time)$/.exec(e.message)?.[1]
  return word ? new AIError(word === 'off' ? 'full' : (word as 'closed' | 'full' | 'time'), '', e.status) : e
}

const chat = compat({ id: 'atlas', base: () => FN, headers: (c) => headers(c.key), keep: () => true, reasoning: true })

export const realServer: AtlasServer = {
  async signIn() {
    await startGoogle()
    // The page is leaving for Google.
    return new Promise<never>(() => {})
  },
  signOut: endSession,
  async me() {
    try {
      const res = await call(`${FN}/me`, { headers: headers(await token()) })
      return await res.json()
    } catch (e) {
      if (e instanceof AIError && e.kind === 'auth' && e.status === 401) return null
      throw why(e)
    }
  },
}

export async function* realStream(...[, req]: Parameters<Provider['stream']>) {
  try {
    yield* chat.stream({ key: await token() }, req)
  } catch (e) {
    throw why(e)
  }
}

export async function realEnd(question: string) {
  // Also when the reader closes the page right after stopping.
  await call(`${FN}/end`, { method: 'POST', keepalive: true, headers: { ...headers(await token()), 'content-type': 'application/json' }, body: JSON.stringify({ question }) })
}
