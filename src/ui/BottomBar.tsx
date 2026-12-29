import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  Blocks,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  GraduationCap,
  Layers2,
  ListTree,
  RotateCcw,
  Route,
  Activity,
  ScanLine,
  SquareDashed,
  X,
} from 'lucide-react'
import { code, UNIT } from '@/data/l10n'
import { DEPTH_LEVELS, shownShells, type ShownShell } from '@/data'
import { systemColors } from '@/data/colours'
import { useColorLook } from './ColourKey'
import { useL, useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'
import { SECTION_BY_ID } from '@/data/sections'
import { LESSON_BY_ID } from '@/data/lessons'
import { useLens } from './useLens'
import { useCorridor } from '@/store/useCorridor'
import { mainRuns, runAt } from '@/scene/corridor'
import { useTissueName } from './CorridorPanel'
import { useStroke } from '@/store/useStroke'
import { ARTERIES, STROKE_TEXT, bandsOf, place, routeLength } from '@/data/stroke'
import { MorphPanel } from './MorphPanel'
import { morphs } from './morph'
import { foldedByTouch, usePhone, useSheet } from './phone'
import { useEscape } from '@/ui/useEscape'

/** Half the knob's width — the travel of a range input is inset by this much at both ends. */
const KNOB = 19

/**
 * One line that says where you are, and under it a rail with its stops drawn
 * on the track. A native range input carries the interaction, so keyboard,
 * touch and pointer all behave the way the platform expects.
 */
function Rail({
  value,
  stops,
  onInput,
  onRelease,
  onStep,
  label,
  valueText,
  title,
  detail,
  bands,
}: {
  /** 0…1 */
  value: number
  stops: number
  onInput: (v: number) => void
  onRelease?: () => void
  onStep?: (by: number) => void
  label: string
  valueText: string
  title: React.ReactNode
  detail: string
  /** Coloured stretches of the track (0…1), instead of a filled part. */
  bands?: { from: number; to: number; color: string }[]
}) {
  const at = value * (stops - 1)
  const x = (v: number) => `calc(${KNOB}px + (100% - ${KNOB * 2}px) * ${v.toFixed(4)})`
  return (
    <div className="rail">
      <div className="rail-read">
        {title}
        <span className="rail-detail">{detail}</span>
      </div>
      <div className={`rail-track ${bands ? 'banded' : ''}`}>
        <input
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(value * 1000)}
          onChange={(e) => onInput(Number(e.target.value) / 1000)}
          onPointerUp={onRelease}
          onPointerCancel={onRelease}
          onKeyDown={(e) => {
            const by = { ArrowRight: 1, ArrowUp: 1, PageUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -1, Home: -stops, End: stops }[e.key]
            if (!by || !onStep) return
            e.preventDefault()
            onStep(by)
          }}
          aria-label={label}
          aria-valuetext={valueText}
          style={
            {
              '--v': value,
              ...(bands?.length && {
                '--bands': `linear-gradient(to right, ${bands.map((b, i) => `${b.color} ${i ? x(b.from) : '0'} ${i === bands.length - 1 ? '100%' : x(b.to)}`).join(', ')})`,
              }),
            } as React.CSSProperties
          }
        />
        {Array.from({ length: bands ? 0 : stops }, (_, i) => (
          <i
            key={i}
            className={`rail-stop ${i < at ? 'passed' : ''}`}
            style={{ left: `calc(${KNOB}px + (100% - ${KNOB * 2}px) * ${i / (stops - 1)})`, opacity: Math.min(1, Math.abs(i - at) * 2) }}
          />
        ))}
      </div>
    </div>
  )
}

/** The explode slider: how far the parts are spread. */
function ExplodeRail() {
  const t = useT()
  const { explode, setExplode } = useAtlas()
  const pct = `${Math.round(explode * 100)}%`
  return <Rail value={explode} stops={5} onInput={setExplode} label={t.explode} valueText={pct} title={<span className="rail-name">{t.explode}</span>} detail={pct} />
}

