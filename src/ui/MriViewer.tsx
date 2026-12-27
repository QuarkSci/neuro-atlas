import { useEffect, useMemo, useRef, useState } from 'react'
import { LayoutGrid, LocateFixed, X, ZoomIn } from 'lucide-react'
import { PART_BY_ID } from '@/data'
import { CORRIDOR_BY_ID } from '@/data/corridors'
import { MRI_TEXT as M, MRI_VOLUME, labelName, partOfLabel } from '@/data/mriVolume'
import { ARTERIES, STROKE_TEXT, place, routeLength } from '@/data/stroke'
import { CORRIDOR_TINT } from '@/data/colours'
import { useL, useT } from '@/i18n'
import { PLANES, clampMni, drawPlane, fromPicture, labelAt, loadLabels, loadScan, regionOf, toPicture, type MriRegion, type MriVolumeKind, type PlaneId } from '@/scene/mriVolume'
import { alongScan, lineOnScan, loadFed, lostOnScan, type ScanLine } from '@/scene/mriPlan'
import { ballOnScan } from '@/scene/mriBall'
import { drawStroke, lesionOf, loadMask } from '@/scene/mriStroke'
import { STROKE_KINDS, STROKE_MRI_TEXT as SM, lookAt, type StrokeKind } from '@/data/strokeMri'
import { StrokeAge } from './StrokeAge'
import { useAtlas } from '@/store/useAtlas'
import { useCorridor } from '@/store/useCorridor'
import { useMri } from '@/store/useMri'
import { useStroke } from '@/store/useStroke'
import { MorphDialog } from './MorphPanel'

type V3 = [number, number, number]
const ORDER: PlaneId[] = ['axial', 'coronal', 'sagittal']
const LETTER = ['x', 'y', 'z']
const ZOOMS = [1, 2, 4]
/** Arteries and branches that feed only deep tissue: a small infarct there is a lacunar one. A ball 20 mm wide, the usual upper limit, holds 4.2 ml. */
const PERFORATOR = /^(pons|acha\/|pca\/(thalamic|midbrain)|(mca|aca)\/deep)/
const LACUNE_ML = 4.2

/** A corridor in the viewer: the line, how far along it the tip is, and the tube's width. */
interface Way {
  line: ScanLine
  at: number
  diameter: number
}
const xy = (id: PlaneId, p: V3) =>
  toPicture(id, p)
    .map((v) => v.toFixed(1))
    .join()

type Paint = (cv: HTMLCanvasElement, id: PlaneId, p: V3) => void

