/**
 * Google sign-in through Supabase Auth (OAuth with PKCE, no secret in the page), over plain fetch.
 * Both values are public by design: what they open is decided on the server.
 */
export const URL_BASE = (import.meta.env.VITE_ATLAS_URL as string | undefined)?.replace(/\/+$/, '') ?? ''
export const PUBLIC_KEY = (import.meta.env.VITE_ATLAS_KEY as string | undefined) ?? ''

const SESSION = 'na:ai:session'
const VERIFIER = 'na:ai:google'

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

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

/** Leaves the page for Google; `finishGoogle` picks it up on the way back. */
export async function startGoogle() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)))
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  sessionStorage.setItem(VERIFIER, verifier)
  const u = new URL(`${URL_BASE}/auth/v1/authorize`)
  u.search = new URLSearchParams({
    provider: 'google',
    redirect_to: `${location.origin}${location.pathname}?signin=atlas`,
    code_challenge: challenge,
    code_challenge_method: 's256',
  }).toString()
  location.assign(u.toString())
}

/** On load: null when we are not coming back from Google, else whether the sign-in worked. The address is cleaned either way. */
export async function finishGoogle(): Promise<boolean | null> {
  const url = new URL(location.href)
  if (!URL_BASE || url.searchParams.get('signin') !== 'atlas') return null
  const code = url.searchParams.get('code')
  for (const k of ['signin', 'code', 'error', 'error_code', 'error_description']) url.searchParams.delete(k)
  url.hash = ''
  history.replaceState(null, '', url.toString())
  const verifier = sessionStorage.getItem(VERIFIER)
  sessionStorage.removeItem(VERIFIER)
  if (!code || !verifier) return false
  const res = await auth('token?grant_type=pkce', { auth_code: code, code_verifier: verifier }).catch(() => null)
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
