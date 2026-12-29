import { useEffect, useMemo, useRef, useState } from 'react'
import { Clock, LayoutGrid, LocateFixed, X, ZoomIn } from 'lucide-react'
import { code, UNIT } from '@/data/l10n'
import { PART_BY_ID } from '@/data'
import { CORRIDOR_BY_ID } from '@/data/corridors'
import { MRI_TEXT as M, MRI_VOLUME, labelName, partOfLabel } from '@/data/mriVolume'
import { ARTERIES, STROKE_TEXT, place, routeLength } from '@/data/stroke'
import { CORRIDOR_TINT } from '@/data/colours'
import { useL, useT } from '@/i18n'
import { PLANES, clampMni, drawPlane, fromPicture, labelAt, loadLabels, loadScan, regionOf, toPicture, type MriRegion, type MriVolumeKind, type PlaneId } from '@/scene/mriVolume'
import { alongScan, lineOnScan, loadFed, lostOnScan, type ScanLine } from '@/scene/mriPlan'
import { ballsOnScan } from '@/scene/mriBall'
import { drawStrokes, lesionOf, loadMask, type Aged } from '@/scene/mriStroke'
import { STROKE_KINDS, STROKE_MRI_TEXT as SM, lookAt, timeText, type StrokeKind } from '@/data/strokeMri'
import { StrokeAge } from './StrokeAge'
import { useAtlas } from '@/store/useAtlas'
import { useCorridor } from '@/store/useCorridor'
import { useMri } from '@/store/useMri'
import { useStroke } from '@/store/useStroke'
import { MorphDialog } from './MorphPanel'
import { useEscape } from '@/ui/useEscape'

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

/** The number of a lesion, beside its border. */
interface Pin {
  n: number
  on: boolean
  at: [number, number]
  /** Middle of the lesion: a number whose lesion is out of the picture is left out. */
  mid: [number, number]
  /** The side of the lesion it stands on, right and down positive. */
  to: [number, number]
}

/** Upper right, unless a lesion close by is there: then the corner furthest from it. */
function pinPlace(ring: [number, number][], others: [number, number][][]): Pick<Pin, 'at' | 'mid' | 'to'> {
  const middle = (r: [number, number][]): [number, number] => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]
  const mid = middle(ring)
  const near = others.map(middle).filter((o) => Math.hypot(o[0] - mid[0], o[1] - mid[1]) < 60)
  const corners: [number, number][] = [
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ]
  const towards = (c: [number, number]) => Math.max(-1e3, ...near.map((o) => c[0] * (o[0] - mid[0]) + c[1] * (o[1] - mid[1])))
  const to = near.length ? corners.reduce((a, b) => (towards(b) < towards(a) - 1 ? b : a)) : corners[0]!
  const at = ring.reduce((a, b) => (to[0] * b[0] + to[1] * b[1] > to[0] * a[0] + to[1] * a[1] ? b : a))
  return { at, mid, to }
}

type Paint = (cv: HTMLCanvasElement, id: PlaneId, p: V3) => void

/** One plane: the scan, the border of the marked area, the stroke or corridor, and the cross. */
function Plane({
  id,
  paint,
  title,
  outline,
  lost,
  way,
  pins,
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
  pins?: Pin[]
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
          {LETTER[axis]} = {at[axis].toFixed(1)} {l(UNIT.mm)}
        </span>
      </figcaption>
      <div
        className="mv-view"
        style={{ aspectRatio: `${w} / ${h}` }}
        tabIndex={0}
        role="slider"
        aria-label={title ? `${title}, ${l(M[id])}` : l(M[id])}
        aria-valuenow={Math.round(at[axis])}
        aria-valuetext={`${LETTER[axis]} ${at[axis].toFixed(1)} ${l(UNIT.mm)}`}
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
        {pins?.map((k) => {
          const left = (x: number) => (x / w + 0.5 / zoom - hold(cu / w)) * zoom * 100
          const top = (y: number) => (y / h + 0.5 / zoom - hold(cv0 / h)) * zoom * 100
          if (Math.min(left(k.mid[0]), top(k.mid[1])) < 0 || Math.max(left(k.mid[0]), top(k.mid[1])) > 100) return null
          return (
            <i
              key={k.n}
              className={`mv-pin ${k.on ? 'on' : ''}`}
              style={{ left: `${left(k.at[0])}%`, top: `${top(k.at[1])}%`, translate: `${k.to[0] > 0 ? '1px' : 'calc(-100% - 1px)'} ${k.to[1] > 0 ? '1px' : 'calc(-100% - 1px)'}` }}
            >
              {k.n}
            </i>
          )
        })}
        <i className="mv-end">{ends[0]}</i>
        <i className="mv-end right">{ends[1]}</i>
      </div>
    </figure>
  )
}

