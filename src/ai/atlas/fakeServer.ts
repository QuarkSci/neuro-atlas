import { AIError } from '../types'
import { modelOf, questionCost } from './levels'
import { left, type CountingServer, type Quota } from './server'

/**
 * Stage 1 (sample): the server's rules, run in this browser. No Google
 * account is opened, nothing leaves the machine and nothing is paid. The
 * numbers live in localStorage, so anyone could change them: this is for
 * trying the screens, never for a published build.
 */
const KEY = 'na:ai:fake-server'
/** Free allowance per day: 12 cents (two strong questions and some fast ones). A placeholder until real answers are measured. */
export const FREE_DAILY = 120_000
const DAY = 86_400_000
/** The day turns at midnight in Tashkent (UTC+5, no summer time), the same moment for everyone. */
const ZONE = 5 * 3_600_000
/** Requests one question may take (the panel's tool loop stops at 6 too). */
const MAX_ROUNDS = 6
/** A hold left behind by a closed tab is given back after this long. */
const HOLD_LIFE = 10 * 60_000

interface Db {
  sessions: string[]
  day: number
  spent: number
  holds: Record<string, { model: string; held: number; rounds: number; at: number }>
}

const today = () => Math.floor((Date.now() + ZONE) / DAY)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function read(): Db {
  let db: Db = { sessions: [], day: today(), spent: 0, holds: {} }
  try {
    db = { ...db, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {}
  if (db.day !== today()) ((db.day = today()), (db.spent = 0))
  for (const [id, h] of Object.entries(db.holds)) if (Date.now() - h.at > HOLD_LIFE) delete db.holds[id]
  return db
}
const write = (db: Db) => localStorage.setItem(KEY, JSON.stringify(db))

const quota = (db: Db): Quota => ({
  limit: FREE_DAILY,
  spent: Math.min(db.spent, FREE_DAILY),
  held: Object.values(db.holds).reduce((n, h) => n + h.held, 0),
  resetAt: (db.day + 1) * DAY - ZONE,
})

function open(token: string) {
  const db = read()
  if (!db.sessions.includes(token)) throw new AIError('auth', 'session is over', 401)
  return db
}

export const fakeServer: CountingServer = {
  async signIn() {
    await sleep(700)
    const db = read()
    const token = crypto.randomUUID()
    db.sessions = [...db.sessions, token].slice(-5)
    write(db)
    return { token }
  },
  async signOut(token) {
    const db = read()
    db.sessions = db.sessions.filter((t) => t !== token)
    write(db)
  },
  async me(token) {
    const db = read()
    if (!db.sessions.includes(token)) return null
    return { account: { name: 'Sinov Talaba', email: 'sinov@example.com' }, quota: quota(db) }
  },
  async begin(token, question, model) {
    const db = open(token)
    const h = db.holds[question]
    if (!h) {
      const spec = modelOf(model)
      if (!spec) throw new AIError('model', 'not offered', 400)
      const cost = questionCost(spec)
      if (left(quota(db)) < cost) throw new AIError('credit', '', 402)
      db.holds[question] = { model, held: cost, rounds: 1, at: Date.now() }
    } else if (++h.rounds > MAX_ROUNDS) throw new AIError('rate', 'too many steps in one question', 429)
    write(db)
  },
  async charge(token, question, use) {
    const db = open(token)
    const h = db.holds[question]
    if (!h) return
    const p = modelOf(h.model)?.price
    if (!p) return
    // USD per million tokens = millionths of a dollar per token.
    const cost = Math.ceil(use.input * p.input + use.cached * p.cached + use.output * p.output)
    db.spent += cost
    h.held = Math.max(0, h.held - cost)
    write(db)
  },
  async end(token, question) {
    const db = open(token)
    delete db.holds[question]
    write(db)
  },
}
