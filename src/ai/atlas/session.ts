/**
 * Google sign-in, over plain fetch and without a secret in the page. The page goes to Google itself and hands the
 * signed ID token to Supabase Auth: sent through Supabase, Google's window would ask to continue to "….supabase.co".
 * All three values are public by design: what they open is decided on the server.
 */
export const URL_BASE = (import.meta.env.VITE_ATLAS_URL as string | undefined)?.replace(/\/+$/, '') ?? ''
export const PUBLIC_KEY = (import.meta.env.VITE_ATLAS_KEY as string | undefined) ?? ''
const GOOGLE_CLIENT = (import.meta.env.VITE_GOOGLE_CLIENT as string | undefined) ?? ''

const SESSION = 'na:ai:session'
const PENDING = 'na:ai:google-login'

interface Session {
  access: string
  refresh: string
  /** When the access token ends (ms). */
  until: number
}

const read = (): Session | null => {
  try {
    return JSON.parse(localStorage.getItem(SESSION) ?? 'null')
  } catch {
    return null
  }
}

const auth = (path: string, body?: unknown, token?: string) =>
  fetch(`${URL_BASE}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: PUBLIC_KEY, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body ?? {}),
  })

async function keep(res: Response) {
  const b = await res.json()
  const s: Session = { access: b.access_token, refresh: b.refresh_token, until: Date.now() + b.expires_in * 1000 }
  localStorage.setItem(SESSION, JSON.stringify(s))
  return s
}

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), hex).join('')
const hex = (n: number) => n.toString(16).padStart(2, '0')

/** Leaves the page for Google; `finishGoogle` picks it up on the way back. */
export async function startGoogle() {
  if (!GOOGLE_CLIENT) throw new Error('VITE_GOOGLE_CLIENT is not set')
  // Google signs the hash into the token, Supabase is given the original: a token taken from elsewhere does not fit.
  const nonce = random()
  const hashed = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce))), hex).join('')
  const state = random()
  sessionStorage.setItem(PENDING, JSON.stringify({ state, nonce, back: location.pathname + location.search }))
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  u.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT,
    response_type: 'id_token',
    scope: 'openid email profile',
    // One address for every page of the app: Google compares it letter by letter with its list.
    redirect_uri: location.origin + import.meta.env.BASE_URL,
    prompt: 'select_account',
    nonce: hashed,
    state,
  }).toString()
  location.assign(u.toString())
}

/** On load: null when we are not coming back from Google, else whether the sign-in worked. The address is cleaned either way. */
export async function finishGoogle(): Promise<boolean | null> {
  const answer = new URLSearchParams(location.hash.slice(1))
  if (!URL_BASE || !answer.has('state') || !(answer.has('id_token') || answer.has('error'))) return null
  const saved = sessionStorage.getItem(PENDING)
  sessionStorage.removeItem(PENDING)
  const pending: { state: string; nonce: string; back: string } | null = saved ? JSON.parse(saved) : null
  // An answer to a question this tab did not ask would sign the reader in as someone else.
  const ours = pending?.state === answer.get('state')
  history.replaceState(null, '', ours ? pending!.back : location.pathname + location.search)
  const token = answer.get('id_token')
  if (!ours || !token) return false
  const res = await auth('token?grant_type=id_token', { provider: 'google', id_token: token, nonce: pending!.nonce }).catch(() => null)
  if (!res?.ok) return false
  await keep(res)
  return true
}

/** A token good for at least another minute; null when the session is over. Throws when the server cannot be reached. */
export async function accessToken(): Promise<string | null> {
  const fresh = (s: Session | null) => s && s.until - Date.now() > 60_000
  const s = read()
  if (!s || fresh(s)) return s?.access ?? null
  // A refresh token works once: two tabs must not both use it.
  return navigator.locks.request('na:ai:session', async () => {
    const now = read()
    if (!now || fresh(now)) return now?.access ?? null
    const res = await auth('token?grant_type=refresh_token', { refresh_token: now.refresh })
    if (res.ok) return (await keep(res)).access
    if (res.status >= 500 || res.status === 429) throw new Error(`auth ${res.status}`)
    localStorage.removeItem(SESSION)
    return null
  })
}

export async function endSession() {
  const s = read()
  localStorage.removeItem(SESSION)
  if (s) await auth('logout?scope=local', {}, s.access)
}
