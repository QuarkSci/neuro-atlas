import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Check, Languages, Search } from 'lucide-react'
import { contentEntry } from '@/data/content'
import { LESSON_BY_ID } from '@/data/lessons'
import { MRI_TEXT } from '@/data/mriVolume'
import { effect, place as clot, STROKE_TEXT } from '@/data/stroke'
import { code } from '@/data/l10n'
import { CONCEPT_BY_ID, DEPTH_LEVELS, LAYER_BY_ID, LAYERS, LEAF_PARTS, PART_BY_ID } from '@/data'
import { UNIT } from '@/data/l10n'
import { resultLeaves, searchAtlas } from '@/data/search'
import { SECTION_BY_ID, SECTIONS } from '@/data/sections'
import { REAL_SLICES, realSliceUrl } from '@/data/sections/real'
import { useCorridor } from '@/store/useCorridor'
import { QuarkMark, QuarkWordmark } from '../Brand'
import { useTissueName } from '../CorridorPanel'
import { mainRuns, runAt } from '@/scene/corridor'
import type { L10n } from '@/data/types'
import { useL, useT } from '@/i18n'
import { isOpen } from '@/i18n/invite'
import { translateQuiz } from '@/i18n/locale'
import { activeScene } from '@/scene/sceneRef'
import { useAtlas, type UiLang } from '@/store/useAtlas'
import { useStroke } from '@/store/useStroke'
import { answer, ASK, clotAt, cutAt, find, MAPS, nextStep, ORDER, pick, PLATES, setClot, setCut, setMap, setPlate, stepCount, TOUR, TOUR_ASKED, useDesk, type Hand } from './scenes'
import { inside, mixWin, outline, points, screen, type Win } from './shapes'
import { useTour } from './useTour'
import './tour.css'

/**
 * The introduction. There is one atlas and it runs behind everything: the canvas is cut to a window (clip-path) that
 * moves and changes shape with the scroll, so what the visitor sees is the atlas itself, and "opening" it is the window
 * growing to the whole screen with the model as it stands.
 */
const TX = {
  skip: { en: 'Skip', uz: 'O‘tkazib yuborish' },
  open: { en: 'Open in the atlas', uz: 'Atlasda ochish' },
  scroll: { en: 'Scroll', uz: 'Pastga' },
  tap: { en: 'click to open', uz: 'bosing, ochiladi' },
  whole: { en: 'Whole', uz: 'Butun' },
  apart: { en: 'Apart', uz: 'Tarqoq' },
  next: { en: 'Next step', uz: 'Keyingi qadam' },
  loading: { en: 'Preparing the brain', uz: 'Miya tayyorlanmoqda' },
  mri: { en: 'MRI', uz: 'MRI' },
  send: { en: 'Send', uz: 'Yuborish' },
  found: { en: 'Selected', uz: 'Tanlandi' },
} satisfies Record<string, L10n>

const mix = (a: number, b: number, k: number) => a + (b - a) * k
const smooth = (k: number) => k * k * k * (k * (k * 6 - 15) + 10)
const unit = (k: number) => Math.min(1, Math.max(0, k))
/** Screens of scrolling between two windows. */
const STEP = 1.15
const END = TOUR.length - 1
/** How far past the last window the page has to be pulled for the atlas to open, in the same measure. */
const PULL = 0.2
const STOP = Symbol('stop')
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** What the atlas holds, counted from its own data. */
const COUNTS: [number, L10n][] = [
  [LEAF_PARTS.length, { en: 'structures', uz: 'tuzilma' }],
  [LAYERS.length, { en: 'atlas layers', uz: 'atlas qatlami' }],
  [SECTIONS.length, { en: 'section plates', uz: 'kesim plastinkasi' }],
]
/** The outlines that keep equal sides however much room the page has. */
const EVEN = new Set(['circle', 'drop', 'cookie', 'hexagon', 'clover', 'flower', 'leaf', 'octagon', 'arch', 'shield', 'squircle'])

