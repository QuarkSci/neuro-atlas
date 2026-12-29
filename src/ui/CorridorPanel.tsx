import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronsDownUp, ChevronsUpDown, Crosshair, Scan, X } from 'lucide-react'
import { fill, UNIT } from '@/data/l10n'
import { PART_BY_ID } from '@/data'
import { CORRIDOR_BY_ID, CORRIDOR_TARGETS, CORRIDORS, type CorridorSide } from '@/data/corridors'
import { grossColor, VESSEL_OVERLAY, type ColorLook } from '@/data/colours'
import { MRI_TEXT } from '@/data/mriVolume'
import type { SystemId } from '@/data/types'
import { useL, useT } from '@/i18n'
import { lineAngles, makeFrame } from '@/or/dbs/geometry'
import type { Mni } from '@/or/types'
import { along, mainRuns, runAt, type CorridorPath } from '@/scene/corridor'
import { activeScene } from '@/scene/sceneRef'
import { useAtlas } from '@/store/useAtlas'
import { DIAMETER, useCorridor } from '@/store/useCorridor'
import { useMri } from '@/store/useMri'
import { useColorLook } from './ColourKey'
import { drawEye, EYE_PX } from './corridorEye'
import { MorphPanel } from './MorphPanel'
import { useEscape } from '@/ui/useEscape'

const SPACE = '#27303d'
const AUTO = {
  title: (n: string) => fill({ en: 'Way to: {n}', uz: "Yo'lak: {n}" }, { n }),
  entry: { en: 'Entry found by the model', uz: 'Kirishni model topdi' },
  note: {
    en: 'The model looked for a short way that keeps off the motor and speech cortex, the deep nuclei and the vessels. You can move the entry. For learning only, not a surgical plan.',
    uz: "Model qisqa va harakat, nutq po'stlog'i, chuqur yadrolar hamda tomirlardan imkon qadar chetroq yo'l qidirdi. Kirishni o'zingiz ko'chirishingiz mumkin. Faqat o'rganish uchun, operatsiya rejasi emas.",
  },
}

/** Colour and name of whatever the path meets; '' is the fluid space between the gyri. */
export function useTissueName() {
  const t = useT()
  const l = useL()
  const look = useColorLook()
  return useMemo(() => ({ name: (id: string) => (id ? l(PART_BY_ID.get(id)?.name) || id : t.coSpace), color: (id: string) => tissueColor(id, look) }), [t, l, look]) // eslint-disable-line react-hooks/exhaustive-deps
}
const tissueColor = (id: string, look: ColorLook) => {
  const p = PART_BY_ID.get(id)
  return p ? grossColor(id, p.system, look).hex : SPACE
}
const vesselColor = (system: string) => VESSEL_OVERLAY[system as SystemId] ?? '#ffffff'

/** The plane across the path at the current depth: drawn coarse while the slider moves, fine once it rests. */
function EyeView({ path, depth, radius }: { path: CorridorPath; depth: number; radius: number }) {
  const t = useT()
  const look = useColorLook()
  const canvas = useRef<HTMLCanvasElement>(null)
  const { mode, basis, safe } = look
  useEffect(() => {
    const scene = activeScene()
    const cv = canvas.current
    if (!scene || !cv) return
    // Two directions the reader can orient by: the one that points up, and the more visible of the rest.
    const medial: Mni = [Math.abs(path.entry[0]) < 3 ? 1 : -Math.sign(path.entry[0]), 0, 0]
    const all: { text: string; dir: Mni }[] = [
      { text: t.coAnterior, dir: [0, 1, 0] },
      { text: Math.abs(path.entry[0]) < 3 ? t.coRight : t.coMedial, dir: medial },
      { text: t.coSuperior, dir: [0, 0, 1] },
    ]
    const seen = (d: Mni) => Math.hypot(d[0] * path.right[0] + d[1] * path.right[1] + d[2] * path.right[2], d[0] * path.up[0] + d[1] * path.up[1] + d[2] * path.up[2])
    const marks = Math.abs(path.dir[1]) < 0.85 ? [all[0], seen(all[1].dir) > 0.5 ? all[1] : all[2]] : [all[2], all[1]]
    const draw = (fine: boolean) =>
      drawEye(cv, { path, t: depth, r: radius, fine, tissueAt: (p) => scene.tissueAt(p), color: (id) => tissueColor(id, { mode, basis, safe }), vessel: vesselColor, marks })
    const now = requestAnimationFrame(() => draw(false))
    const rest = window.setTimeout(() => draw(true), 160)
    return () => {
      cancelAnimationFrame(now)
      clearTimeout(rest)
    }
  }, [path, depth, radius, mode, basis, safe, t])
  return <canvas ref={canvas} width={EYE_PX} height={EYE_PX} className="co-eye" role="img" aria-label={t.coEye} />
}

