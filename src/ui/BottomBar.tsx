import { useEffect, useMemo, useRef, useState } from 'react'
import { Blocks, Check, ChevronDown, ChevronLeft, ChevronRight, Layers2, ListTree, RotateCcw, ScanLine, SquareDashed, X } from 'lucide-react'
import { LessonProgress } from './LessonPanel'
import { DEPTH_LEVELS, shownShells, type ShownShell } from '@/data'
import { useL, useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'
import { SECTION_BY_ID } from '@/data/sections'
import { useLens } from './useLens'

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
}) {
  const at = value * (stops - 1)
  return (
    <div className="rail">
      <div className="rail-read">
        {title}
        <span className="rail-detail">{detail}</span>
      </div>
      <div className="rail-track">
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
          style={{ '--v': value } as React.CSSProperties}
        />
        {Array.from({ length: stops }, (_, i) => (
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

/**
 * Depth: one stop per shell that has something on screen. Dragging fades the
 * shells continuously and settles on the nearest whole one; the arrows and
 * the list go straight to a shell.
 */
function DepthControl({ onList, listOpen, shells }: { onList: () => void; listOpen: boolean; shells: ShownShell[] }) {
  const t = useT()
  const l = useL()
  const { peel, setPeel, outline, setOutline } = useAtlas()
  const go = useShellTravel(shells)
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
          <button className="rail-name" onClick={onList} aria-haspopup="menu" aria-expanded={listOpen} title={t.peelShowing}>
            <i className="swatch" style={{ background: here.color }} />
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

/** Every shell on screen, outside in: its colour and how much it holds. Pick one to go there. */
function ShellMenu({ shells }: { shells: ShownShell[] }) {
  const t = useT()
  const l = useL()
  const peel = useAtlas((s) => s.peel)
  const go = useShellTravel(shells)
  const here = Math.round(shellPosition(shells, peel))
  return (
    <div className="menu glass shell-menu" role="menu" aria-label={t.peelShowing}>
      <div className="shell-head">{t.peelShowing}</div>
      {shells.map((s, i) => (
        <button key={s.index} role="menuitemradio" aria-checked={i === here} className={`menu-item ${i < here ? 'gone' : ''}`} onClick={() => go(i)}>
          <span className="menu-check">{i === here && <Check size={15} />}</span>
          <i className="swatch" style={{ background: s.color }} />
          <span className="shell-name">
            {l(s.name)}
            <small>{t.structures(s.count)}</small>
          </span>
        </button>
      ))}
    </div>
  )
}

/** Atlas tab: pick the tool (explode / peel by depth), drag its slider, reset the view. */
function AtlasStrip() {
  const t = useT()
  const { mode, setMode, visible, layers, reset } = useAtlas()
  const [list, setList] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const segRef = useRef<HTMLDivElement>(null)
  const blobRef = useRef<HTMLSpanElement>(null)
  useLens(segRef, blobRef, '.seg-item')
  const shells = useMemo(() => shownShells(visible, layers), [visible, layers])
  const peeling = mode === 'peel'
  const open = list && peeling

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setList(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setList(false)
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', key)
    }
  }, [open])

  return (
    <div className="strip-wrap" ref={wrap}>
      <div className={`tool-strip glass lens ${peeling ? 'peeling' : ''}`}>
        <div className="seg" role="tablist" aria-label={t.modeTabs} ref={segRef}>
          <span className="lens-blob" ref={blobRef} aria-hidden />
          <button role="tab" className={`seg-item ${peeling ? '' : 'active'}`} aria-selected={!peeling} onClick={() => setMode('explode')} title={t.explode}>
            <Blocks size={16} /> <span>{t.tabExplode}</span>
          </button>
          <button role="tab" className={`seg-item ${peeling ? 'active' : ''}`} aria-selected={peeling} onClick={() => setMode('peel')} title={t.peel}>
            <Layers2 size={16} /> <span>{t.tabPeel}</span>
          </button>
        </div>
        {peeling ? <DepthControl shells={shells} listOpen={open} onList={() => setList(!list)} /> : <ExplodeRail />}
        <button className="bar-icon" onClick={reset} aria-label={t.reset} title={t.reset}>
          <RotateCcw size={18} />
        </button>
      </div>
      {open && <ShellMenu shells={shells} />}
    </div>
  )
}

/**
 * Study tab: the strip only carries what is in progress — a running lesson's
 * step dots, or the plate the model is cut along. Choosing a topic happens
 * in the sidebar; with it closed, the strip offers the way back to it.
 */
function LearnStrip() {
  const t = useT()
  const l = useL()
  const { sectionCut, lesson, sidebar, setSidebar, openSection, cutSection } = useAtlas()
  const cut = sectionCut ? SECTION_BY_ID.get(sectionCut) : undefined
  if (lesson && !cut) return <LessonProgress />
  if (cut)
    return (
      <div className="tool-strip glass lens">
        <span className="sv-code">{cut.code}</span>
        <strong className="tool-title">{l(cut.title)}</strong>
        <button className="strip-btn accent" onClick={() => openSection(cut.id)}>
          <ScanLine size={15} /> {t.svFace}
        </button>
        <button className="strip-btn" onClick={() => cutSection(null)}>
          <X size={15} /> {t.svUncut}
        </button>
      </div>
    )
  if (sidebar) return null
  return (
    <button className="tool-strip glass lens as-button" onClick={() => setSidebar(true)}>
      <ListTree size={17} /> {t.lnTopics}
    </button>
  )
}

/** The one strip under the model; its contents follow the current tab. */
export function BottomBar() {
  const mode = useAtlas((s) => s.mode)
  return <div className="bottom-dock">{mode === 'learn' ? <LearnStrip /> : <AtlasStrip />}</div>
}