/** The corridor: how deep the tube has gone, on a track coloured by the tissue it meets. */
function CorridorRail() {
  const l = useL()
  const t = useT()
  const { path, at, setAt, status } = useCorridor()
  const { name, color } = useTissueName()
  const bands = useMemo(
    () => path?.runs.map((r, i) => ({ from: r.from / path.length, to: (path.runs[i + 1]?.from ?? path.length) / path.length, color: color(r.id) })),
    [path, color],
  )
  const runs = useMemo(() => (path ? mainRuns(path) : []), [path])
  if (!path) return <span className="rail-name rail-empty">{status === 'failed' || status === 'miss' ? '—' : t.coLoading}</span>
  const depth = at * path.length
  const here = name(runAt(runs, depth).id)
  return (
    <Rail
      value={at}
      stops={Math.round(path.length) + 1}
      bands={bands}
      onInput={setAt}
      // One millimetre per key.
      onStep={(by) => setAt((Math.round(depth) + by) / path.length)}
      label={t.corridor}
      valueText={`${Math.round(depth)} ${l(UNIT.mm)}, ${here}`}
      title={
        <span className="rail-name">
          <span>{here}</span>
        </span>
      }
      detail={`${Math.round(depth)} / ${Math.round(path.length)} ${l(UNIT.mm)}`}
    />
  )
}

/** The stroke: where along the artery the clot sits, on a track coloured by the artery's segments. */
function StrokeRail() {
  const l = useL()
  const { artery, side, branch, mm, status, setMm } = useStroke()
  const full = routeLength(artery, side, branch)
  const here = place(artery, side, branch, mm)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the status tells when the arteries are there
  const bands = useMemo(() => bandsOf(artery, side, branch), [artery, side, branch, status])
  if (!here || !full) return <span className="rail-name rail-empty">{l(status === 'failed' ? STROKE_TEXT.failed : STROKE_TEXT.loading)}</span>
  return (
    <Rail
      value={Math.min(1, mm / full)}
      stops={Math.round(full) + 1}
      bands={bands}
      onInput={(v) => setMm(v * full)}
      onStep={(by) => setMm(Math.round(mm) + by)}
      label={l(STROKE_TEXT.slider)}
      valueText={`${l(code(here.segment))}, ${Math.round(here.mm)} ${l(UNIT.mm)}`}
      title={
        <span className="rail-name">
          <span>
            {l(code(here.segment))} · {l(here.name)}
          </span>
        </span>
      }
      detail={`${Math.round(here.mm)} ${l(UNIT.mm)}`}
    />
  )
}

/**
 * Depth: one stop per shell that has something on screen. Dragging fades the
 * shells continuously and settles on the nearest whole one; the arrows and
 * the list go straight to a shell.
 */