/** One plane: the scan, the border of the marked area, the stroke or corridor, and the cross. */
function Plane({
  id,
  paint,
  title,
  outline,
  lost,
  way,
  at,
  zoom,
  centre,
  go,
}: {
  id: PlaneId
  paint: Paint
  /** Instead of the plane's name. */
  title?: string
  outline: string
  lost: string
  way: Way | null
  at: V3
  zoom: number
  centre: V3
  go: (p: V3) => void
}) {
  const l = useL()
  const t = useT()
  const cv = useRef<HTMLCanvasElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const { axis, w, h } = PLANES[id]
  const now = useRef(at)
  now.current = at
  const send = useRef(go)
  send.current = go
  useEffect(() => {
    if (cv.current) paint(cv.current, id, now.current)
  }, [paint, id, at[axis]]) // eslint-disable-line react-hooks/exhaustive-deps -- the picture depends on its own axis only
  const step = (by: number) => {
    const p = [...now.current] as V3
    p[axis] += by * MRI_VOLUME.step
    send.current(clampMni(p))
  }
  // React's wheel listener is passive; the page must not scroll with the slices.
  useEffect(() => {
    const el = inner.current?.parentElement
    if (!el) return
    let rest = 0
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      rest -= e.deltaMode ? e.deltaY * 16 : e.deltaY
      const n = Math.trunc(rest / 12)
      if (n) step(Math.max(-6, Math.min(6, n)))
      rest -= n * 12
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const point = (e: React.PointerEvent) => {
    const r = inner.current!.getBoundingClientRect()
    go(fromPicture(id, [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h], now.current))
  }
  const [u, v] = toPicture(id, at)
  const [cu, cv0] = toPicture(id, centre)
  // Zoomed in, the marked place comes to the middle as far as the picture allows.
  const hold = (c: number) => Math.max(0.5 / zoom, Math.min(1 - 0.5 / zoom, c))
  const ends = id === 'sagittal' ? [l(M.front), l(M.rear)] : [t.svRightShort, t.svLeftShort]
  return (
    <figure className="mv-plane">
      <figcaption>
        <b>{title ?? l(M[id])}</b>
        <span>
          {LETTER[axis]} = {at[axis].toFixed(1)} mm
        </span>
      </figcaption>
      <div
        className="mv-view"
        style={{ aspectRatio: `${w} / ${h}` }}
        tabIndex={0}
        role="slider"
        aria-label={title ? `${title}, ${l(M[id])}` : l(M[id])}
        aria-valuenow={Math.round(at[axis])}
        aria-valuetext={`${LETTER[axis]} ${at[axis].toFixed(1)} mm`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          point(e)
        }}
        onPointerMove={(e) => e.buttons === 1 && point(e)}
        onKeyDown={(e) => {
          const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]
          if (!by) return
          e.preventDefault()
          step(by)
        }}
      >
        <div ref={inner} className="mv-inner" style={{ transform: `scale(${zoom}) translate(${(0.5 / zoom - hold(cu / w)) * 100}%, ${(0.5 / zoom - hold(cv0 / h)) * 100}%)` }}>
          <canvas ref={cv} width={w} height={h} />
          <svg viewBox={`0 0 ${w} ${h}`}>
            {lost && <path className="mv-lost" d={lost} fillRule="evenodd" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 1.6 / zoom }} />}
            {outline && <path className="mv-area" d={outline} fillRule="evenodd" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 1.8 / zoom }} />}
            {way && (
              <>
                <path
                  className="mv-way ahead"
                  d={`M${xy(id, alongScan(way.line, way.at))}L${xy(id, way.line.target)}`}
                  style={{ strokeWidth: 2.4 / zoom, strokeDasharray: `${5 / zoom} ${4 / zoom}` }}
                />
                <path className="mv-way" d={`M${xy(id, way.line.entry)}L${xy(id, alongScan(way.line, way.at))}`} style={{ strokeWidth: way.diameter / MRI_VOLUME.step }} />
                <circle className="mv-target" cx={toPicture(id, way.line.target)[0]} cy={toPicture(id, way.line.target)[1]} r={3.4 / Math.sqrt(zoom)} />
              </>
            )}
            <path
              className="mv-cross"
              d={`M${u},0V${v - 9}M${u},${v + 9}V${h}M0,${v}H${u - 9}M${u + 9},${v}H${w}`}
              vectorEffect="non-scaling-stroke"
              style={{ strokeWidth: 1 / zoom }}
            />
          </svg>
        </div>
        <i className="mv-end">{ends[0]}</i>
        <i className="mv-end right">{ends[1]}</i>
      </div>
    </figure>
  )
}

