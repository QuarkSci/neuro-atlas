import { baseLang, useAtlas } from '@/store/useAtlas'
import { OR_STRINGS } from '../strings'
import { activeAnatomy, activeField } from '../orMode'
import { useOR } from '../useOR'
import { PROCEDURES, type ProcedureId, type StepId } from './exposure'
import type { LayerKind } from './shells'
import { CraniotomyPanel } from '../craniotomy/CraniotomyPanel'

const NAMES: Record<LayerKind, { uz: string; en: string }> = {
  dura: { uz: 'Dura', en: 'Dura' },
  arachnoid: { uz: 'Araxnoid', en: 'Arachnoid' },
  csf: { uz: 'Likvor', en: 'CSF' },
}
const PROC_KEY = { kocher: 'procKocher', frontal: 'procFrontal', pterional: 'procPterional', trauma: 'procTrauma' } as const

const f1 = (x: number) => x.toFixed(1)

/**
 * The opening of the head. In the operation view the panel plans a procedure and walks its steps: each step opens only its own layer
 * inside the planned field (RL-D1). The study view keeps the whole-layer membrane chips for teaching.
 */
export function LayersPanel() {
  const lang = useAtlas((s) => baseLang(s.lang))
  const view = useOR((s) => s.view)
  useOR((s) => s.fieldRev)
  const set = useOR((s) => s.set)
  const t = OR_STRINGS[lang]
  const an = activeAnatomy()
  const field = activeField()
  if (!an) return null
  const uz = lang === 'uz'
  const viewSeg = (
    <div className="or-row">
      <div className="seg" role="group" aria-label={t.procedure} title={t.viewHint}>
        <button className={view === 'surgery' ? 'active' : ''} aria-pressed={view === 'surgery'} onClick={() => set({ view: 'surgery' })} type="button">
          {t.viewSurgery}
        </button>
        <button className={view === 'study' ? 'active' : ''} aria-pressed={view === 'study'} onClick={() => set({ view: 'study' })} type="button">
          {t.viewStudy}
        </button>
      </div>
    </div>
  )
  if (view === 'study' || !field)
    return (
      <>
        {viewSeg}
        <div className="or-row">
          <span className="or-label">{uz ? 'Pardalar' : 'Membranes'}</span>
          {(['dura', 'arachnoid', 'csf'] as const).map((k) => (
            <button key={k} className={`or-chip ${an.isVisible(k) ? 'on' : ''}`} aria-pressed={an.isVisible(k)} onClick={() => an.setLayer(k, !an.isVisible(k))} type="button">
              {NAMES[k][lang]}
            </button>
          ))}
        </div>
      </>
    )
  const proc = field.proc
  const rep = proc?.id === 'trauma' ? null : field.report()
  const key = (s: StepId) => t[`step_${s}` as keyof typeof t] as string
  return (
    <>
      {viewSeg}
      <div className="or-row" style={{ flexWrap: 'wrap', gap: 6 }}>
        <span className="or-label">{t.procedure}</span>
        {(Object.keys(PROCEDURES) as ProcedureId[]).map((id) => (
          <button
            key={id}
            className={`or-chip ${proc?.id === id ? 'on' : ''}`}
            style={{ whiteSpace: 'nowrap' }}
            aria-pressed={proc?.id === id}
            onClick={() => (proc?.id === id ? field.close() : (field.plan(id), set({ camera: useOR.getState().camera })))}
            type="button"
          >
            {t[PROC_KEY[id]]}
          </button>
        ))}
      </div>
      {proc?.id === 'trauma' && <CraniotomyPanel />}
      {rep && proc && proc.id !== 'trauma' && (
        <>
          <ol className="or-steps" aria-label={t.stepsTitle} style={{ margin: '4px 0', paddingLeft: 18, fontSize: 12, lineHeight: 1.5 }}>
            {rep.steps.map((s, i) => (
              <li key={s} style={{ opacity: i > rep.stepIndex ? 0.45 : 1, fontWeight: i === rep.stepIndex ? 700 : 400 }}>
                <button type="button" className="or-link" style={{ all: 'unset', cursor: 'pointer' }} onClick={() => field.setStep(s, 1)}>
                  {key(s)}
                  {i < rep.stepIndex ? ' ✓' : ''}
                </button>
              </li>
            ))}
          </ol>
          <div className="or-row">
            <button className="or-chip" disabled={rep.stepIndex <= 0} onClick={() => field.prev()} type="button">
              ◀ {t.stepBack}
            </button>
            <label className="or-label" style={{ flex: 1 }}>
              {key(rep.step)}
              <input type="range" min={0} max={1} step={0.02} value={rep.progress[rep.step]} onChange={(e) => field.setProgress(+e.target.value)} />
            </label>
            <button className="or-chip" disabled={rep.stepIndex >= rep.steps.length - 1} onClick={() => field.next()} type="button">
              {t.stepNext} ▶
            </button>
          </div>
          <div className="or-row">
            <button className={`or-chip ${field.drapeOn ? 'on' : ''}`} aria-pressed={field.drapeOn} onClick={() => field.setDrape(!field.drapeOn)} type="button">
              {t.drape}
            </button>
            <button className="or-chip" onClick={() => field.close()} type="button">
              {t.closeField}
            </button>
          </div>
          <p className="or-hint">
            {t.rIncision} {f1(rep.incisionMm)} mm
            {rep.baseMm != null && rep.heightMm != null && ` · ${t.rBase} ${f1(rep.baseMm)} mm, ${t.rHeight} ${f1(rep.heightMm)} mm${rep.ratio! > 1.3 ? ` ⚠ ${t.rRatioWarn}` : ''}`}
            {` · ${t.rSoft} ${f1(rep.softMm)} mm · ${t.rBone} ${f1(rep.boneMm)} mm · ${t.rGap} ${f1(rep.gapMm)} mm (${t.provisional})`}
            {rep.boneWindowMm2 > 0 && ` · ${t.rBoneWin} ${rep.boneWindowMm2.toFixed(0)} mm²`}
            {rep.duraWindowMm2 > 0 && ` · ${t.rDuraWin} ${rep.duraWindowMm2.toFixed(0)} mm²`}
            {rep.sssMm != null && ` · ${t.rSss} ${f1(rep.sssMm)} mm`}
          </p>
          {rep.gyri.length > 0 && (
            <p className="or-hint">
              {t.rGyri}: {rep.gyri.map((g) => `${g.id.replace(/^g-/, '').replace(/-/g, ' ')} ${g.mm2.toFixed(0)} mm²`).join(' · ')}
            </p>
          )}
        </>
      )}
    </>
  )
}
