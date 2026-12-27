import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Clock, LoaderCircle, LogOut, Sparkles } from 'lucide-react'
import type { L10n } from '@/data/types'
import { useL } from '@/i18n'
import { MODELS, TIERS, modelOf, questionCost, tierOf, type Tier } from '@/ai/atlas/levels'
import { left, questionsLeft, type Quota } from '@/ai/atlas/server'
import { useAI } from '@/ai/useAI'
import { useAtlas } from '@/store/useAtlas'
import { MorphPanel } from './MorphPanel'

const TX = {
  title: { en: 'Ask the atlas', uz: "Atlasdan so'rang" },
  text: {
    en: 'The tutor sees what is open on your screen, explains it and shows it on the model. Free questions every day.',
    uz: "Yordamchi ekraningizda nima ochiqligini ko'radi, tushuntiradi va modelda ko'rsatadi. Har kuni bepul savollar.",
  },
  google: { en: 'Sign in with Google', uz: 'Google bilan kirish' },
  working: { en: 'Signing in…', uz: 'Kirilmoqda…' },
  failed: { en: 'Could not sign in. Try again.', uz: "Kirib bo'lmadi. Qayta urinib ko'ring." },
  privacy: {
    en: 'Your question and the screen context go through our server to the AI company. Do not write patient data.',
    uz: "Savolingiz va ekrandagi kontekst serverimiz orqali AI kompaniyasiga yuboriladi. Bemor ma'lumotini yozmang.",
  },
  sample: { en: 'Sample: no real Google account, answers are scripted.', uz: 'Namuna: haqiqiy Google hisobi ulanmaydi, javoblar tayyor matn.' },
  own: { en: 'Use my own API key', uz: "O'z API kalitim bilan" },
  model: { en: 'Choose a model', uz: 'Model tanlash' },
  tier: { en: 'Tier', uz: 'Daraja' },
  remains: { en: '{n}% left', uz: '{n}% qoldi' },
  none: { en: 'not enough left today', uz: 'bugungi limit yetmaydi' },
  today: { en: "Today's free limit", uz: 'Bugungi bepul limit' },
  resets: { en: 'Starts again at {t}', uz: 'Yangilanadi: {t}' },
  shared: { en: 'One limit for all models: a stronger one uses more of it.', uz: 'Hamma modelga bitta limit: kuchlirog‘i undan ko‘proq oladi.' },
  upTo: { en: 'up to ~{n} questions', uz: 'ko‘pi bilan ~{n} savol' },
  questions: { en: '~{n} questions', uz: '~{n} savol' },
  signOut: { en: 'Sign out', uz: 'Chiqish' },
  use: { en: 'Use Neuro Atlas AI', uz: 'Neuro Atlas AI ga qaytish' },
  outTitle: { en: "Today's free limit is used up", uz: 'Bugungi bepul limit tugadi' },
  outLevel: { en: 'Not enough left for {l}', uz: '{l} uchun bugungi limit yetmaydi' },
  switchTo: { en: 'Continue with {l} (~{n})', uz: '{l} bilan davom etish (~{n})' },
} satisfies Record<string, L10n>

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]))

/** Google's own mark, in its own colours (their sign-in button rules). */
const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" />
    <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" />
    <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" />
    <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" />
  </svg>
)

function GoogleButton() {
  const l = useL()
  const { signInGoogle, googleLogin } = useAI()
  const working = googleLogin === 'working'
  return (
    <>
      <button className="ai-google" onClick={signInGoogle} disabled={working}>
        {working ? <LoaderCircle size={18} className="spin" /> : <GoogleMark />}
        {working ? l(TX.working) : l(TX.google)}
      </button>
      {googleLogin === 'failed' && (
        <p className="ai-error" role="alert">
          {l(TX.failed)}
        </p>
      )}
    </>
  )
}

/** First screen of the panel: one button, then straight to the chat. */
export function AtlasSignIn() {
  const l = useL()
  const setView = useAI((s) => s.setView)
  return (
    <div className="ai-body ai-connect">
      <Sparkles size={28} className="ai-connect-mark" />
      <h3>{l(TX.title)}</h3>
      <p>{l(TX.text)}</p>
      <GoogleButton />
      <small className="ai-fine">{l(TX.privacy)}</small>
      <small className="ai-sample">{l(TX.sample)}</small>
      <button className="ai-quiet" onClick={() => setView('accounts')}>
        {l(TX.own)}
      </button>
    </div>
  )
}