function Viewer() {
  const l = useL()
  const { parts, show, layers, plan: planned, focus } = useMri()
  // Whatever plan is open in 3D comes along.
  const mode = useAtlas((s) => s.mode)
  const st = useStroke()
  const co = useCorridor()
  const clot = planned && mode === 'stroke' ? place(st.artery, st.side, st.branch, st.mm) : null
  const path = planned && mode === 'corridor' ? co.path : null
  /** A dead area is on the scan: its age and the stroke sequences apply. */
  const ill = !!clot || !!focus
  const [fed, setFed] = useState<Uint8Array | null>(null)
  const [plan, setPlan] = useState(true)
  const [kind, setKind] = useState<StrokeKind>(ill ? 'dwi' : 't1')
  const [four, setFour] = useState(false)
  const [mask, setMask] = useState<Uint8Array | null>(null)
  const [t1, setT1] = useState<Uint8Array | null>(null)
  const [scan, setScan] = useState<{ d: Uint8Array; base: MriVolumeKind } | null>(null)
  const [labels, setLabels] = useState<Uint8Array | null>(null)
  const [failed, setFailed] = useState(false)
  const [at, setAt] = useState<V3>([0, 0, 0])
  const [centre, setCentre] = useState<V3>([0, 0, 0])
  const [zoom, setZoom] = useState(1)
  const [lines, setLines] = useState(true)
  useEffect(() => {
    let live = true
    // DWI, ADC and FLAIR are worked out from T2.
    loadScan(kind === 't1' ? 't1' : 't2').then(
      (d) => live && setScan({ d, base: kind === 't1' ? 't1' : 't2' }),
      () => live && setFailed(true),
    )
    loadLabels().then(
      (d) => live && setLabels(d),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [kind])
  const wantsFed = !!clot
  useEffect(() => {
    if (!ill) return
    let live = true
    Promise.all([wantsFed ? loadFed() : null, loadMask(), loadScan('t1')]).then(
      ([d, m, one]) => live && (setFed(d), setMask(m), setT1(one)),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [ill, wantsFed])
  const region = useMemo(() => (labels ? regionOf(parts, labels) : null), [labels, parts, layers]) // eslint-disable-line react-hooks/exhaustive-deps
  const ball = useMemo(() => (focus && mask ? ballOnScan(focus.at, focus.r, mask) : null), [focus, mask])
  const lost = useMemo(() => (fed && clot ? lostOnScan(fed, clot.first, clot.last) : (ball?.region ?? null)), [fed, clot?.first, clot?.last, ball]) // eslint-disable-line react-hooks/exhaustive-deps
  const lesion = useMemo(() => (fed && clot ? lesionOf(fed, clot.first, clot.last) : (ball?.lesion ?? null)), [fed, clot?.first, clot?.last, ball]) // eslint-disable-line react-hooks/exhaustive-deps
  const look = useMemo(() => lookAt(st.hours), [st.hours])
  const paints = useMemo(() => {
    const make = (k: StrokeKind): Paint | null => {
      if (!ill) return scan ? (cv, id, p) => drawPlane(cv, scan.d, id, p) : null
      const base = k === 't1' ? t1 : scan?.base === 't2' ? scan.d : null
      return base && mask ? (cv, id, p) => drawStroke(cv, base, mask, k, lesion, look, id, p) : null
    }
    return four && ill ? STROKE_KINDS.slice(0, 4).map(make) : [make(kind)]
  }, [ill, scan, t1, mask, lesion, look, kind, four])
  const targetId = path ? co.targetId : null
  const line = useMemo(
    () => (labels && path ? lineOnScan(path, !targetId ? null : parts.length === 1 && parts[0] === targetId ? region : regionOf([targetId], labels), labels) : null),
    [labels, path, targetId, region],
  ) // eslint-disable-line react-hooks/exhaustive-deps
  const way: Way | null = line && plan ? { line, at: co.at, diameter: co.diameter } : null
  // Marked from inside the viewer: the cross is already where the reader put it.
  const stay = useRef(false)
  useEffect(() => {
    if (!region) return
    if (!stay.current) {
      setAt(region.centre)
      setCentre(region.centre)
    }
    stay.current = false
  }, [region])
  // Nothing else marked: start in the middle of the stroke. Moving the clot leaves the planes where they are.
  const placed = useRef(false)
  useEffect(() => {
    if (!lost || parts.length || placed.current) return
    placed.current = true
    setAt(lost.centre)
    setCentre(lost.centre)
    // A few millimetres in a whole head are easy to miss.
    if (lost.ml != null && lost.ml <= LACUNE_ML) setZoom(2)
  }, [lost, parts])
  // The three planes follow the tip of the instrument.
  useEffect(() => {
    if (!line) return
    const p = clampMni(alongScan(line, co.at))
    setAt(p)
    setCentre(p)
  }, [line, co.at])
  const draw = (r: MriRegion | null, id: PlaneId, p: V3) => (r ? r.outline(id, p).map((o) => `M${o.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}Z`) : []).join('')
  const outline = (id: PlaneId, p: V3) => (lines ? draw(region, id, p) : '')
  const dead = (id: PlaneId, p: V3) => (plan ? draw(lost, id, p) : '')
  /* eslint-disable react-hooks/exhaustive-deps -- each border depends on its own axis only */
  const ax = useMemo(() => outline('axial', at), [region, lines, at[2]])
  const cor = useMemo(() => outline('coronal', at), [region, lines, at[1]])
  const sa = useMemo(() => outline('sagittal', at), [region, lines, at[0]])
  const lax = useMemo(() => dead('axial', at), [lost, plan, at[2]])
  const lco = useMemo(() => (four ? '' : dead('coronal', at)), [lost, plan, at[1], four])
  const lsa = useMemo(() => (four ? '' : dead('sagittal', at)), [lost, plan, at[0], four])
  /* eslint-enable react-hooks/exhaustive-deps */
  const lostPaths = { axial: lax, coronal: lco, sagittal: lsa }
  const paths = { axial: ax, coronal: cor, sagittal: sa }

  const full = clot ? routeLength(st.artery, st.side, st.branch) || 1 : 1
  if (failed) return <p className="mv-wait">{l(M.failed)}</p>
  if (!scan || !labels || (wantsFed && !fed) || paints.some((p) => !p)) return <p className="mv-wait">{l(M.loading)}</p>
  const sheet = four && ill
  const label = labelAt(labels, at)
  const part = label
    ? partOfLabel(label, at[0])
        .map((id) => PART_BY_ID.get(id))
        .find(Boolean)
    : undefined
  const under = label ? (part ? l(part.name) : l(labelName(label))) : l(M.outside)
  return (
    <>
      <div className="mv-tools">
        <div className="seg" role="radiogroup" aria-label="MRI">
          {(ill ? STROKE_KINDS : (['t1', 't2'] as const)).map((k) => (
            <button
              key={k}
              role="radio"
              aria-checked={!sheet && kind === k}
              className={!sheet && kind === k ? 'active' : ''}
              onClick={() => {
                setKind(k)
                setFour(false)
              }}
            >
              {k.toUpperCase()}
            </button>
          ))}
        </div>
        {ill && (
          <button
            className={`sv-chip ${sheet ? 'active' : ''}`}
            aria-pressed={sheet}
            onClick={() => {
              if (kind === 't1') setKind('t2')
              setFour(!four)
            }}
          >
            <LayoutGrid size={13} /> {l(SM.four)}
          </button>
        )}
        {region && (
          <button className={`sv-chip mv-chip ${lines ? 'active' : ''}`} aria-pressed={lines} onClick={() => setLines(!lines)}>
            <i style={{ background: '#ff8a55' }} />
            {l(clot || path ? M.area : M.outline)}
          </button>
        )}
        {(lost || line) && (
          <button className={`sv-chip mv-chip ${plan ? 'active' : ''}`} aria-pressed={plan} onClick={() => setPlan(!plan)}>
            <i style={{ background: lost ? '#a895ff' : CORRIDOR_TINT }} />
            {l(focus ? M.lesion : lost ? M.lost : M.way)}
          </button>
        )}
        <button
          className={`sv-chip ${zoom > 1 ? 'active' : ''}`}
          aria-label={l(M.zoom)}
          onClick={() => {
            setZoom(ZOOMS[(ZOOMS.indexOf(zoom) + 1) % ZOOMS.length])
            setCentre(at)
          }}
        >
          <ZoomIn size={13} /> {zoom}×
        </button>
        {region && (
          <button
            className="sv-chip"
            onClick={() => {
              setAt(region.centre)
              setCentre(region.centre)
            }}
          >
            <LocateFixed size={13} /> {l(M.back)}
          </button>
        )}
      </div>
      <div className={`mv-planes ${sheet ? 'four' : ''} ${ill ? 'aged' : ''}`}>
        {sheet &&
          STROKE_KINDS.slice(0, 4).map((k, i) => (
            <Plane
              key={k}
              id="axial"
              paint={paints[i]!}
              title={k.toUpperCase()}
              outline={paths.axial}
              lost={lostPaths.axial}
              way={null}
              at={at}
              zoom={zoom}
              centre={centre}
              go={setAt}
            />
          ))}
        {!sheet &&
          ORDER.map((id) => <Plane key={id} id={id} paint={paints[0]!} outline={paths[id]} lost={lostPaths[id]} way={way} at={at} zoom={zoom} centre={centre} go={setAt} />)}
      </div>
      {clot && (
        <label className="mv-slide">
          <span>
            {l(M.clot)}: <b>{clot.segment}</b>, {l(clot.name)}
          </span>
          <div className="rail-track">
            <input
              type="range"
              min={0}
              max={Math.round(full)}
              step={1}
              value={Math.round(st.mm)}
              onChange={(e) => st.setMm(Number(e.target.value))}
              aria-label={l(M.clot)}
              aria-valuetext={`${clot.segment}, ${Math.round(clot.mm)} mm`}
              style={{ '--v': Math.min(1, st.mm / full) } as React.CSSProperties}
            />
          </div>
          <b>{Math.round(clot.mm)} mm</b>
        </label>
      )}
      {ill && <StrokeAge small={!!lost?.ml && lost.ml <= LACUNE_ML && (!!focus || PERFORATOR.test(`${st.artery}/${st.branch}`))} />}
      {line && (
        <label className="mv-slide">
          <span>
            {l(M.depth)}: <b>{(co.at * line.length).toFixed(0)} mm</b>
          </span>
          <div className="rail-track">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(co.at * 100)}
              onChange={(e) => co.setAt(Number(e.target.value) / 100)}
              aria-label={l(M.depth)}
              aria-valuetext={`${(co.at * line.length).toFixed(0)} mm`}
              style={{ '--v': co.at } as React.CSSProperties}
            />
          </div>
          <b>
            {((1 - co.at) * line.length).toFixed(0)} mm {l(M.left)}
          </b>
        </label>
      )}
      <div className="mv-foot">
        <div className="mv-read">
          <span>
            {l(M.here)}: <b>{under}</b>
          </span>
          <span className="mv-mni">MNI {at.map((v) => v.toFixed(1)).join(', ')}</span>
          {region?.ml != null && (
            <span>
              {l(M.volume)}: <b>{region.ml < 10 ? region.ml.toFixed(1) : Math.round(region.ml)} ml</b>
            </span>
          )}
          {lost?.ml != null && (
            <span>
              {l(focus ? M.lesionMl : M.lostMl)}: <b>{lost.ml < 10 ? lost.ml.toFixed(focus ? 2 : 1) : Math.round(lost.ml)} ml</b>
            </span>
          )}
          {part && !parts.includes(part.id) && (
            <button
              className="strip-btn"
              onClick={() => {
                stay.current = true
                show([part.id], l(part.name), planned)
              }}
            >
              {l(M.mark)}
            </button>
          )}
        </div>
        <p>
          {ill && `${l(SM.made)} `}
          {(lost || line) && `${l(focus ? M.movedFocus : lost ? M.movedLost : M.movedWay)} ${l(M.moved)} `}
          {region && `${l(M[region.from])} `}
          {l(M.scan)}
        </p>
      </div>
    </>
  )
}

/** The chosen structure on a real scan, in the three planes a radiologist reads. */
export function MriViewer() {
  const t = useT()
  const l = useL()
  const { open, name: chosen, close } = useMri()
  const mode = useAtlas((s) => s.mode)
  const { artery, side } = useStroke()
  const { route, targetId } = useCorridor()
  const name =
    chosen ??
    (mode === 'stroke'
      ? `${l(ARTERIES[artery].name)}${artery === 'ba' ? '' : `, ${l(STROKE_TEXT[side]).toLowerCase()}`}`
      : route
        ? l(CORRIDOR_BY_ID.get(route)!.name)
        : `${t.tabCorridor}${targetId ? `: ${l(PART_BY_ID.get(targetId)?.name)}` : ''}`)
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [open, close])
  return (
    <MorphDialog open={open} from="mri" backdrop="section-viewer" plain onDismiss={close} className="sv-card mv-card" aria-label={`${name}, MRI`}>
      <header className="mv-head">
        <h2>{name}</h2>
        <span>MRI</span>
        <button className="icon-button" onClick={close} aria-label={t.close} title={t.close}>
          <X size={18} />
        </button>
      </header>
      <Viewer />
    </MorphDialog>
  )
}
