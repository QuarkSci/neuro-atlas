import { useEffect } from 'react'
import { ChevronRight, Clock, LoaderCircle, LogOut, Sparkles } from 'lucide-react'
import type { L10n } from '@/data/types'
import { useL } from '@/i18n'
import { LEVEL, LEVELS } from '@/ai/atlas/levels'
import { left, questionsLeft, type Quota } from '@/ai/atlas/server'
import { useAI } from '@/ai/useAI'
import { useAtlas } from '@/store/useAtlas'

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
  strength: { en: 'Answer strength', uz: 'Javob kuchi' },
  more: { en: '~{n} more today', uz: 'bugun yana ~{n} savol' },
  none: { en: 'not enough left today', uz: 'bugungi limit yetmaydi' },
  today: { en: "Today's free limit", uz: 'Bugungi bepul limit' },
  used: { en: '{n}% used', uz: '{n}% ishlatildi' },
  resets: { en: 'Starts again at {t}', uz: 'Yangilanadi: {t}' },
  shared: { en: 'One limit for all three: a stronger answer uses more of it.', uz: 'Uchalasiga bitta limit: kuchliroq javob undan ko‘proq oladi.' },
  questions: { en: '~{n} questions', uz: '~{n} savol' },
  signOut: { en: 'Sign out', uz: 'Chiqish' },
  use: { en: 'Use Neuro Atlas AI', uz: 'Neuro Atlas AI ga qaytish' },
  outTitle: { en: "Today's free limit is used up", uz: 'Bugungi bepul limit tugadi' },
  outLevel: { en: 'Not enough left for a “{l}” question', uz: '“{l}” savolga bugungi limit yetmaydi' },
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

function Bar({ quota }: { quota: Quota }) {
  const l = useL()
  const n = percent(quota)
  return (
    <span className="ai-bar" role="progressbar" aria-label={l(TX.today)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={n}>
      <i className={n >= 100 ? 'full' : n >= 80 ? 'low' : ''} style={{ width: `${n}%` }} />
    </span>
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

/** Fast · Strong · Research, the model behind the choice, and how far today's limit still goes with it. */
export function LevelBar() {
  const l = useL()
  const { level, setLevel, quota, setView, busy } = useAI()
  const spec = LEVEL[level]
  const n = quota ? questionsLeft(quota, spec.question) : null
  return (
    <div className="ai-level">
      <div className="ai-modes ai-levels" role="radiogroup" aria-label={l(TX.strength)}>
        {LEVELS.map((x) => (
          <button key={x.id} role="radio" aria-checked={level === x.id} className={level === x.id ? 'on' : ''} onClick={() => setLevel(x.id)} disabled={busy} title={l(x.hint)}>
            {l(x.name)}
          </button>
        ))}
      </div>
      <button className="ai-limit" onClick={() => setView('accounts')} title={l(TX.today)}>
        <span className="ai-limit-row">
          <span>{spec.modelName}</span>
          {n !== null && <span className={n ? '' : 'none'}>{n ? fill(l(TX.more), { n }) : l(TX.none)}</span>}
        </span>
        {quota && <Bar quota={quota} />}
      </button>
      {level === 'research' && <p className="ai-level-hint">{l(spec.hint)}</p>}
    </div>
  )
}

/** Over the box when the chosen strength no longer fits today's limit: when it returns, and what still fits. */
export function LimitNotice() {
  const l = useL()
  const { level, setLevel, quota, busy } = useAI()
  if (!quota || busy || questionsLeft(quota, LEVEL[level].question) > 0) return null
  // The strongest one that still fits.
  const other = [...LEVELS].reverse().find((x) => x.id !== level && questionsLeft(quota, x.question) > 0)
  return (
    <div className="ai-out" role="status">
      <b>{other ? fill(l(TX.outLevel), { l: l(LEVEL[level].name) }) : l(TX.outTitle)}</b>
      <Resets quota={quota} />
      {other && (
        <button className="ai-secondary" onClick={() => setLevel(other.id)}>
          {fill(l(TX.switchTo), { l: l(other.name), n: questionsLeft(quota, other.question) })}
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
        <span className="ai-limit-row">
          <b>{l(TX.today)}</b>
          <span>{fill(l(TX.used), { n: percent(quota) })}</span>
        </span>
        <Bar quota={quota} />
        <Resets quota={quota} />
      </div>
      <ul className="ai-left">
        {LEVELS.map((x) => (
          <li key={x.id}>
            <span>
              {l(x.name)} <small>{x.modelName}</small>
            </span>
            <span>{questionsLeft(quota, x.question) ? fill(l(TX.questions), { n: questionsLeft(quota, x.question) }) : l(TX.none)}</span>
          </li>
        ))}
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