const LANGS: [UiLang, string][] = [
  ['uz', 'O‘zbekcha'],
  ['en', 'English'],
  ['ru', 'Русский'],
  ['kaa', 'Qaraqalpaqsha'],
]

export function Tour() {
  return useTour((s) => s.on) ? <TourStage /> : null
}

/** The serif has no letter ǵ (Karakalpak) of its own: it is put together from g and the accent. */
const composed = (s: string) => s.replace(/[ǵǴ]/g, (c) => c.normalize('NFD'))

function Words({ text }: { text: string }) {
  return (
    <>
      {composed(text)
        .split(' ')
        .map((w, i) => (
          <span key={i} style={{ '--i': i } as CSSProperties}>
            {w}{' '}
          </span>
        ))}
    </>
  )
}

function Pointer({ name, className, children }: { name: string; className: string; children?: React.ReactNode }) {
  return (
    <div className={`tour-pointer ${className}`} aria-hidden="true">
      <i />
      <svg width="22" height="24" viewBox="0 0 22 24">
        <path d="M2.2 1.8 19.4 11c.9.5.8 1.8-.2 2.1l-6.8 2-3.5 6.2c-.5.9-1.9.8-2.2-.2L.9 3C.6 2 1.4 1.3 2.2 1.8Z" />
      </svg>
      <span>
        <b>{name}</b>
        {children}
      </span>
    </div>
  )
}

function Range({ name, label, value, set }: { name: string; label: string; value: number; set: (v: number) => void }) {
  return (
    <input
      type="range"
      min={0}
      max={1}
      step={0.005}
      value={value}
      data-tour={name}
      aria-label={label}
      style={{ '--v': unit(value) } as CSSProperties}
      onChange={(e) => set(+e.target.value)}
    />
  )
}

function FindControl() {
  const L = useL()
  const t = useT()
  const { query, found } = useDesk()
  const lang = useAtlas((s) => s.lang)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- L changes with every render, the names with the language
  const hits = useMemo(() => (query.length > 1 ? searchAtlas(query, L, 3) : []), [query, lang])
  const picked = found ? CONCEPT_BY_ID.get(found) : undefined
  return (
    <div className="tour-control card">
      <label className="tour-row tour-find" data-tour="find">
        <Search size={16} />
        {/* On a touch screen the keyboard would cover the window. */}
        <input
          type="text"
          value={query}
          readOnly={matchMedia('(pointer: coarse)').matches}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => useDesk.setState({ query: e.target.value, found: null })}
        />
      </label>
      {picked ? (
        <div className="tour-answer last">
          <span>
            <Check size={13} /> {L(picked.name)}
          </span>
          <p>{L(contentEntry(picked.id)?.role)}</p>
        </div>
      ) : (
        hits.length > 0 && (
          <div className="tour-hits">
            {hits.map((h, i) => (
              <button
                key={h.id}
                data-tour={i ? undefined : 'hit'}
                onClick={() => (h.kind === 'concept' ? find(h.id) : useAtlas.getState().selectParts(resultLeaves(h), { kind: 'part', id: h.id }))}
              >
                {L(h.name)}
              </button>
            ))}
          </div>
        )
      )}
    </div>
  )
}

function DepthControl() {
  const L = useL()
  const t = useT()
  const peel = useAtlas((s) => s.peel)
  const last = DEPTH_LEVELS.length - 1
  return (
    <div className="tour-control">
      <Range name="depth" label={t.peel} value={peel} set={useAtlas.getState().setPeel} />
      <span className="tour-name">{L(DEPTH_LEVELS[Math.round(peel * last)].name)}</span>
    </div>
  )
}

function MapsControl() {
  const L = useL()
  const layers = useAtlas((s) => s.layers)
  return (
    <div className="tour-control bare">
      <div className="tour-seg" role="group">
        {MAPS.map((m) => (
          <button key={m} data-tour={m} aria-pressed={layers.includes(m)} onClick={() => setMap(m)}>
            {L(LAYER_BY_ID.get(m)!.name).replace(/ .*/, '')}
          </button>
        ))}
      </div>
    </div>
  )
}

