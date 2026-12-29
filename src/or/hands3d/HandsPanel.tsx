import { baseLang, useAtlas } from '@/store/useAtlas'
import { useHands3d, type Held, type Second } from './useHands3d'

const S = {
  en: {
    title: 'Hands',
    on: 'Gloved hands',
    held: 'Holds',
    auto: 'Current',
    scalpel: 'Scalpel',
    bipolar: 'Bipolar',
    craniotome: 'Craniotome',
    elevator: 'Elevator',
    retractor: 'Retractor',
    suction: 'Suction',
    none: 'None',
    second: 'Other hand',
    dominant: 'Dominant',
    right: 'Right',
    left: 'Left',
    tremor: 'Tremor',
    off: 'Off',
    squeeze: 'Squeeze (B)',
    vent: 'Open vent (V)',
    note: 'Tremor is drawn only; measurements stay exact.',
    skill: 'Hand skill',
    path: 'path',
    smooth: 'smoothness',
    other: 'other hand still',
    wrist: 'wrist',
  },
  uz: {
    title: "Qo'llar",
    on: "Qo'lqopli qo'llar",
    held: 'Ushlaydi',
    auto: 'Joriy',
    scalpel: 'Skalpel',
    bipolar: 'Bipolyar',
    craniotome: 'Kraniotom',
    elevator: "Ko'targich",
    retractor: 'Retraktor',
    suction: "So'rg'ich",
    none: "Yo'q",
    second: 'Ikkinchi qo‘l',
    dominant: 'Asosiy qo‘l',
    right: "O'ng",
    left: 'Chap',
    tremor: 'Titrash',
    off: "O'chiq",
    squeeze: 'Siqish (B)',
    vent: 'Teshikni ochish (V)',
    note: "Titrash faqat ko'rinishda; o'lchovlar aniq qoladi.",
    skill: "Qo'l mahorati",
    path: 'yo‘l',
    smooth: 'silliqlik',
    other: 'ikkinchi qo‘l tinch',
    wrist: 'bilak',
  },
}

const WRAP = { flexWrap: 'wrap', height: 'auto', rowGap: 2, maxWidth: '100%' } as const

/** Hands rows of the operating-room panel (RL-C1): what the dominant hand holds, the other hand, handedness, tremor. */
export function HandsPanel() {
  const lang = useAtlas((s) => baseLang(s.lang))
  const t = S[lang]
  const st = useHands3d()
  const chip = (on: boolean, label: string, click: () => void) => (
    <button key={label} className={on ? 'active' : ''} aria-pressed={on} onClick={click} type="button">
      {label}
    </button>
  )
  const held = ['auto', 'scalpel', 'bipolar', 'craniotome', 'elevator', 'retractor'] as const satisfies readonly Held[]
  const second: Second[] = ['suction', 'retractor', 'none']
  const tremor = [0, 0.5, 1, 2]
  return (
    <>
      <div className="or-row">
        <span className="or-label">{t.title}</span>
        <div className="seg" style={WRAP} role="group" aria-label={t.title}>
          {chip(st.on, t.on, () => st.set({ on: !st.on }))}
        </div>
      </div>
      {st.on && (
        <>
          <div className="or-row">
            <span className="or-label">{t.held}</span>
            <div className="seg" style={WRAP} role="group" aria-label={t.held}>
              {held.map((h) => chip(st.held === h, t[h], () => st.set({ held: h })))}
            </div>
          </div>
          <div className="or-row">
            <span className="or-label">{t.second}</span>
            <div className="seg" style={WRAP} role="group" aria-label={t.second}>
              {second.map((h) => chip(st.second === h, t[h], () => st.set({ second: h })))}
            </div>
          </div>
          <div className="or-row">
            <span className="or-label">{t.dominant}</span>
            <div className="seg" style={WRAP} role="group" aria-label={t.dominant}>
              {chip(st.dominant === 'right', t.right, () => st.set({ dominant: 'right' }))}
              {chip(st.dominant === 'left', t.left, () => st.set({ dominant: 'left' }))}
            </div>
          </div>
          <div className="or-row">
            <span className="or-label">{t.tremor}</span>
            <div className="seg" style={WRAP} role="group" aria-label={t.tremor}>
              {tremor.map((v) => chip(st.tremor === v, v === 0 ? t.off : `×${v}`, () => st.set({ tremor: v })))}
            </div>
          </div>
          {(st.held === 'bipolar' || st.second === 'suction') && (
            <div className="or-row">
              {st.held === 'bipolar' && (
                <button className={`or-chip ${st.squeeze ? 'on' : ''}`} aria-pressed={st.squeeze} onClick={() => st.set({ squeeze: !st.squeeze })} type="button">
                  {t.squeeze}
                </button>
              )}
              {st.second === 'suction' && (
                <button className={`or-chip ${st.vent ? 'on' : ''}`} aria-pressed={st.vent} onClick={() => st.set({ vent: !st.vent })} type="button">
                  {t.vent}
                </button>
              )}
            </div>
          )}
          {st.skill && st.skill.seconds > 1 && (
            <p className="or-scale">
              {t.skill}: {t.path} {st.skill.tipPathMm.toFixed(0)} mm · {t.smooth} {st.skill.ldj === null ? '—' : st.skill.ldj.toFixed(1)} · {t.tremor}{' '}
              {st.skill.tremorRmsMm.toFixed(2)} mm · {t.other} {st.skill.otherStillPct.toFixed(0)}% · {t.wrist} {st.skill.maxWristDeg.toFixed(0)}°
            </p>
          )}
          <p className="or-scale">{t.note}</p>
        </>
      )}
    </>
  )
}