function DepthControl({ onList, listOpen, shells, listBtn }: { onList: () => void; listOpen: boolean; shells: ShownShell[]; listBtn: RefObject<HTMLButtonElement | null> }) {
  const t = useT()
  const l = useL()
  const { peel, setPeel, outline, setOutline } = useAtlas()
  const go = useShellTravel(shells)
  const look = useColorLook()
  const last = shells.length - 1
  const at = shellPosition(shells, peel)
  const here = shells[Math.round(at)]
  if (last < 1) return <span className="rail-name rail-empty">{here ? l(here.name) : '—'}</span>
  return (
    <>
      <button className="bar-icon step" onClick={() => go(Math.ceil(at - 0.01) - 1)} disabled={at <= 0} aria-label={t.peelPrev} title={t.peelPrev}>
        <ChevronLeft size={19} />
      </button>
      <Rail
        value={at / last}
        stops={shells.length}
        onInput={(v) => {
          go.stop()
          setPeel(shellPeel(shells, v * last))
        }}
        onRelease={() => go(Math.round(shellPosition(shells, useAtlas.getState().peel)))}
        onStep={(by) => go(Math.round(at) + by)}
        label={t.peel}
        valueText={l(here.name)}
        title={
          <button ref={listBtn} className="rail-name" onClick={onList} aria-haspopup="menu" aria-expanded={listOpen} title={t.peelShowing}>
            <i className="swatch" style={{ background: systemColors(here.system, look)[0] }} />
            <span>{l(here.name)}</span>
            <ChevronDown size={13} />
          </button>
        }
        detail={`${Math.round(at) + 1} / ${shells.length}`}
      />
      <button className="bar-icon step" onClick={() => go(Math.floor(at + 0.01) + 1)} disabled={at >= last} aria-label={t.peelNext} title={t.peelNext}>
        <ChevronRight size={19} />
      </button>
      <button className={`bar-icon ${outline ? 'active' : ''}`} onClick={() => setOutline(!outline)} aria-pressed={outline} aria-label={t.outline} title={t.outline}>
        <SquareDashed size={18} />
      </button>
    </>
  )
}

const STEPS = Math.max(1, DEPTH_LEVELS.length - 1)

/** Where the store's peel stands among the shells on screen (0 = nothing removed). */
function shellPosition(shells: ShownShell[], peel: number) {
  const k = peel * STEPS
  for (let i = shells.length - 1; i >= 0; i--) {
    if (k < shells[i].index) continue
    const next = shells[i + 1]
    return next ? i + (k - shells[i].index) / (next.index - shells[i].index) : i
  }
  return 0
}

/** The inverse. The outermost shell is peel 0 whatever lies hidden outside it, so the model counts as whole there. */
function shellPeel(shells: ShownShell[], at: number) {
  if (at < 0.002 || shells.length < 2) return 0
  const i = Math.min(shells.length - 2, Math.floor(at))
  return (shells[i].index + (at - i) * (shells[i + 1].index - shells[i].index)) / STEPS
}

/** Glides the slider to a shell instead of jumping there. */
function useShellTravel(shells: ShownShell[]) {
  const raf = useRef(0)
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  return useMemo(() => {
    const stop = () => cancelAnimationFrame(raf.current)
    const go = (to: number) => {
      stop()
      const goal = Math.max(0, Math.min(shells.length - 1, to))
      const from = shellPosition(shells, useAtlas.getState().peel)
      const { setPeel } = useAtlas.getState()
      if (Math.abs(goal - from) < 0.002) return setPeel(shellPeel(shells, goal))
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setPeel(shellPeel(shells, goal))
      const start = performance.now(),
        ms = 180 + 90 * Math.min(4, Math.abs(goal - from))
      const tick = (now: number) => {
        const k = Math.min(1, Math.max(0, (now - start) / ms))
        const at = k === 1 ? goal : from + (goal - from) * (1 - (1 - k) ** 3)
        setPeel(shellPeel(shells, at))
        if (k < 1) raf.current = requestAnimationFrame(tick)
      }
      raf.current = requestAnimationFrame(tick)
    }
    return Object.assign(go, { stop })
  }, [shells])
}