function CorridorControl() {
  const L = useL()
  const t = useT()
  const { path, at, status, setAt } = useCorridor()
  const { name } = useTissueName()
  const runs = useMemo(() => (path ? mainRuns(path) : []), [path])
  const depth = path ? at * path.length : 0
  return (
    <div className="tour-control">
      {path ? (
        <>
          <Range name="depth-mm" label={t.corridor} value={at} set={setAt} />
          <b>
            {Math.round(depth)} {L(UNIT.mm)}
          </b>
          <span className="tour-name">{name(runAt(runs, depth).id)}</span>
        </>
      ) : (
        <span>{status === 'failed' || status === 'miss' ? '—' : t.coLoading}</span>
      )}
    </div>
  )
}

function PlatesControl() {
  const L = useL()
  const cut = useAtlas((s) => s.sectionCut) ?? PLATES[2]
  const section = SECTION_BY_ID.get(cut)
  const real = REAL_SLICES[cut]
  if (!section || !real) return null
  return (
    <div className="tour-control card plates">
      <figure>
        {/* A new element for each level: the last picture must not stand under the next one's name while that loads. */}
        <img key={cut} src={realSliceUrl(real)} alt="" />
        <figcaption>BigBrain, CC BY-NC-SA 4.0</figcaption>
      </figure>
      <div>
        <strong>{L(section.title)}</strong>
        <div className="tour-seg" role="group">
          {PLATES.map((id) => (
            <button key={id} data-tour={id} aria-pressed={id === cut} onClick={() => setPlate(id)}>
              {SECTION_BY_ID.get(id)!.code}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function LessonControl() {
  const L = useL()
  const t = useT()
  const lesson = useAtlas((s) => s.lesson)
  const step = lesson && LESSON_BY_ID.get(lesson.id)?.steps[lesson.step]
  if (!lesson || !step) return null
  return (
    <div className="tour-control wide" aria-label={t.tabLearn}>
      <b>
        {lesson.step + 1}/{stepCount()}
      </b>
      <span key={lesson.id + lesson.step} className="tour-step">
        {L(step.title)}
      </span>
      <button data-tour="next" onClick={nextStep} aria-label={L(TX.next)}>
        <ArrowRight size={16} />
      </button>
    </div>
  )
}

function CutControl() {
  const L = useL()
  const mm = useAtlas((s) => s.clip.coronal.mm)
  const face = useAtlas((s) => s.cutFace)
  return (
    <div className="tour-control">
      <Range name="cut" label={L(MRI_TEXT.coronal)} value={cutAt(mm)} set={setCut} />
      <div className="tour-seg" role="group" aria-label={L(MRI_TEXT.cutFace)}>
        {(['tissue', 't1'] as const).map((f) => (
          <button key={f} data-tour={f === 't1' ? 'mri' : f} aria-pressed={face === f} onClick={() => useAtlas.getState().setCutFace(f)}>
            {L(f === 't1' ? TX.mri : MRI_TEXT.cutTissue)}
          </button>
        ))}
      </div>
    </div>
  )
}

function StrokeControl() {
  const L = useL()
  const { artery, side, branch, mm, status } = useStroke()
  const here = status === 'ready' ? clot(artery, side, branch, mm) : null
  // eslint-disable-next-line react-hooks/exhaustive-deps -- one piece of the artery, one result
  const e = useMemo(() => (here ? effect(artery, side, here) : null), [here?.first, artery, side])
  const signs = e?.signs.filter((x) => x.level === 2).slice(0, 2) ?? []
  return (
    <div className="tour-control card">
      {here && e ? (
        <>
          <div className="tour-row">
            <b>{L(code(here.segment))}</b>
            <Range name="clot" label={L(STROKE_TEXT.slider)} value={clotAt()} set={setClot} />
            <b>{e.ofTerritory > 0 && e.ofTerritory < 0.01 ? '<1' : Math.round(e.ofTerritory * 100)}%</b>
          </div>
          <p>
            {signs.length ? (
              <>
                {L(STROKE_TEXT.signs)}: {signs.map((x) => L(x.text)).join('; ')}
              </>
            ) : (
              L(STROKE_TEXT.none)
            )}
          </p>
        </>
      ) : (
        <p>{L(status === 'failed' ? STROKE_TEXT.failed : STROKE_TEXT.loading)}</p>
      )}
    </div>
  )
}

function QuizControl() {
  const L = useL()
  const lang = useAtlas((s) => s.lang)
  const { question: q, picked } = useDesk()
  useEffect(() => {
    if (q) void translateQuiz([q], q.topic, lang).then(() => useDesk.setState({ question: { ...q } }))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a language's own words for the same question
  }, [lang])
  if (!q) return null
  return (
    <div className="tour-control card">
      <strong>{L(q.q)}</strong>
      <div className="tour-options">
        {ORDER.map((o) => (
          <button
            key={o}
            data-tour={o === q.answer ? 'right' : undefined}
            className={picked === null ? '' : o === q.answer ? 'right' : o === picked ? 'wrong' : 'dim'}
            disabled={picked !== null}
            onClick={() => pick(o)}
          >
            {L(q.options[o])}
            {picked !== null && o === q.answer && <Check size={14} />}
          </button>
        ))}
      </div>
    </div>
  )
}

function AskControl() {
  const L = useL()
  const { typed, answered } = useDesk()
  const ask = L(ASK)
  return (
    <div className="tour-control card chat">
      {answered && (
        <div className="tour-answer">
          <span>
            <Check size={13} /> {L(TX.found)}: {L(CONCEPT_BY_ID.get(TOUR_ASKED)?.name)}
          </span>
          <p>{L(contentEntry(TOUR_ASKED)?.role)}</p>
        </div>
      )}
      <div className="tour-row" data-tour="ask">
        <p className={typed < ask.length ? 'typing' : ''}>{ask.slice(0, typed)}</p>
        <button data-tour="send" onClick={answer} disabled={answered} aria-label={L(TX.send)}>
          <ArrowUp size={16} />
        </button>
      </div>
    </div>
  )
}

function TourStage() {
  const L = useL()
  const t = useT()
  const lang = useAtlas((s) => s.lang)
  const setLang = useAtlas((s) => s.setLang)
  // The lesson fetches more layers later; the window is not covered again for that.
  const [ready, setReady] = useState(() => useAtlas.getState().progress >= 100)
  const progress = useAtlas((s) => s.progress)
  const error = useAtlas((s) => s.error)
  const explode = useAtlas((s) => s.explode)
  const hovered = useAtlas((s) => s.hovered)
  const end = useTour((s) => s.end)
  const page = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const [taken, setTaken] = useState(false)
  const [opening, setOpening] = useState(false)
  const open = useRef<(keep: boolean, land?: boolean) => void>(() => {})
  const goTo = useRef<(i: number) => void>(() => {})

  useEffect(() => {
    if (progress >= 100) setReady(true)
  }, [progress])

  useEffect(() => {
    if (error) end()
  }, [error, end])

  useEffect(() => {
    const el = page.current!
    const over = top.current!
    const frame = ring.current!
    const line = over.querySelector('.tour-line path')!
    const shade = el.querySelector('.tour-shade path')!
    const scene = document.querySelector<HTMLElement>('.studio > .scene')!
    const demo = over.querySelector<HTMLElement>('.tour-pointer.demo')!
    const you = over.querySelector<HTMLElement>('.tour-pointer.you')!
    const still = calm()

    let slots: Win[] = []
    let win: Win = outline('box', 0, 0, 1, 1)
    let full = 0 // 0 the window of the page, 1 the whole screen
    let grown = 0
    let now = -1
    let own = false
    let leaving = false
    let raf = 0
    let last = performance.now()
    let staged = ''
    let drawn: Win | null = null
    let size = 0
    let foot = 0
    let low = 0
    let frames = 0
    /** A move of the page that was asked for: it runs to its end whatever the frame rate, unless the visitor scrolls. */
    let sail: { from: number; to: number; t: number } | null = null
    let spot: [number, number] | null = null

    const measure = () => {
      slots = [...el.querySelectorAll<HTMLElement>('.tour-slot')].map((s, i) => {
        const b = s.getBoundingClientRect()
        const even = EVEN.has(TOUR[i].shape) ? Math.min(b.width, b.height) : 0
        const [w, h] = even ? [Math.min(b.width, even * (TOUR[i].shape === 'hexagon' ? 1.12 : 1)), even] : [b.width, b.height]
        return outline(TOUR[i].shape, b.left + (b.width - w) / 2, b.top + (b.height - h) / 2, w, h)
      })
      staged = ''
    }
    /** The page rests at its end: only a new push goes on into the atlas, not the swing of the one that came here. */
    let resting = false
    let pushed = 0
    const place = () => el.scrollTop / (el.clientHeight * STEP)

    // ── The demonstration ───────────────────────────────────────────
    let run = 0
    const hand = { x: 0.5, y: 0.6 }
    const next = () => new Promise<number>((done) => requestAnimationFrame(done))
    const stop = () => {
      run++
      demo.classList.remove('down')
    }
    const start = async (i: number) => {
      stop()
      if (still) return
      const mine = run
      const live = () => {
        if (run !== mine) throw STOP
      }
      const h: Hand = {
        press: (down) => demo.classList.toggle('down', down),
        wait: async (ms) => {
          const t = performance.now()
          while (performance.now() - t < ms) {
            await next()
            live()
          }
        },
        move: async (x, y, ms, onStep) => {
          const [a, b] = [hand.x, hand.y]
          const far = Math.hypot((x - a) * win.w, (y - b) * win.h)
          const time = ms ?? Math.min(1100, 260 + far * 1.7)
          // A hand never goes in a straight line.
          const bow = Math.min(26, far * 0.08) / Math.max(1, win.h)
          const t = performance.now()
          for (;;) {
            const k = unit((performance.now() - t) / time)
            const e = k * k * (3 - 2 * k)
            hand.x = mix(a, x, e)
            hand.y = mix(b, y, e) - bow * Math.sin(Math.PI * e)
            onStep?.(e)
            if (k >= 1) return
            await next()
            live()
          }
        },
        to: async (name, dx) => {
          const b = over.querySelector(`[data-tour="${name}"]`)?.getBoundingClientRect()
          if (!b) return void (await next(), live())
          const x = dx === undefined ? b.left + b.width / 2 : b.left + 11 + dx * (b.width - 22)
          const fx = (x - win.x) / win.w
          const fy = (b.top + b.height / 2 - win.y) / win.h
          // Along a slider it is already there: one frame.
          await h.move(fx, fy, dx !== undefined && demo.classList.contains('down') ? 16 : undefined)
        },
      }
      try {
        for (;;) await TOUR[i].play(h)
      } catch (e) {
        if (e !== STOP) throw e
      }
    }
    let resume = 0
    const again = (ms: number) => {
      clearTimeout(resume)
      resume = window.setTimeout(() => {
        if (own || leaving) return
        if (useAtlas.getState().progress < 100 || sail) again(250)
        else void start(now)
      }, ms)
    }
    const take = (on: boolean) => {
      if (own === on) return
      own = on
      setTaken(on)
      if (on) stop()
      else again(900)
    }

    // ── Every frame: where the window is ────────────────────────────
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      const brain = activeScene()
      if (brain && useAtlas.getState().progress >= 100) grown = still ? 1 : Math.min(1, grown + dt / 1.3)
      if (sail) {
        sail.t = Math.min(1, sail.t + dt / 0.95)
        el.scrollTop = mix(sail.from, sail.to, sail.t * sail.t * (3 - 2 * sail.t))
        if (sail.t >= 1) sail = null
      }
      let raw = place()
      if (raw < END - 0.05) resting = false
      else if (!resting && !sail && t - pushed > 220) resting = true
      if (raw > END && !resting) {
        el.scrollTop = END * el.clientHeight * STEP
        raw = END
      }
      const over = unit((raw - END) / PULL)
      if (over === 1) open.current(false)
      const p = Math.min(END, Math.max(0, raw))
      const i = Math.min(slots.length - 2, Math.floor(p))
      win = mixWin(slots[i], slots[i + 1], smooth(unit((p - i - 0.12) / 0.76)))
      if (over && !leaving) win = mixWin(win, screen(), over * 0.3)
      if (leaving) {
        full = Math.min(1, full + dt / (still ? 0.01 : 0.85))
        win = mixWin(win, screen(), smooth(full))
      }
      const s = 0.62 + 0.38 * (1 - (1 - grown) ** 4)
      if (win !== drawn || s !== size) {
        drawn = win
        size = s
        const p = points(win, s)
        scene.style.clipPath = `polygon(${p.map(([x, y]) => `${x}px ${y}px`).join()})`
        const d = `M${p.map((x) => x.join(' ')).join('L')}Z`
        line.setAttribute('d', d)
        shade.setAttribute('d', d)
        frame.style.cssText = `transform:translate(${win.x}px,${win.y}px);width:${win.w}px;height:${win.h}px`
      }
      scene.style.opacity = String(brain ? unit(grown * 2.5) : 0)
      demo.style.transform = `translate(${win.x + hand.x * win.w}px,${win.y + hand.y * win.h}px)`
      // The window may leave a pointer that stands still.
      if (own && spot && !mine(...spot)) take(false)
      // The model stands in the middle of the window, above its controls.
      if (brain && !leaving) {
        // How far the controls reach up into the window; they change size with what they say.
        if (frames++ % 12 === 0) {
          const c = frame.querySelector('.tour-control')?.getBoundingClientRect()
          const want = c ? Math.max(0, win.y + win.h - c.top + 8) : 0
          if (Math.abs(want - foot) > 6) foot = want
        }
        const down = (TOUR[Math.max(0, now)].lower?.() ?? 0) * win.h
        low = Math.abs(down - low) < 0.5 ? down : low + (down - low) * (1 - Math.exp(-7 * dt))
        const key = `${now}|${low.toFixed(1)}|${win.x.toFixed(1)}|${win.y.toFixed(1)}|${win.w.toFixed(1)}|${win.h.toFixed(1)}|${foot}`
        if (key !== staged) {
          staged = key
          const side = (TOUR[Math.max(0, now)].inset ?? 0) * win.w * (innerWidth < 768 ? 1.7 : 1)
          brain.setStage({ left: win.x + side, right: innerWidth - win.x - win.w + side, top: win.y + side + low, bottom: innerHeight - win.y - win.h + foot + side - low })
        }
      }
      const near = Math.round(p)
      // On the way to a far window the ones between are not set up.
      const passing = sail && near !== Math.round(sail.to / (el.clientHeight * STEP))
      if (near !== now && !leaving && !passing) {
        const begun = now >= 0
        now = near
        setAt(near)
        stop()
        if (begun) TOUR[near].enter()
        again(begun ? 700 : 1500)
      }
    }

    // ── The visitor ─────────────────────────────────────────────────
    /** The window and the controls that stand on its edge. */
    const mine = (x: number, y: number) => {
      if (inside(win, x, y)) return true
      const c = frame.querySelector('.tour-control')?.getBoundingClientRect()
      return !!c && x >= c.left && x <= c.right && y >= c.top && y <= c.bottom
    }
    let downAt: [number, number] | null = null
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || leaving) return
      spot = e.buttons ? null : [e.clientX, e.clientY]
      you.style.transform = `translate(${e.clientX}px,${e.clientY}px)`
      if (!e.buttons || !own) take(mine(e.clientX, e.clientY))
    }
    const onOut = (e: PointerEvent) => !e.relatedTarget && take(false)
    const onDown = (e: PointerEvent) => {
      downAt = [e.clientX, e.clientY]
      you.classList.add('down')
    }
    const onUp = () => you.classList.remove('down')
    const onClick = (e: MouseEvent) => {
      const from = downAt
      downAt = null
      if (leaving || !from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 6) return
      if ((e.target as Element).closest('button, input, select, a, .tour-control') || !inside(win, e.clientX, e.clientY)) return
      open.current(true)
    }
    // Over the window the wheel still scrolls the page.
    const onWheel = (e: WheelEvent) => {
      if (!(e.target as Element).closest('.scene, .tour-top')) return
      e.preventDefault()
      e.stopPropagation()
      sail = null
      pushed = performance.now()
      if (!e.ctrlKey && !leaving) el.scrollTop += e.deltaY * (e.deltaMode ? 16 : 1)
    }
    const letGo = () => (sail = null)
    let settle = 0
    let touching = false
    let from = 0
    const rest = () => {
      if (!resting) pushed = performance.now()
      clearTimeout(settle)
      settle = window.setTimeout(() => {
        if (touching || leaving || sail) return
        const p = place()
        const home = Math.round(from)
        const goal = Math.min(END, Math.max(0, Math.abs(p - home) > 0.12 && Math.abs(p - home) < 1 ? home + Math.sign(p - home) : Math.round(p)))
        from = goal
        if (Math.abs(p - goal) > 0.004) goTo.current(goal)
      }, 150)
    }
    const onTouch = (e: TouchEvent) => {
      touching = e.touches.length > 0
      if (touching) sail = null
      if (!touching) rest()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open.current(false)
      const d = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key]
      if (!d || e.target instanceof HTMLInputElement) return
      e.preventDefault()
      goTo.current(Math.max(0, now + d))
    }

    goTo.current = (i) => {
      if (i > END) return open.current(false)
      from = i
      const to = i * el.clientHeight * STEP
      if (still) el.scrollTop = to
      else sail = { from: el.scrollTop, to, t: 0 }
    }
    open.current = (keep, land) => {
      if (leaving) return
      leaving = true
      stop()
      clearTimeout(resume)
      setOpening(true)
      // The last window's example has a structure chosen: it goes with the introduction, unless its own button was pressed.
      if (!keep || (!land && now === TOUR.length - 1)) TOUR[0].enter()
      // The model starts for its place among the panels while the window grows; the panels are measured once they are drawn.
      requestAnimationFrame(() => requestAnimationFrame(() => activeScene()?.setStage(null)))
      window.setTimeout(
        () => {
          end()
          if (land) TOUR[now].land?.()
        },
        still ? 60 : 900,
      )
    }

    const resize = () => {
      const p = Math.round(from)
      sail = null
      el.scrollTop = p * el.clientHeight * STEP
      measure()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    // On a phone the window takes what the words leave, and they change with the language.
    const room = new ResizeObserver(measure)
    el.querySelectorAll('.tour-slot').forEach((s) => room.observe(s))
    measure()
    raf = requestAnimationFrame(tick)
    window.addEventListener('pointermove', onMove, true)
    document.addEventListener('pointerout', onOut)
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('click', onClick)
    window.addEventListener('wheel', onWheel, { capture: true, passive: false })
    el.addEventListener('wheel', letGo, { passive: true })
    window.addEventListener('keydown', onKey)
    el.addEventListener('scroll', rest)
    el.addEventListener('touchstart', onTouch, { passive: true })
    el.addEventListener('touchend', onTouch)
    return () => {
      stop()
      cancelAnimationFrame(raf)
      clearTimeout(resume)
      clearTimeout(settle)
      ro.disconnect()
      room.disconnect()
      window.removeEventListener('pointermove', onMove, true)
      document.removeEventListener('pointerout', onOut)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('click', onClick)
      window.removeEventListener('wheel', onWheel, { capture: true })
      el.removeEventListener('wheel', letGo)
      window.removeEventListener('keydown', onKey)
      el.removeEventListener('scroll', rest)
      el.removeEventListener('touchstart', onTouch)
      el.removeEventListener('touchend', onTouch)
      scene.style.clipPath = scene.style.opacity = ''
    }
  }, [end])

  const part = useMemo(() => (hovered ? PART_BY_ID.get(hovered) : undefined), [hovered])
  const id = TOUR[at].id

  return (
    <>
      <div className={`tour ${opening ? 'leaving' : ''}`} ref={page}>
        <div className="tour-pin">
          <svg className="tour-shade" aria-hidden="true">
            <path />
          </svg>
          {TOUR.map((s, i) => (
            <section key={s.id} className={`tour-scene ${s.id} ${s.shape} ${i % 2 ? 'flip' : ''} ${i === at ? 'here' : i < at ? 'past' : ''}`} inert={i !== at}>
              <div className="tour-slot" />
              <div className="tour-text">
                {s.tab && <span className="tour-tab">{s.tab === 'learn' ? t.tabLearn : t.tabAtlas}</span>}
                <h2 key={lang}>
                  <Words text={L(s.title)} />
                </h2>
                <p>{L(s.text)}</p>
                {s.deep && <p className="tour-deep">{L(s.deep)}</p>}
                <div className="tour-go">
                  <button className="tour-open" onClick={() => open.current(true, true)}>
                    {L(TX.open)} <ArrowUpRight size={17} />
                  </button>
                  <button className="tour-down" onClick={() => goTo.current(i + 1)}>
                    {L(TX.scroll)} <ArrowDown size={17} />
                  </button>
                  <span className="tour-count">
                    {i + 1} / {TOUR.length}
                  </span>
                </div>
                {i === 0 && (
                  <dl className="tour-counts">
                    {COUNTS.map(([n, name]) => (
                      <div key={name.en}>
                        <dt>{L(name)}</dt>
                        <dd>{n}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </section>
          ))}
        </div>
        <div style={{ height: `${(TOUR.length - 1) * STEP * 100 + 45}dvh` }} />
      </div>
      <div className={`tour-top ${opening ? 'leaving' : ''} ${taken ? 'taken' : ''} ${ready ? 'ready' : ''}`} ref={top}>
        <svg className="tour-line" aria-hidden="true">
          <path />
        </svg>
        <div className="tour-ring" ref={ring}>
          {!ready && (
            <p className="tour-wait" role="status">
              {L(TX.loading)} <b>{progress}%</b>
            </p>
          )}
          {ready && id === 'apart' && (
            <label className="tour-control">
              <span>{L(TX.whole)}</span>
              <Range name="explode" label={L(TOUR[at].title)} value={explode} set={useAtlas.getState().setExplode} />
              <span>{L(TX.apart)}</span>
            </label>
          )}
          {ready && id === 'cut' && <CutControl />}
          {ready && id === 'stroke' && <StrokeControl />}
          {ready && id === 'quiz' && <QuizControl />}
          {ready && id === 'ai' && <AskControl />}
          {ready && (id === 'lesson' || id === 'path' || id === 'lesion') && <LessonControl />}
          {ready && id === 'find' && <FindControl />}
          {ready && id === 'depth' && <DepthControl />}
          {ready && id === 'maps' && <MapsControl />}
          {ready && id === 'corridor' && <CorridorControl />}
          {ready && id === 'plates' && <PlatesControl />}
        </div>
        <Pointer name="Quark" className="demo" />
        <Pointer name="You" className="you">
          <small>{part && id !== 'lesion' && id !== 'lesson' && id !== 'path' && id !== 'stroke' && id !== 'corridor' ? L(part.name) : L(TX.tap)}</small>
        </Pointer>
        <header className="tour-head">
          <strong>
            <QuarkMark size={32} />
            <QuarkWordmark />
          </strong>
          <label className="tour-lang">
            <Languages size={16} />
            <select value={lang} aria-label={t.language} onChange={(e) => setLang(e.target.value as UiLang)}>
              {LANGS.filter(([x]) => x === 'uz' || x === 'en' || isOpen(x)).map(([x, name]) => (
                <option key={x} value={x}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button className="tour-skip" onClick={() => open.current(false)}>
            {L(TX.skip)} <ArrowRight size={16} />
          </button>
        </header>
        <nav className="tour-dots">
          {TOUR.map((s, i) => (
            <button key={s.id} aria-label={L(s.title)} aria-current={i === at} onClick={() => goTo.current(i)}>
              <span>{L(s.short)}</span>
            </button>
          ))}
        </nav>
      </div>
    </>
  )
}
