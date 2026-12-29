import { useEffect, useMemo, useState } from 'react'
import { Vector3 } from 'three'
import { create } from 'zustand'
import { baseLang, useAtlas, type Lang } from '@/store/useAtlas'
import { activeScene } from '@/scene/sceneRef'
import { activeEvd, activeField, activeRoom } from '../orMode'
import { useDbs } from '../dbs/useDbs'
import { useEvd } from '../evd/useEvd'
import { OR_STRINGS } from '../strings'
import { useOR } from '../useOR'
import { pinReport, type PinSite } from './pins'

/** Preparation of the head (RL-B3): hair or shaved, where the clamp sits, and the measurements behind both. */
export const useHead = create<{ shaved: boolean; site: PinSite; data: boolean }>(() => ({ shaved: false, site: 'standard', data: false }))
if (import.meta.env.DEV) (window as unknown as { __head: typeof useHead }).__head = useHead

const LANDMARK: Record<string, { uz: string; en: string }> = {
  v: { uz: 'Tepa nuqta (vertex)', en: 'Vertex' },
  op: { uz: 'Ensa nuqtasi (opisthocranion)', en: 'Opisthocranion' },
  g: { uz: 'Glabella', en: 'Glabella' },
  n: { uz: 'Nasion', en: 'Nasion' },
  mn: { uz: 'Burun suyagi o‘rtasi', en: 'Mid-nasal' },
  rhi: { uz: 'Rhinion', en: 'Rhinion' },
  ss: { uz: 'Subspinale', en: 'Subspinale' },
  pr: { uz: 'Prosthion', en: 'Prosthion' },
  id: { uz: 'Infradentale', en: 'Infradentale' },
  sm: { uz: 'Supramentale', en: 'Supramentale' },
  pg: { uz: 'Pogonion', en: 'Pogonion' },
  gn: { uz: 'Gnathion', en: 'Gnathion' },
  me: { uz: 'Menton', en: 'Menton' },
  mso: { uz: 'Qosh usti cheti', en: 'Mid-supraorbital' },
  mio: { uz: 'Ko‘z osti cheti', en: 'Mid-infraorbital' },
  zy: { uz: 'Zygion (yonoq)', en: 'Zygion' },
  go: { uz: 'Gonion (jag‘ burchagi)', en: 'Gonion' },
  mr: { uz: 'Jag‘ shoxi o‘rtasi', en: 'Mid-ramus' },
  mmb: { uz: 'Jag‘ tanasi o‘rtasi', en: 'Mid-mandibular body' },
}
const BONE: [string, { uz: string; en: string }][] = [
  ['frontal', { uz: 'peshona', en: 'frontal' }],
  ['parietal', { uz: 'tepa', en: 'parietal' }],
  ['temporal', { uz: 'chakka', en: 'temporal' }],
  ['occipital', { uz: 'ensa', en: 'occipital' }],
  ['sphenoid', { uz: 'ponasimon', en: 'sphenoid' }],
]
const boneName = (id: string, lang: Lang) => BONE.find(([k]) => id.includes(k))?.[1][lang] ?? id

/** From the head centre towards the Kocher point the EVD session finds on this skull (scene axes: +x = the patient's left). */
const kocherDir = (side: 'right' | 'left') => new Vector3(side === 'right' ? -0.285 : 0.285, 0.626, 0.726)