/** Every shell on screen, outside in: its colour and how much it holds. Pick one to go there; the eye keeps or drops its hologram. */
function ShellList({ shells }: { shells: ShownShell[] }) {
  const t = useT()
  const l = useL()
  const { peel, outline, ghostsOff, toggleGhost } = useAtlas()
  const go = useShellTravel(shells)
  const look = useColorLook()
  const here = Math.round(shellPosition(shells, peel))
  return (
    <>
      <div className="shell-head">{t.peelShowing}</div>
      {shells.map((s, i) => {
        const on = !ghostsOff.includes(s.index)
        return (
          <div key={s.index} className="shell-row">
            <button role="menuitemradio" aria-checked={i === here} className={`menu-item ${i < here ? 'gone' : ''}`} onClick={() => go(i)}>
              <span className="menu-check">{i === here && <Check size={15} />}</span>
              <i className="swatch" style={{ background: systemColors(s.system, look)[0] }} />
              <span className="shell-name">
                {l(s.name)}
                <small>{t.structures(s.count)}</small>
              </span>
            </button>
            {outline && i < here && (
              <button
                className={`shell-ghost ${on ? 'on' : ''}`}
                role="menuitemcheckbox"
                aria-checked={on}
                aria-label={`${t.ghostOf}: ${l(s.name)}`}
                title={t.ghostOf}
                onClick={() => toggleGhost(s.index)}
              >
                {on ? <Eye size={16} /> : <EyeOff size={16} />}
              </button>
            )}
          </div>
        )
      })}
    </>
  )
}

/**
 * A tool of the dock: at rest a small pill that says what it is and where it
 * stands; pressed, the pill itself swells into the full strip. The strip stays
 * while the model is turned or tapped, and folds back with its arrow or Escape.
 *
 * On a phone the pill is a small bump on the bar of sections. The strip takes the bar's place, the bar slides out of
 * sight, and the next touch on the model brings it back.
 */
function DockTool({ open, setOpen, name, pill, strip, shape }: { open: boolean; setOpen: (v: boolean) => void; name: string; pill: ReactNode; strip: ReactNode; shape: string }) {
  const t = useT()
  const btn = useRef<HTMLButtonElement>(null)
  const phone = usePhone()
  useEscape(open, () => setOpen(false))

  useEffect(() => {
    if (!phone || !open) return
    useSheet.setState({ tool: true })
    const touch = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.scene')) return
      setOpen(false)
      // Where a tap on the model means something to the tool itself, it still counts.
      const { mode } = useAtlas.getState()
      foldedByTouch(mode === 'explode' || mode === 'peel')
    }
    window.addEventListener('pointerdown', touch, true)
    return () => {
      window.removeEventListener('pointerdown', touch, true)
      useSheet.setState({ tool: false })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setOpen is a state setter
  }, [phone, open])

  // The bump and the bar are drawn as one body of glass.
  useEffect(() => {
    const el = btn.current
    const bar = document.querySelector<HTMLElement>('.phone-tabs')
    if (!phone || open || !el || !bar) return
    morphs.set(el, { source: bar, neck: 14, sink: 20 })
    return () => void morphs.delete(el)
  }, [phone, open])

  return (
    <>
      <button ref={btn} className="dock-pill glass lens" onClick={() => setOpen(true)} aria-expanded={open} aria-label={name} title={name}>
        <span className="dock-label">{pill}</span>
        <ChevronUp size={15} className="dock-caret" />
      </button>
      <MorphPanel open={open} from={btn} whole shape={shape} className="tool-strip lens" role="toolbar" aria-label={name}>
        {strip}
        <button className="bar-icon dock-fold" onClick={() => setOpen(false)} aria-label={t.dockFold} title={t.dockFold}>
          <ChevronDown size={18} />
        </button>
      </MorphPanel>
    </>
  )
}

