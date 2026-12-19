import { useState } from 'react'
import { useAtlas } from '@/store/useAtlas'
import { OR_STRINGS } from '../strings'
import { activeTrauma } from '../orMode'
import { useOR } from '../useOR'
import type { StepId } from '../anatomy/exposure'
import { FAULT_TEXT, LIMITS, MANUAL, REFS, type FaultId } from './plan'
import type { Measures, ScenarioView } from './scenario'
import { CRANIO_STRINGS } from './strings'
import { useCraniotomy } from './useCraniotomy'

type Strings = (typeof CRANIO_STRINGS)['en']
interface Row {
  label: string
  value: string
  bad: boolean
}

/** The measurements that exist so far, as rows; `bad` when a limit is broken. */
function rows(m: Measures, t: Strings): Row[] {
  const out: Row[] = []
  const add = (label: string, value: string | null, bad = false) => value !== null && out.push({ label, value, bad })
  const mm = (x: number | null) => (x === null ? null : `${x.toFixed(0)} mm`)
  add(t.mIncision, mm(m.incisionMm))
  add(
    t.mBase,
    m.baseMm === null ? null : `${m.baseMm.toFixed(0)} mm · ${t.mRatio} ${m.ratio!.toFixed(2)}`,
    m.baseMm !== null && (m.baseMm < LIMITS.baseMm || m.ratio! > LIMITS.ratio),
  )
  add(t.mHeight, mm(m.heightMm))
  add(t.mSta, m.staMm === null ? null : `≈ ${m.staMm.toFixed(0)} mm`, m.staMm !== null && m.staMm < LIMITS.staMm)
  add(t.mMid, mm(m.midlineMm), m.midlineMm !== null && m.midlineMm < 15)
  add(t.mHoles, m.holes ? `${m.holes}${m.boneMm ? ` · ${t.mBoneMm} ${m.boneMm.toFixed(1)} mm` : ''}` : null)
  add(
    t.mGap,
    m.gapsMm.length ? `${m.gapsMm.map((x) => x.toFixed(0)).join(' / ')} mm` : null,
    m.gapsMm.some((x) => x > LIMITS.holeGapMm),
  )
  add(t.mBone, m.boneCm2 === null ? null : `${m.boneCm2.toFixed(0)} cm²`, m.boneShare !== null && m.boneShare < LIMITS.boneShare)
  add(t.mSinus, mm(m.sinusMm), m.sinusMm !== null && m.sinusMm < LIMITS.sinusMm)
  add(
    t.mDura,
    m.duraCm2 === null ? null : `${m.duraCm2.toFixed(0)} cm² (${((100 * m.duraCm2) / m.boneCm2!).toFixed(0)} %)`,
    m.duraCm2 !== null && m.duraCm2 / m.boneCm2! < LIMITS.duraShare,
  )
  add(t.mCuff, mm(m.cuffMm), m.cuffMm !== null && m.cuffMm < LIMITS.duraCuffMm)
  return out
}