const percent = (q: Quota) => Math.min(100, Math.round(((q.limit - left(q)) / q.limit) * 100))

const BRAIN = 'M5 29C2 19 9 8 23 5C37 2 52 7 57 18C60 25 59 32 54 35C49 37.500 45 36 41 38.500C34 43 24 43.500 19 39.500C16.500 37.500 16.500 35 18 33C12 34.500 6.500 33.500 5 29Z'
const CEREBELLUM = 'M41 41C45 37.500 53 37 55 40.500C56.500 44 52 48.500 46 48C41.500 47.500 38.500 44 41 41Z'
const STEM = 'M33 43.500C35 46 36 50 36 54L41 54C41 50 40 47 38.500 44Z'
const FOLDS = [
  'M18 33C25 29.500 33 29 41 23',
  'M34 4.500C31 11 36 15 32 26',
  'M23 6C21 12 25 16 21 23',
  'M45 8C43 13 47 17 44 22',
  'M9 20C13 20 16 18 17 14',
  'M50 20C49 25 52 28 56 28',
  'M24 36.500C31 37 38 34 43 30',
]

/** Today's allowance as a brain that drains: the coloured part is what is left. */
export function BrainGauge({ quota, size = 27 }: { quota: Quota; size?: number }) {
  const id = useId()
  const gone = percent(quota)
  // The drawing spans y 4 to 54.
  const top = 4 + (gone / 100) * 50
  return (
    <svg className={`ai-brain ${gone >= 100 ? 'full' : gone >= 80 ? 'low' : ''}`} width={size} height={size * 0.92} viewBox="1 1 60 55" aria-hidden>
      <clipPath id={id}>
        <rect x="0" width="64" height="60" style={{ transform: `translateY(${top}px)` }} />
      </clipPath>
      <g className="empty">
        <path d={BRAIN} />
        <path d={CEREBELLUM} />
        <path d={STEM} />
      </g>
      <g className="left" clipPath={`url(#${id})`}>
        <path d={BRAIN} />
        <path d={CEREBELLUM} />
        <path d={STEM} />
      </g>
      <g className="folds">
        {FOLDS.slice(0, size < 40 ? 4 : undefined).map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  )
}

/** The limit in the header; pressing it opens the account sheet with the details. */
export function BrainLimit() {
  const l = useL()
  const { quota, setView } = useAI()
  if (!quota) return null
  const text = `${l(TX.today)}: ${fill(l(TX.remains), { n: 100 - percent(quota) })}`
  return (
    <button className="icon-button ai-brain-btn" onClick={() => setView('accounts')} aria-label={text} title={text}>
      <BrainGauge quota={quota} />
    </button>
  )
}

/** When the day turns, in the reader's own clock. */
function Resets({ quota }: { quota: Quota }) {
  const l = useL()
  const lang = useAtlas((s) => s.lang)
  const t = new Date(quota.resetAt).toLocaleTimeString(lang === 'uz' ? 'uz-Latn-UZ' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
  return (
    <span className="ai-resets">
      <Clock size={11} /> {fill(l(TX.resets), { t })}
    </span>
  )
}

/** Keeps the limit true while the panel is open: at opening, once a minute and when the day turns. */
export function useQuotaRefresh() {
  const open = useAI((s) => s.open)
  const token = useAI((s) => s.creds.atlas?.key)
  const refresh = useAI((s) => s.refreshAccount)
  useEffect(() => {
    if (!open || !token) return
    refresh()
    const t = setInterval(refresh, 60_000)
    return () => clearInterval(t)
  }, [open, token, refresh])
}

/** The model, chosen in the box where the question is written: a tier first, then one maker's model in it. */
export function ModelButton() {
  const l = useL()
  const { atlasModel, env, setAtlasModel, quota, busy } = useAI()
  const now = modelOf(atlasModel[env])!
  const [open, setOpen] = useState(false)
  const [tier, setTier] = useState<Tier>(now.tier)
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node) && setOpen(false)
    // Escape closes the list, not the whole panel.
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopImmediatePropagation(), setOpen(false), btn.current?.focus())
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])
  return (
    <>
      <button ref={btn} type="button" className="ai-model-btn" onClick={() => (setTier(now.tier), setOpen(!open))} aria-expanded={open} title={l(TX.model)} disabled={busy}>
        <b>{now.name}</b>
        <span>{tierOf(now).name}</span>
        <ChevronDown size={13} />
      </button>
      <MorphPanel open={open} from={btn} panelRef={menu} className="ai-model-menu menu" role="dialog" aria-label={l(TX.model)}>
        <div className="ai-tiers" role="radiogroup" aria-label={l(TX.tier)}>
          {TIERS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={tier === x.id} onClick={() => setTier(x.id)}>
              {x.name}
            </button>
          ))}
        </div>
        <p className="ai-tier-hint">{l(TIERS.find((x) => x.id === tier)!.hint)}</p>
        {MODELS.filter((x) => x.tier === tier).map((x) => {
          const n = quota ? questionsLeft(quota, questionCost(x)) : 0
          return (
            <button key={x.id} type="button" className="ai-pick" aria-pressed={x.id === now.id} onClick={() => (setAtlasModel(x.id), setOpen(false))}>
              <span>
                <b>{x.name}</b>
                <small>{x.maker}</small>
              </span>
              <small className={n ? '' : 'none'}>{n ? fill(l(TX.questions), { n }) : l(TX.none)}</small>
              <Check size={15} />
            </button>
          )
        })}
      </MorphPanel>
    </>
  )
}