/** Atlas tab: pick the tool (explode / peel by depth), drag its slider, reset the view. */
function AtlasDock() {
  const t = useT()
  const l = useL()
  const { mode, setMode, visible, layers, reset, explode, peel } = useAtlas()
  const [open, setOpen] = useState(false)
  const [list, setList] = useState(false)
  const listBtn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLElement>(null)
  const segRef = useRef<HTMLDivElement>(null)
  const blobRef = useRef<HTMLSpanElement>(null)
  useLens(segRef, blobRef, '.seg-item')
  const shells = useMemo(() => shownShells(visible, layers), [visible, layers])
  const peeling = mode === 'peel'
  const boring = mode === 'corridor'
  const stroke = mode === 'stroke'
  const clot = useStroke((s) => place(s.artery, s.side, s.branch, s.mm)?.segment ?? ARTERIES[s.artery].abbr)
  const depth = useCorridor((s) => (s.path ? Math.round(s.at * s.path.length) : null))
  const listOpen = open && list && peeling
  const at = Math.round(shellPosition(shells, peel))
  const here = shells[at]

  useEffect(() => {
    if (!listOpen) return
    const away = (e: PointerEvent) => !menu.current?.contains(e.target as Node) && !listBtn.current?.contains(e.target as Node) && setList(false)
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [listOpen])
  useEscape(listOpen, () => setList(false))

  return (
    <>
      <DockTool
        open={open}
        setOpen={setOpen}
        name={stroke ? l(STROKE_TEXT.tab) : boring ? t.tabCorridor : peeling ? t.tabPeel : t.tabExplode}
        shape={mode}
        pill={
          stroke ? (
            <>
              <Activity size={17} />
              <span className="dock-name">{l(STROKE_TEXT.tab)}</span>
              <small>{l(code(clot))}</small>
            </>
          ) : boring ? (
            <>
              <Route size={17} />
              <span className="dock-name">{t.tabCorridor}</span>
              {depth !== null && (
                <small>
                  {depth} {l(UNIT.mm)}
                </small>
              )}
            </>
          ) : peeling ? (
            <>
              <Layers2 size={17} />
              <span className="dock-name">{peel > 0.01 && here ? l(here.name) : t.tabPeel}</span>
              {peel > 0.01 && here && (
                <small>
                  {at + 1} / {shells.length}
                </small>
              )}
            </>
          ) : (
            <>
              <Blocks size={17} />
              <span className="dock-name">{t.tabExplode}</span>
              {explode > 0.005 && <small>{Math.round(explode * 100)}%</small>}
            </>
          )
        }
        strip={
          <>
            <div className="seg" role="tablist" aria-label={t.modeTabs} ref={segRef}>
              <span className="lens-blob" ref={blobRef} aria-hidden />
              <button
                role="tab"
                className={`seg-item ${peeling || boring || stroke ? '' : 'active'}`}
                aria-selected={!peeling && !boring && !stroke}
                onClick={() => setMode('explode')}
                title={t.explode}
              >
                <Blocks size={16} /> <span>{t.tabExplode}</span>
              </button>
              <button role="tab" className={`seg-item ${peeling ? 'active' : ''}`} aria-selected={peeling} onClick={() => setMode('peel')} title={t.peel}>
                <Layers2 size={16} /> <span>{t.tabPeel}</span>
              </button>
              <button
                role="tab"
                data-opens="corridor"
                className={`seg-item ${boring ? 'active' : ''}`}
                aria-selected={boring}
                onClick={() => setMode('corridor')}
                title={t.corridor}
              >
                <Route size={16} /> <span>{t.tabCorridor}</span>
              </button>
              <button
                role="tab"
                data-opens="stroke"
                className={`seg-item ${stroke ? 'active' : ''}`}
                aria-selected={stroke}
                onClick={() => setMode('stroke')}
                title={l(STROKE_TEXT.title)}
              >
                <Activity size={16} /> <span>{l(STROKE_TEXT.tab)}</span>
              </button>
            </div>
            {stroke ? (
              <StrokeRail />
            ) : boring ? (
              <CorridorRail />
            ) : peeling ? (
              <DepthControl shells={shells} listOpen={listOpen} onList={() => setList(!list)} listBtn={listBtn} />
            ) : (
              <ExplodeRail />
            )}
            <button className="bar-icon" onClick={reset} aria-label={t.reset} title={t.reset}>
              <RotateCcw size={18} />
            </button>
          </>
        }
      />
      <MorphPanel open={listOpen} from={listBtn} panelRef={menu} className="menu shell-menu" role="menu" aria-label={t.peelShowing}>
        <ShellList shells={shells} />
      </MorphPanel>
    </>
  )
}

/** A running lesson: which step this is; unfolded, every step as a dot to jump to. */
function LessonDock() {
  const t = useT()
  const l = useL()
  const [open, setOpen] = useState(false)
  const { lesson, setLessonStep, setLesson } = useAtlas()
  const ls = lesson ? LESSON_BY_ID.get(lesson.id) : undefined
  if (!lesson || !ls) return null
  return (
    <DockTool
      open={open}
      setOpen={setOpen}
      name={l(ls.title)}
      shape={ls.id}
      pill={
        <>
          <BookOpen size={16} />
          <span className="dock-name">{t.lsStep}</span>
          <small>
            {lesson.step + 1} / {ls.steps.length}
          </small>
        </>
      }
      strip={
        <>
          <button className="strip-btn" onClick={() => setLesson(null)} title={t.lsAll}>
            <BookOpen size={14} /> <span>{t.lsAll}</span>
          </button>
          <div className="lesson-dots" role="tablist" aria-label={l(ls.title)}>
            {ls.steps.map((st, i) => (
              <button
                key={i}
                role="tab"
                aria-selected={i === lesson.step}
                className={`lesson-dot ${i === lesson.step ? 'on' : i < lesson.step ? 'done' : ''} ${st.quiz ? 'quiz' : ''}`}
                onClick={() => setLessonStep(i)}
                title={l(st.title)}
              >
                {st.quiz ? <GraduationCap size={12} /> : i + 1}
              </button>
            ))}
          </div>
        </>
      }
    />
  )
}

/** The plate the model is cut along. It opens by itself: the way out of the cut must be in sight. */
function CutDock({ id }: { id: string }) {
  const t = useT()
  const l = useL()
  const [open, setOpen] = useState(true)
  const { openSection, cutSection } = useAtlas()
  const cut = SECTION_BY_ID.get(id)
  if (!cut) return null
  return (
    <DockTool
      open={open}
      setOpen={setOpen}
      name={l(cut.title)}
      shape={cut.id}
      pill={
        <>
          <span className="sv-code">{cut.code}</span>
          <span className="dock-name">{l(cut.title)}</span>
        </>
      }
      strip={
        <>
          <span className="sv-code">{cut.code}</span>
          <strong className="tool-title">{l(cut.title)}</strong>
          <button className="strip-btn accent" onClick={() => openSection(cut.id)}>
            <ScanLine size={15} /> {t.svFace}
          </button>
          <button className="strip-btn" onClick={() => cutSection(null)}>
            <X size={15} /> {t.svUncut}
          </button>
        </>
      }
    />
  )
}

/**
 * Study tab: the dock only carries what is in progress — a running lesson, or
 * the plate the model is cut along. Choosing a topic happens in the sidebar;
 * with it closed, the pill offers the way back to it.
 */
function LearnDock() {
  const t = useT()
  const { sectionCut, lesson, sidebar, setSidebar } = useAtlas()
  const phone = usePhone()
  if (sectionCut) return <CutDock id={sectionCut} />
  // On a phone the lesson's sheet has its own way through the steps, and the section itself opens the topics.
  if (phone) return null
  if (lesson) return <LessonDock />
  if (sidebar) return null
  return (
    <button className="dock-pill glass lens" data-opens="topics sidebar" onClick={() => setSidebar(true)}>
      <span className="dock-label">
        <ListTree size={17} /> {t.lnTopics}
      </span>
    </button>
  )
}

/** The one control under the model; what it holds follows the current tab. */
export function BottomBar() {
  const mode = useAtlas((s) => s.mode)
  // These tools are used together with their card: the bump stays in reach under the phone's sheet.
  const keep = useAtlas((s) => s.mode === 'corridor' || s.mode === 'stroke' || !!s.sectionCut)
  return <div className={`bottom-dock ${keep ? 'keep' : ''}`}>{mode === 'learn' ? <LearnDock /> : <AtlasDock />}</div>
}
