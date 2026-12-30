import { useEffect, useRef, useState, type CSSProperties } from 'react'
import brainBody from '@/assets/brain-body.webp'
import brainLines from '@/assets/brain-lines.webp'
import brainLinesSmall from '@/assets/brain-lines-small.webp'
import { ArrowRight, Check, ChevronDown, ChevronRight, Clock, LoaderCircle, Lock, LogOut, Sparkles } from 'lucide-react'
import type { L10n } from '@/data/types'
import { useL, useT } from '@/i18n'
import { MODELS, TIERS, modelOf, questionCost, tierOf, type Tier } from '@/ai/atlas/levels'
import { left, questionsLeft, type Quota } from '@/ai/atlas/server'
import { REAL } from '@/ai/atlas/provider'
import { useAI } from '@/ai/useAI'
import { useAtlas, pagesRoot } from '@/store/useAtlas'
import { MorphPanel } from './MorphPanel'
import { useEscape } from '@/ui/useEscape'

const TX = {
  title: { en: 'Ask the atlas', uz: "Atlasdan so'rang" },
  text: {
    en: 'The tutor sees what is open on your screen, explains it and shows it on the model. Free questions every day.',
    uz: "Yordamchi ekraningizda nima ochiqligini ko'radi, tushuntiradi va modelda ko'rsatadi. Har kuni bepul savollar.",
  },
  closedTest: { en: 'Closed test', uz: 'Yopiq sinov' },
  invited: {
    en: 'Quark Neuro AI is being tested with a small group. For now it is only for people we have invited.',
    uz: 'Quark Neuro AI kichik guruh bilan sinalmoqda. Hozircha faqat taklif qilinganlar uchun.',
  },
  haveInvite: { en: 'Have an invitation?', uz: 'Taklifingiz bormi?' },
  noInvite: { en: 'No invitation?', uz: "Taklifingiz yo'qmi?" },
  google: { en: 'Sign in with Google', uz: 'Google bilan kirish' },
  working: { en: 'Signing in…', uz: 'Kirilmoqda…' },
  failed: { en: 'Could not sign in. Try again.', uz: "Kirib bo'lmadi. Qayta urinib ko'ring." },
  closed: {
    en: 'This address is not on the invitation list. If you were invited at another address, sign in with that one.',
    uz: "Bu manzil taklif ro'yxatida yo'q. Boshqa manzilingiz taklif qilingan bo'lsa, o'sha bilan kiring.",
  },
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
  zero: { en: '0 questions', uz: '0 savol' },
  questions: { en: '~{n} questions', uz: '~{n} savol' },
  signOut: { en: 'Sign out', uz: 'Chiqish' },
  use: { en: 'Use Quark Neuro AI', uz: 'Quark Neuro AI ga qaytish' },
  back: { en: 'Limit resets at {t}', uz: 'Limit {t} da yangilanadi' },
  switchTo: { en: 'Continue with {l}', uz: '{l} bilan davom etish' },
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
      {(googleLogin === 'failed' || googleLogin === 'closed') && (
        <p className="ai-error" role="alert">
          {l(TX[googleLogin])}
        </p>
      )}
    </>
  )
}

/** While only invited addresses are answered (ai_settings.invite_only on the server), the panel says so before Google does. */
const CLOSED_TEST = true

const ClosedTest = () => {
  const l = useL()
  return (
    <span className="ai-closed">
      <Lock size={12} /> {l(TX.closedTest)}
    </span>
  )
}

/** Opens beside the app, so the conversation stays. */
export function PrivacyLink() {
  const t = useT()
  const lang = useAtlas((s) => s.lang)
  return (
    <a className="ai-privacy" href={`${pagesRoot(lang)}/privacy/`} target="_blank" rel="noreferrer">
      {t.privacy}
    </a>
  )
}