const mm = (v: number, digits = 0) => v.toFixed(digits)
const point = (p: Mni) => p.map((v) => v.toFixed(1)).join(', ')

/** The card of the corridor section: which route, what it cuts, what it comes near, and the numbers behind it. */
export function CorridorPanel() {
  const t = useT()
  const l = useL()
  const open = useAtlas((s) => s.mode === 'corridor' && !s.inspectorOpen)
  const setMode = useAtlas((s) => s.setMode)
  const co = useCorridor()
  const { name, color } = useTissueName()
  const [expert, setExpert] = useState(false)
  const { path, route, side, pick, folded, diameter } = co
  const ready = route ? CORRIDOR_BY_ID.get(route)! : null
  const depth = path ? co.at * path.length : 0
  const runs = useMemo(() => (path ? mainRuns(path) : []), [path])
  const here = path ? runAt(runs, depth) : null

  const fold = () => {
    co.setFolded(!folded)
    requestAnimationFrame(() => useAtlas.setState((s) => ({ resetTick: s.resetTick + 1 })))
  }

  useEscape(!!pick, () => co.setPick(null))

  const angles = useMemo(() => {
    const ac = PART_BY_ID.get('g-anterior-commissure')?.centroid,
      pc = PART_BY_ID.get('g-posterior-commissure')?.centroid
    return path && ac && pc ? lineAngles(makeFrame(ac as Mni, pc as Mni), path.entry, path.target) : null
  }, [path])

  const targetName = ready ? l(ready.to) : co.targetId ? name(co.targetId) : point(co.target)

  return (
    <MorphPanel
      open={open}
      from="corridor"
      follow
      sheet={() => setMode('explode')}
      className={`inspector corridor-panel ${folded ? 'folded' : ''}`}
      role="complementary"
      aria-label={t.coTitle}
      shape={`${folded}`}
    >
      <header className="co-head">
        <div>
          <h2>{ready ? l(ready.name) : co.auto && co.targetId ? l(AUTO.title(name(co.targetId))) : t.coOwn}</h2>
          <p>
            {ready ? `${l(ready.from)} (${side === 'right' ? t.coRightSide : t.coLeftSide})` : co.auto ? l(AUTO.entry) : t.coOwnEntry} → {targetName}
          </p>
        </div>
        <button className="icon-button co-fold" onClick={fold} aria-expanded={!folded} aria-label={folded ? t.lsUnfold : t.lsFold} title={folded ? t.lsUnfold : t.lsFold}>
          {folded ? <ChevronsUpDown size={16} /> : <ChevronsDownUp size={16} />}
        </button>
        <button className="icon-button sheet-x" onClick={() => setMode('explode')} aria-label={t.close} title={t.close}>
          <X size={17} />
        </button>
      </header>

      {pick && (
        <div className="co-ask" role="status">
          <Crosshair size={16} />
          <span>{pick === 'entry' ? t.coTapEntry : t.coTapTarget}</span>
          <button className="strip-btn" onClick={() => co.setPick(null)}>
            {t.coCancel}
          </button>
        </div>
      )}

      {path && here && (
        <div className="co-now">
          <EyeView path={path} depth={depth} radius={diameter / 2} />
          <div>
            <strong>
              {mm(depth)} {l(UNIT.mm)}
            </strong>
            <span className="co-here">
              <i className="swatch" style={{ background: color(here.id) }} />
              {name(here.id)}
            </span>
            <small>{t.coEye}</small>
          </div>
        </div>
      )}
      {!path && <p className="co-empty">{co.status === 'failed' ? t.coFailed : co.status === 'miss' ? t.coMiss : t.coLoading}</p>}

      {!folded && (
        <div className="co-scroll">
          <section>
            <h3>{t.coRoute}</h3>
            <div className="co-chips" role="radiogroup" aria-label={t.coRoute}>
              {CORRIDORS.map((r) => (
                <button
                  key={r.id}
                  role="radio"
                  aria-checked={route === r.id}
                  className={`co-chip ${route === r.id ? 'on' : ''}`}
                  onClick={() => co.setRoute(r.id)}
                  title={l(r.name)}
                >
                  {l(r.short)}
                </button>
              ))}
            </div>
            {ready && (
              <div className="seg wide co-side" role="radiogroup" aria-label={t.coSide}>
                {(['right', 'left'] as CorridorSide[]).map((s) => (
                  <button key={s} role="radio" aria-checked={side === s} className={side === s ? 'active' : ''} onClick={() => co.setRoute(ready.id, s)}>
                    {s === 'right' ? t.coRightSide : t.coLeftSide}
                  </button>
                ))}
              </div>
            )}
            <div className="co-points">
              <button className={`strip-btn ${pick === 'entry' ? 'accent' : ''}`} aria-pressed={pick === 'entry'} onClick={() => co.setPick(pick === 'entry' ? null : 'entry')}>
                <Crosshair size={14} /> {t.coPickEntry}
              </button>
              <button
                className={`strip-btn ${pick === 'target' ? 'accent' : ''}`}
                aria-pressed={pick === 'target'}
                disabled={!path}
                onClick={() => co.setPick(pick === 'target' ? null : 'target')}
              >
                <Crosshair size={14} /> {t.coPickTarget}
              </button>
            </div>
            <button className="st-mri" data-opens="mri" disabled={!path} onClick={() => useMri.getState().showPlan(co.targetId ? [co.targetId] : [])}>
              <Scan size={15} /> {l(MRI_TEXT.title)}
            </button>
            <label className="co-select">
              <span>{t.coAim}</span>
              <select
                value={CORRIDOR_TARGETS.find((x) => x.id === co.targetId && x.point === co.target)?.id ?? ''}
                onChange={(e) => {
                  const to = CORRIDOR_TARGETS.find((x) => x.id === e.target.value)
                  if (to) co.setTarget(to.point, to.id)
                }}
              >
                <option value="">{t.coAimList}</option>
                {CORRIDOR_TARGETS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {name(x.id)}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} aria-hidden />
            </label>
            <div className="co-width">
              <span>{t.coDiameter}</span>
              <div className="rail-track">
                <input
                  type="range"
                  min={DIAMETER.min}
                  max={DIAMETER.max}
                  step={1}
                  value={diameter}
                  onChange={(e) => co.setDiameter(Number(e.target.value))}
                  aria-label={t.coDiameter}
                  aria-valuetext={`${diameter} ${l(UNIT.mm)}`}
                  style={{ '--v': (diameter - DIAMETER.min) / (DIAMETER.max - DIAMETER.min) } as React.CSSProperties}
                />
              </div>
              <b>
                {diameter} {l(UNIT.mm)}
              </b>
            </div>
          </section>

          {path && (
            <>
              <section>
                <h3>{t.coCuts}</h3>
                {runs.map((r) => (
                  <button
                    key={r.from}
                    className={`co-row ${r === here ? 'on' : r.from > depth ? 'off' : ''}`}
                    aria-current={r === here}
                    onClick={() => co.setAt((r.from + r.to) / 2 / path.length)}
                  >
                    <i className="swatch" style={{ background: color(r.id) }} />
                    <span>{name(r.id)}</span>
                    <b>
                      {mm(r.from)}–{mm(r.to)}
                    </b>
                  </button>
                ))}
              </section>
              <section>
                <h3>{t.coNear}</h3>
                {path.vessels.slice(0, 5).map((v) => (
                  <button key={v.id} className="co-row" onClick={() => co.setAt(v.at / path.length)}>
                    <i className="swatch" style={{ background: vesselColor(v.system) }} />
                    <span>{name(v.id)}</span>
                    <b className={v.mm < diameter / 2 ? 'hit' : ''}>
                      {mm(v.mm, 1)} {l(UNIT.mm)}
                      <small>{t.coAt(mm(v.at))}</small>
                    </b>
                  </button>
                ))}
                <p className="co-note">{path.vessels.some((v) => v.mm < diameter / 2) ? t.coVesselsIn(path.vessels.filter((v) => v.mm < diameter / 2).length) : t.coVesselsOut}</p>
              </section>
              <section>
                <button className="co-more" aria-expanded={expert} onClick={() => setExpert(!expert)}>
                  {t.coExpert} <ChevronDown size={14} />
                </button>
                {expert && (
                  <>
                    <dl className="spec-grid">
                      <dt>{t.coLenCortex}</dt>
                      <dd>
                        {mm(path.length, 1)} {l(UNIT.mm)}
                      </dd>
                      {path.bone && (
                        <>
                          <dt>{t.coLenBone}</dt>
                          <dd>
                            {mm(Math.hypot(...path.bone.map((v, i) => v - path.target[i])), 1)} {l(UNIT.mm)}
                          </dd>
                        </>
                      )}
                      {angles && (
                        <>
                          <dt>{t.coSagittal}</dt>
                          <dd>{mm(angles.sagittalDeg, 1)}°</dd>
                          <dt>{t.coCoronal}</dt>
                          <dd>{mm(angles.coronalDeg, 1)}°</dd>
                        </>
                      )}
                      {path.bone && (
                        <>
                          <dt>{t.coMniBone}</dt>
                          <dd>{point(path.bone)}</dd>
                        </>
                      )}
                      <dt>{t.coMniCortex}</dt>
                      <dd>{point(path.entry)}</dd>
                      <dt>{t.coMniHere}</dt>
                      <dd>{point(along(path, depth))}</dd>
                      <dt>{t.coMniTarget}</dt>
                      <dd>{point(path.target)}</dd>
                    </dl>
                    <h3>{t.coVolume}</h3>
                    {co.shares
                      .filter((s) => s.mm3 >= 5)
                      .map((s) => (
                        <div key={s.id} className="co-row">
                          <i className="swatch" style={{ background: color(s.id) }} />
                          <span>{name(s.id)}</span>
                          <b>
                            {mm(s.mm3 / 1000, 2)} {l(UNIT.cm3)}
                          </b>
                        </div>
                      ))}
                  </>
                )}
              </section>
            </>
          )}
          {co.auto && <p className="co-note">{l(AUTO.note)}</p>}
          {ready?.note && <p className="co-note">{l(ready.note)}</p>}
          <p className="co-note">{t.coNote}</p>
          {ready && (
            <p className="co-refs">
              {ready.refs.map((r) => (
                <a key={r.label} href={r.url} target="_blank" rel="noreferrer">
                  {r.label} <ArrowUpRight size={12} />
                </a>
              ))}
            </p>
          )}
        </div>
      )}
    </MorphPanel>
  )
}