const UNIT: Partial<Record<FaultId, string>> = {
  staNear: 'mm',
  narrow: 'mm',
  ratio: '',
  midline: 'mm',
  plunge: 'mm',
  gap: 'mm',
  sinus: 'mm',
  smallBone: '%',
  duraEdge: 'mm',
  smallDura: '%',
}
const COLOR = { error: '#e5484d', warn: '#e2a336', note: '#5b9bd5' } as const
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function CraniotomyPanel() {
  const lang = useAtlas((s) => s.lang)
  useOR((s) => s.fieldRev)
  useCraniotomy((s) => s.rev)
  const message = useCraniotomy((s) => s.message)
  const [copied, setCopied] = useState(false)
  const sc = activeTrauma()
  if (!sc) return null
  const t: Strings = CRANIO_STRINGS[lang]
  const names = OR_STRINGS[lang]
  const name = (s: StepId) => names[`step_${s}` as keyof typeof names] as string
  const v: ScenarioView = sc.view()
  const step = v.steps[v.todo] as StepId | undefined
  const manual = !!step && MANUAL.includes(step)
  const table = rows(v.measures, t)

  const copy = async () => {
    const lines = [
      names.procTrauma,
      `${t.time}: ${clock(v.seconds)}`,
      ...table.map((r) => `${r.label}: ${r.value}${r.bad ? ' ⚠' : ''}`),
      `${t.faults}:`,
      ...(v.faults.length ? v.faults.map((f) => `- ${FAULT_TEXT[f.id].what[lang]}: ${FAULT_TEXT[f.id].then[lang]}`) : [t.noFaults]),
      `(${t.approx})`,
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <div className="cranio" data-step={step ?? 'done'}>
      <div className="cranio-now">
        <strong>{step ? `${v.todo + 1}/${v.steps.length} · ${name(step)}` : t.done}</strong>
        {step && <p className="or-hint">{t[`help_${step}` as keyof Strings]}</p>}
        {step === 'main' && <p className="or-hint">{t.mainNote}</p>}
        {step === 'burr' && (
          <div className="seg" role="group" aria-label={t.tool}>
            {(['perforator', 'burr'] as const).map((d) => (
              <button key={d} className={v.drill === d ? 'active' : ''} aria-pressed={v.drill === d} onClick={() => sc.setDrill(d)} type="button">
                {t[d]}
              </button>
            ))}
          </div>
        )}
        {manual && <output className="cranio-live" ref={(el) => void (sc.readout = el)} />}
        {message && (
          <p className="or-hint cranio-msg" role="status">
            {message}
          </p>
        )}
        <div className="or-row">
          {step && !manual && (
            <button className="or-chip on" data-act disabled={v.busy} onClick={() => void sc.act()} type="button">
              {t.doIt}
            </button>
          )}
          {step === 'incision' && v.strokes > 0 && (
            <button className="or-chip on" data-finish disabled={!v.canFinish} onClick={() => sc.finishCut()} type="button">
              {t.finishCut}
            </button>
          )}
          {step === 'burr' && (
            <button className="or-chip on" data-finish disabled={!v.canFinish} onClick={() => sc.finishHoles()} type="button">
              {names.stepNext} ▶
            </button>
          )}
          <button className="or-chip" data-undo disabled={v.busy || (v.todo === 0 && !v.strokes)} onClick={() => sc.undo()} type="button">
            {t.undo}
          </button>
          <button className={`or-chip ${v.guide ? 'on' : ''}`} aria-pressed={v.guide} onClick={() => sc.setGuide(!v.guide)} type="button">
            {t.guide}
          </button>
        </div>
      </div>
      <ol className="cranio-steps" aria-label={names.stepsTitle} title={t.studyJump}>
        {v.steps.map((s, i) => (
          <li key={s} className={i === v.todo ? 'now' : i < v.todo ? 'done' : ''}>
            <button type="button" disabled={v.busy} data-jump={s} onClick={() => sc.jump(s)}>
              <i>{i < v.todo ? '✓' : i + 1}</i>
              <span>{name(s)}</span>
              {MANUAL.includes(s) && <em>{v.auto.includes(s) ? t.autoTag : t.manual}</em>}
            </button>
          </li>
        ))}
      </ol>
      {table.length > 0 && (
        <table className="cranio-table">
          <caption>{step ? t.measures : `${t.summary} · ${t.time} ${clock(v.seconds)}`}</caption>
          <tbody>
            {table.map((r) => (
              <tr key={r.label} className={r.bad ? 'bad' : ''}>
                <th scope="row">{r.label}</th>
                <td>
                  {r.value}
                  {r.bad ? ' ⚠' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(v.faults.length > 0 || !step) && (
        <div className="cranio-faults">
          <strong>{t.faults}</strong>
          {v.faults.length === 0 && <p className="or-hint">{t.noFaults}</p>}
          {v.faults.map((f, i) => (
            <p key={`${f.id}${i}`} className="or-hint" data-fault={f.id} style={{ borderLeft: `3px solid ${COLOR[f.level]}`, paddingLeft: 8 }}>
              <b>
                {FAULT_TEXT[f.id].what[lang]}
                {f.value !== undefined && UNIT[f.id] !== undefined ? ` (${f.id === 'ratio' ? f.value.toFixed(2) : f.value.toFixed(0)}${UNIT[f.id] ? ` ${UNIT[f.id]}` : ''})` : ''}
              </b>
              <br />
              {FAULT_TEXT[f.id].then[lang]}
            </p>
          ))}
        </div>
      )}
      {!step && (
        <>
          <div className="or-row">
            <button className="or-chip" onClick={() => void copy()} type="button">
              {copied ? t.copied : t.copyReport}
            </button>
          </div>
          <p className="or-hint" style={{ fontSize: 10.5 }}>
            {t.approx}. {t.sources}: {REFS.join('; ')}
          </p>
        </>
      )}
    </div>
  )
}