/** First screen of the panel: one button, then straight to the chat. */
export function AtlasSignIn() {
  const l = useL()
  return (
    <div className="ai-body ai-connect">
      <Sparkles size={28} className="ai-connect-mark" />
      <h3>{l(TX.title)}</h3>
      {CLOSED_TEST && <ClosedTest />}
      <p>{l(CLOSED_TEST ? TX.invited : TX.text)}</p>
      {CLOSED_TEST && <h4>{l(TX.haveInvite)}</h4>}
      <GoogleButton />
      <small className="ai-fine">
        {l(TX.privacy)} <PrivacyLink />
      </small>
      {!REAL && <small className="ai-sample">{l(TX.sample)}</small>}
      {CLOSED_TEST && <h4>{l(TX.noInvite)}</h4>}
      <button className={CLOSED_TEST ? 'ai-secondary' : 'ai-quiet'} onClick={() => useAI.setState({ view: 'accounts', ownKeys: true })}>
        {l(TX.own)}
      </button>
    </div>
  )
}

const percent = (q: Quota) => Math.min(100, Math.round(((q.limit - left(q)) / q.limit) * 100))

/** How far down the picture each tenth of the brain's area ends, so the coloured area is the share that is left. */
const LEVEL = [0, 16, 24, 31, 38, 44, 51, 57, 63, 72, 100]

/** Today's allowance as a brain that drains: teal with drawn sulci is what is left, bare with teal sulci is used. The pictures: scripts/render-brain-gauge.mjs. */
export function BrainGauge({ quota, size = 30 }: { quota: Quota; size?: number }) {
  const gone = percent(quota)
  const i = Math.min(9, Math.floor(gone / 10))
  const level = LEVEL[i] + ((LEVEL[i + 1] - LEVEL[i]) * (gone - i * 10)) / 10
  return (
    <span
      className="ai-brain"
      style={{ width: size, '--gone': `${level}%`, '--body': `url(${brainBody})`, '--lines': `url(${size < 60 ? brainLinesSmall : brainLines})` } as CSSProperties}
      aria-hidden
    />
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
function useResetTime(quota: Quota | null) {
  const lang = useAtlas((s) => s.lang)
  return quota
    ? new Date(quota.resetAt).toLocaleTimeString({ uz: 'uz-Latn-UZ', en: 'en-GB', ru: 'ru-RU', kaa: 'uz-Latn-UZ' }[lang], { hour: '2-digit', minute: '2-digit', hour12: false })
    : ''
}

function Resets({ quota }: { quota: Quota }) {
  const l = useL()
  const t = useResetTime(quota)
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
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [open])
  useEscape(open, () => (setOpen(false), btn.current?.focus()))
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
            <button key={x.id} type="button" className={`ai-pick ${n ? '' : 'none'}`} aria-pressed={x.id === now.id} onClick={() => (setAtlasModel(x.id), setOpen(false))}>
              <b>{x.name}</b>
              <small className="maker">{x.maker}</small>
              <small>{fill(l(n ? TX.questions : TX.zero), { n })}</small>
              <Check size={15} />
            </button>
          )
        })}
      </MorphPanel>
    </>
  )
}

/** Behind the box, in place of the context, when the chosen model no longer fits today's limit: when it returns, and what still fits. */
export function LimitBar() {
  const l = useL()
  const { atlasModel, env, setAtlasModel, quota } = useAI()
  const time = useResetTime(quota)
  if (!quota) return null
  const now = modelOf(atlasModel[env])!
  // The strongest one that still fits, from the same maker if there is one.
  const fits = MODELS.filter((x) => questionsLeft(quota, questionCost(x)) > 0).sort((a, b) => questionCost(b) - questionCost(a))
  const other = fits.find((x) => x.maker === now.maker) ?? fits[0]
  return (
    <div className="ai-context ai-limit" role="status">
      <div className="ai-context-row">
        <BrainGauge quota={quota} size={22} />
        <span>{fill(l(TX.back), { t: time })}</span>
        {other && (
          <button type="button" onClick={() => setAtlasModel(other.id)} aria-label={fill(l(TX.switchTo), { l: other.name })} title={fill(l(TX.switchTo), { l: other.name })}>
            {other.name} <ArrowRight size={13} />
          </button>
        )}
      </div>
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
          <b>Quark Neuro AI</b>
          {CLOSED_TEST && <ClosedTest />}
        </div>
        <p>{l(CLOSED_TEST ? TX.invited : TX.text)}</p>
        <GoogleButton />
        {!REAL && <small className="ai-sample">{l(TX.sample)}</small>}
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
        <BrainGauge quota={quota} size={112} />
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
      {!REAL && <small className="ai-sample">{l(TX.sample)}</small>}
    </section>
  )
}