/** Over the box when the chosen model no longer fits today's limit: when it returns, and what still fits. */
export function LimitNotice() {
  const l = useL()
  const { atlasModel, env, setAtlasModel, quota, busy } = useAI()
  const now = modelOf(atlasModel[env])!
  if (!quota || busy || questionsLeft(quota, questionCost(now)) > 0) return null
  // The strongest one that still fits, from the same maker if there is one.
  const fits = MODELS.filter((x) => questionsLeft(quota, questionCost(x)) > 0).sort((a, b) => questionCost(b) - questionCost(a))
  const other = fits.find((x) => x.maker === now.maker) ?? fits[0]
  return (
    <div className="ai-out" role="status">
      <b>{other ? fill(l(TX.outLevel), { l: now.name }) : l(TX.outTitle)}</b>
      <Resets quota={quota} />
      {other && (
        <button className="ai-secondary" onClick={() => setAtlasModel(other.id)}>
          {fill(l(TX.switchTo), { l: other.name, n: questionsLeft(quota, questionCost(other)) })}
        </button>
      )}
    </div>
  )
}

/** The account sheet's first card: who is signed in and today's limit in questions. */
export function AtlasAccountCard() {
  const l = useL()
  const { account, quota, provider, signOut, choose, setView } = useAI()
  if (!account || !quota)
    return (
      <section className="ai-account ai-me">
        <div className="ai-account-head">
          <b>Neuro Atlas AI</b>
        </div>
        <p>{l(TX.text)}</p>
        <GoogleButton />
        <small className="ai-sample">{l(TX.sample)}</small>
      </section>
    )
  return (
    <section className={`ai-account ai-me ${provider === 'atlas' ? 'active' : ''}`}>
      <div className="ai-who">
        <span className="ai-avatar">{account.name.charAt(0).toUpperCase()}</span>
        <span>
          <b>{account.name}</b>
          <small>{account.email}</small>
        </span>
        <button className="ai-secondary" onClick={() => signOut('atlas')}>
          <LogOut size={13} /> {l(TX.signOut)}
        </button>
      </div>
      <div className="ai-quota">
        <BrainGauge quota={quota} size={92} />
        <span>
          <small>{l(TX.today)}</small>
          <b>{fill(l(TX.remains), { n: 100 - percent(quota) })}</b>
          <Resets quota={quota} />
        </span>
      </div>
      <ul className="ai-left">
        {TIERS.map((x) => {
          // A tier in questions, by its least expensive model.
          const n = questionsLeft(quota, Math.min(...MODELS.filter((y) => y.tier === x.id).map(questionCost)))
          return (
            <li key={x.id}>
              <span>{x.name}</span>
              <span>{n ? fill(l(TX.upTo), { n }) : l(TX.none)}</span>
            </li>
          )
        })}
      </ul>
      <p>{l(TX.shared)}</p>
      {provider !== 'atlas' && (
        <button className="ai-primary" onClick={() => (choose('atlas'), setView('chat'))}>
          {l(TX.use)} <ChevronRight size={14} />
        </button>
      )}
      <small className="ai-sample">{l(TX.sample)}</small>
    </section>
  )
}