export function HeadPanel() {
  const lang = useAtlas((s) => baseLang(s.lang))
  const { shaved, site, data } = useHead()
  const rev = useOR((s) => s.fieldRev)
  const view = useOR((s) => s.view)
  const dbs = useDbs((s) => s.open)
  const evd = useEvd((s) => s.open)
  const t = OR_STRINGS[lang]
  const room = activeRoom()
  const field = activeField()
  const proc = view === 'surgery' && field?.active ? field.proc : null
  // A craniotomy needs the whole head shaved here; a burr hole keeps the strip clipped round it. DBS is bilateral.
  const mustShave = dbs || (!!proc && proc.id !== 'kocher')

  const [evdSide, setEvdSide] = useState<'right' | 'left'>('right')
  useEffect(() => {
    if (!evd) return
    const off = activeEvd()?.session.subscribe((s) => setEvdSide(s.options.side))
    return () => void off?.()
  }, [evd])

  useEffect(() => {
    if (!room) return
    if (!proc) room.setPins(site)
    // The patch round a burr hole is clipped once that operation is chosen, not before.
    const strip = proc?.id === 'kocher' && field?.frame && field.grid ? field.frame.point(0, 0, field.grid.scalp(0, 0)) : evd ? room.scalp.surfaceAt(kocherDir(evdSide)) : null
    room.setHair(shaved || mustShave, !proc, strip)
    activeScene()?.redraw()
  }, [room, proc, field, rev, site, shaved, mustShave, evd, evdSide])

  const used: PinSite = proc ? (proc.id === 'pterional' || proc.id === 'trauma' ? 'lateral' : 'standard') : site
  const pins = useMemo(() => {
    if (!data || !room) return []
    const g = proc && field ? proc.incision.map((q) => field.frame!.point(q[0], q[1], field.grid!.scalp(q[0], q[1]))) : null
    return pinReport(used, room.scalp.centre, room.scalp.surfaceAt, g)
  }, [data, room, used, proc, field])
  if (!room?.head) return null
  const tissue = room.head.meta.tissue ?? []
  const mm = (x: number | null) => (x === null ? '–' : x.toFixed(1))

  return (
    <section className="head-prep" aria-label={t.headTitle}>
      <div className="or-row">
        <span className="or-label">{t.headHair}</span>
        <div className="seg" role="group" aria-label={t.headHair}>
          <button
            className={!(shaved || mustShave) ? 'active' : ''}
            disabled={mustShave}
            aria-pressed={!(shaved || mustShave)}
            onClick={() => useHead.setState({ shaved: false })}
            type="button"
          >
            {t.headHairOn}
          </button>
          <button className={shaved || mustShave ? 'active' : ''} aria-pressed={shaved || mustShave} onClick={() => useHead.setState({ shaved: true })} type="button">
            {t.headShaved}
          </button>
        </div>
      </div>
      <div className="or-row">
        <span className="or-label">{t.headClamp}</span>
        <div className="seg" role="group" aria-label={t.headClamp}>
          {(['standard', 'lateral'] as const).map((k) => (
            <button key={k} className={used === k ? 'active' : ''} disabled={!!proc} aria-pressed={used === k} onClick={() => useHead.setState({ site: k })} type="button">
              {k === 'standard' ? t.headClampStd : t.headClampLat}
            </button>
          ))}
        </div>
      </div>
      <button className={`or-chip ${data ? 'on' : ''}`} aria-expanded={data} onClick={() => useHead.setState({ data: !data })} type="button">
        {t.headData}
      </button>
      {data && (
        <div className="head-data">
          <table className="cranio-table">
            <caption>{t.pinTitle}</caption>
            <thead>
              <tr>
                <th />
                <th>{t.pinBone}</th>
                <th>{t.pinSinus}</th>
                <th>{t.pinCut}</th>
              </tr>
            </thead>
            <tbody>
              {pins.map((p) => (
                <tr key={p.i} title={`MNI ${p.mni.map((v) => v.toFixed(0)).join(', ')}`}>
                  <th>
                    {p.i ? `${t.pinPair} ${p.i}` : t.pinSingle} · {boneName(p.bone, lang)}
                  </th>
                  <td className={p.warn.includes('thin') ? 'warn' : ''}>{mm(p.boneMm)}</td>
                  <td className={p.warn.includes('sinus') ? 'warn' : ''}>{mm(p.sinusMm)}</td>
                  <td className={p.warn.includes('incision') ? 'warn' : ''}>{mm(p.incisionMm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pins.some((p) => p.warn.includes('thin')) && <p className="cranio-msg">{t.pinThin}</p>}
          {pins.some((p) => p.warn.includes('squama')) && <p className="cranio-msg">{t.pinSquama}</p>}
          {pins.some((p) => p.warn.includes('frontal')) && <p className="cranio-msg">{t.pinFrontal}</p>}
          <p className="or-hint">{t.pinNote}</p>
          {tissue.length > 0 && (
            <table className="cranio-table">
              <caption>{t.tissueTitle}</caption>
              <thead>
                <tr>
                  <th />
                  <th>{t.tissueHere}</th>
                  <th>{t.tissueSource}</th>
                </tr>
              </thead>
              <tbody>
                {tissue.map((k) => {
                  const [id, side] = k.id.split('_')
                  return (
                    <tr key={k.id}>
                      <th>
                        {LANDMARK[id]?.[lang] ?? id}
                        {side ? (side === 'l' ? t.sideL : t.sideR) : ''}
                        {k.fitted ? '' : ' *'}
                      </th>
                      <td className={k.mm !== null && Math.abs(k.mm - k.mean) > k.sd ? 'warn' : ''}>{mm(k.mm)}</td>
                      <td>
                        {k.mean.toFixed(1)} ± {k.sd.toFixed(1)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <p className="or-hint">{t.tissueNote}</p>
        </div>
      )}
    </section>
  )
}