function Viewer() {
  const l = useL()
  const { parts, show, layers, plan: planned, foci, focus, setFocus } = useMri()
  // Whatever plan is open in 3D comes along.
  const mode = useAtlas((s) => s.mode)
  const st = useStroke()
  const co = useCorridor()
  const clot = planned && mode === 'stroke' ? place(st.artery, st.side, st.branch, st.mm) : null
  const path = planned && mode === 'corridor' ? co.path : null
  /** A dead area is on the scan: its age and the stroke sequences apply. */
  const ill = !!clot || !!foci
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
  const balls = useMemo(() => (foci && mask ? ballsOnScan(foci, mask) : null), [foci, mask])
  const many = !!foci && foci.length > 1
  const mine = balls?.groups.find((g) => g.members.includes(focus))
  const spot = useMemo((): MriRegion | null => {
    const r = balls?.regions[focus] ?? null
    return r && { ...r, outline: (id, p) => balls!.regions.flatMap((q) => q?.outline(id, p) ?? []) }
  }, [balls, focus])
  /** Hours of each infarct, by its first lesion; null: all of them follow the one slider. */
  const [ages, setAges] = useState<Record<number, number> | null>(null)
  const ageOf = (i: number) => (ages && ages[balls?.groups.find((g) => g.members.includes(i))?.members[0] ?? -1]) ?? st.hours
  const lost = useMemo(() => (fed && clot ? lostOnScan(fed, clot.first, clot.last) : spot), [fed, clot?.first, clot?.last, spot]) // eslint-disable-line react-hooks/exhaustive-deps
  const lesion = useMemo(() => (fed && clot ? lesionOf(fed, clot.first, clot.last) : null), [fed, clot?.first, clot?.last]) // eslint-disable-line react-hooks/exhaustive-deps
  const dying = useMemo(
    (): Aged[] => (balls ? balls.groups.map((g) => ({ lesion: g.lesion, look: lookAt(ages?.[g.members[0]] ?? st.hours) })) : lesion ? [{ lesion, look: lookAt(st.hours) }] : []),
    [balls, lesion, ages, st.hours],
  )
  const paints = useMemo(() => {
    const make = (k: StrokeKind): Paint | null => {
      if (!ill) return scan ? (cv, id, p) => drawPlane(cv, scan.d, id, p) : null
      const base = k === 't1' ? t1 : scan?.base === 't2' ? scan.d : null
      return base && mask ? (cv, id, p) => drawStrokes(cv, base, mask, k, dying, id, p) : null
    }
    return four && ill ? STROKE_KINDS.slice(0, 4).map(make) : [make(kind)]
  }, [ill, scan, t1, mask, dying, kind, four])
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
  const goTo = (i: number) => {
    const r = balls?.regions[i]
    if (!r) return
    setFocus(i)
    setAt(r.centre)
    setCentre(r.centre)
  }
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
  /** The numbers of the lesions this plane cuts. */
  const pinsOn = (id: PlaneId): Pin[] => {
    if (!many || !plan) return []
    const cut = foci.flatMap((f, i) => {
      const ring = balls?.regions[i]?.outline(id, at)[0] as [number, number][] | undefined
      return ring ? [{ n: f.n, on: i === focus, ring }] : []
    })
    return cut.map((c) => ({
      n: c.n,
      on: c.on,
      ...pinPlace(
        c.ring,
        cut.filter((o) => o !== c).map((o) => o.ring),
      ),
    }))
  }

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
            {l(foci ? (many ? M.lesions : M.lesion) : lost ? M.lost : M.way)}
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
      {many && (
        <div className="mv-foci" role="group" aria-label={l(M.lesions)}>
          {foci.map((f, i) => {
            const off = !!balls && !balls.regions[i]
            return (
              <button
                key={f.n}
                className={`sv-chip ${i === focus ? 'active' : ''}`}
                aria-pressed={i === focus}
                disabled={off}
                title={off ? l(M.offBrain) : undefined}
                onClick={() => goTo(i)}
              >
                <b>{f.n}</b> {f.name}
                {ages && !off && <small>{l(timeText(ageOf(i)))}</small>}
              </button>
            )
          })}
          {!!balls && balls.groups.length > 1 && (
            <button
              className={`sv-chip mv-ages ${ages ? 'active' : ''}`}
              aria-pressed={!!ages}
              onClick={() => setAges(ages ? null : Object.fromEntries(balls.groups.map((g) => [g.members[0], st.hours])))}
            >
              <Clock size={13} /> {l(M.ages)}
            </button>
          )}
        </div>
      )}
      {ages && <p className="sa-stage">{l(M.agesHint)}</p>}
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
              pins={pinsOn('axial')}
              at={at}
              zoom={zoom}
              centre={centre}
              go={setAt}
            />
          ))}
        {!sheet &&
          ORDER.map((id) => (
            <Plane key={id} id={id} paint={paints[0]!} outline={paths[id]} lost={lostPaths[id]} way={way} pins={pinsOn(id)} at={at} zoom={zoom} centre={centre} go={setAt} />
          ))}
      </div>
      {clot && (
        <label className="mv-slide">
          <span>
            {l(M.clot)}: <b>{l(code(clot.segment))}</b>, {l(clot.name)}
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
              aria-valuetext={`${l(code(clot.segment))}, ${Math.round(clot.mm)} ${l(UNIT.mm)}`}
              style={{ '--v': Math.min(1, st.mm / full) } as React.CSSProperties}
            />
          </div>
          <b>
            {Math.round(clot.mm)} {l(UNIT.mm)}
          </b>
        </label>
      )}
      {ill && (
        <StrokeAge
          small={foci ? !!mine && mine.ml <= LACUNE_ML : !!lost?.ml && lost.ml <= LACUNE_ML && PERFORATOR.test(`${st.artery}/${st.branch}`)}
          own={ages && mine ? { hours: ageOf(focus), setHours: (h) => setAges({ ...ages, [mine.members[0]]: h }) } : undefined}
        />
      )}
      {line && (
        <label className="mv-slide">
          <span>
            {l(M.depth)}:{' '}
            <b>
              {(co.at * line.length).toFixed(0)} {l(UNIT.mm)}
            </b>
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
              aria-valuetext={`${(co.at * line.length).toFixed(0)} ${l(UNIT.mm)}`}
              style={{ '--v': co.at } as React.CSSProperties}
            />
          </div>
          <b>
            {((1 - co.at) * line.length).toFixed(0)} {l(UNIT.mm)} {l(M.left)}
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
              {l(M.volume)}:{' '}
              <b>
                {region.ml < 10 ? region.ml.toFixed(1) : Math.round(region.ml)} {l(UNIT.ml)}
              </b>
            </span>
          )}
          {lost?.ml != null && (
            <span>
              {l(foci ? M.lesionMl : M.lostMl)}:{' '}
              <b>
                {lost.ml < 10 ? lost.ml.toFixed(foci ? 2 : 1) : Math.round(lost.ml)} {l(UNIT.ml)}
              </b>
            </span>
          )}
          {many && balls && (
            <span>
              {l(M.allMl)}:{' '}
              <b>
                {balls.groups.reduce((s, g) => s + g.ml, 0).toFixed(2)} {l(UNIT.ml)}
              </b>
            </span>
          )}
          {part && !many && !parts.includes(part.id) && (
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
          {(lost || line) &&
            `${foci?.some((f) => f.ms) ? `${l(M.notMs)} ` : ''}${balls?.groups.some((g) => g.members.length > 1) ? `${l(M.touching)} ` : ''}${l(foci ? M.movedFocus : lost ? M.movedLost : M.movedWay)} ${l(M.moved)} `}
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
  useEscape(open, close)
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
