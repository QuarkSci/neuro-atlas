import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject } from 'react'
import { createMover, named, type Mover, type MoverOptions } from './morph'
import { SheetGrip, makeRoomSoon } from './SheetGrip'
import { firstSnap, isPhone, useSheet } from './phone'
import { useAtlas } from '@/store/useAtlas'

interface Props extends HTMLAttributes<HTMLDivElement>, Pick<MoverOptions, 'follow' | 'at' | 'whole' | 'plain'> {
  open: boolean
  /** The button this panel comes out of, or the `data-opens` name of a button that lives elsewhere. */
  from: RefObject<HTMLElement | null> | string
  /** Stay in the page while closed (a draft, a scroll position), only hidden. */
  keep?: boolean
  /** When this changes, the open panel flows from its old size to the new one. */
  shape?: string
  /** The panel has poured back completely. */
  onGone?: () => void
  /** Gives access to the element itself. */
  panelRef?: RefObject<HTMLElement | null>
  bodyClass?: string
  /** On a phone this panel is a page of the one bottom sheet; called when the sheet is pulled shut (true: it cannot be). */
  sheet?: (() => void) | true
  children?: ReactNode
}

/** The page the phone's sheet shows now. */
let sheetNow: HTMLElement | null = null

/**
 * A phone's GPU prepares fonts, icons and shapes when it first draws them, and the first panel to open stopped for that.
 * So each kept panel is drawn once, one after another, as soon as the model has loaded: far too faint to be seen.
 */
const toWarm: HTMLElement[] = []
let warming = false
function warmNext() {
  const el = toWarm.shift()
  warming = !!el
  if (!el) return
  if (!el.isConnected || el.matches('.open, .morphing')) return warmNext()
  el.classList.add('warming')
  window.setTimeout(() => {
    el.classList.remove('warming')
    warmNext()
  }, 120)
}
function warm(el: HTMLElement) {
  const start = () => {
    toWarm.push(el)
    if (!warming) warmNext()
  }
  if (useAtlas.getState().progress >= 100) return void start()
  const stop = useAtlas.subscribe((s) => {
    if (s.progress < 100) return
    stop()
    start()
  })
  return stop
}

/** While closing, a name that exists on the page wins (a card folding into another button); otherwise the one it was opened with. */
const closingFrom = (now: string, before: Props['from']) => (named(now) ? now : before)

/** A glass panel that grows out of a button and, on close, pours back into it before it leaves the page. */
export function MorphPanel({ open, from, follow, at, whole, plain, keep, shape, onGone, panelRef, sheet, children, className = '', bodyClass = '', style, ...rest }: Props) {
  const [mounted, setMounted] = useState(open || !!keep)
  const panel = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const mover = useRef<Mover | null>(null)
  // On its way out the panel shows what it held: by then the state behind it is often gone.
  const held = useRef<{ children: ReactNode; className: string; bodyClass: string; style?: CSSProperties }>({ children, className, bodyClass, style })
  if (open) held.current = { children, className, bodyClass, style }
  // Origin included: a caller whose subject is already gone may no longer know it.
  const origin = useRef(from)
  if (open) origin.current = from
  const now = useRef({ from, at, onGone })
  now.current = { from: open || typeof from !== 'string' ? from : keep ? from : closingFrom(from, origin.current), at, onGone }
  if (open && !mounted) setMounted(true)

  useLayoutEffect(() => {
    if (!mounted || !panel.current || !body.current) return
    if (panelRef) panelRef.current = panel.current
    const m = createMover(panel.current, body.current, {
      from: () => (typeof now.current.from === 'string' ? now.current.from : now.current.from.current),
      at: () => now.current.at?.() ?? null,
      follow,
      whole,
      plain,
      onClosed: () => {
        if (!keep) setMounted(false)
        now.current.onGone?.()
      },
    })
    mover.current = m
    return () => {
      m.stop()
      mover.current = null
    }
  }, [mounted, follow, whole, plain, keep, panelRef])

  useEffect(() => {
    if (keep && panel.current && isPhone()) return warm(panel.current)
  }, [keep])

  const was = useRef(false)
  useLayoutEffect(() => {
    const el = panel.current
    if (!mounted || !el) return
    if (open) el.classList.remove('warming')
    if (!open) {
      // Keyboard users who were inside the panel land back on its button.
      const inside = el.contains(document.activeElement)
      el.inert = true
      if (inside) {
        const f = now.current.from
        const button = typeof f === 'string' ? named(f) : f.current
        button?.focus({ preventScroll: true })
      }
    } else el.inert = false
    // On a phone one page of the sheet gives way to another in place: no pouring in and out of buttons.
    let instead = false
    if (sheet && isPhone()) {
      const other = [...document.querySelectorAll<HTMLElement>('.sheet.open')].filter((o) => o !== el).sort((a, b) => +b.matches('.ai-panel') - +a.matches('.ai-panel'))[0] ?? null
      if (!el.matches('.ai-panel') && other?.matches('.ai-panel')) {
        // Opened by the tutor behind its own page: nothing of it is seen until that page closes.
        instead = true
      } else if (open) {
        instead = !!sheetNow && sheetNow !== el
        useSheet.setState({ snap: firstSnap(el) })
        sheetNow = el
      } else if (sheetNow === el || !sheetNow) {
        instead = !!other && was.current
        sheetNow = other
        if (other) useSheet.setState({ snap: firstSnap(other) })
      } else instead = was.current
      el.classList.toggle('swapped', instead && open)
      makeRoomSoon()
    }
    if (open || was.current) mover.current?.go(open, instead)
    else el.style.visibility = 'hidden'
    was.current = open
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `sheet` only says that the panel is one
  }, [open, mounted])

  const lastShape = useRef(shape)
  useLayoutEffect(() => {
    if (lastShape.current !== shape) mover.current?.reshape()
    lastShape.current = shape
  }, [shape])

  if (!mounted) return null
  const h = held.current
  return (
    <div ref={panel} className={`${h.className} ${sheet ? 'sheet' : ''} glass morph ${open ? 'open' : ''}`} aria-hidden={!open} style={h.style} {...rest}>
      <div ref={body} className={`morph-body ${h.bodyClass}`}>
        {sheet && <SheetGrip onDismiss={sheet === true ? undefined : sheet} />}
        {h.children}
      </div>
    </div>
  )
}

interface DialogProps extends Omit<Props, 'keep' | 'follow'> {
  /** Class of the dimmed page behind the card. */
  backdrop: string
  onDismiss: () => void
}

/** A card over the dimmed page that comes out of whatever was pressed to open it. */
export function MorphDialog({ open, backdrop, onDismiss, onGone, 'aria-label': label, ...card }: DialogProps) {
  const [gone, setGone] = useState(!open)
  if (open && gone) setGone(false)
  if (gone && !open) return null
  return (
    <div className={`${backdrop} ${open ? '' : 'closing'}`} role="dialog" aria-modal="true" aria-label={label} onClick={open ? onDismiss : undefined}>
      <MorphPanel
        {...card}
        open={open}
        follow
        onClick={(e) => e.stopPropagation()}
        onGone={() => {
          setGone(true)
          onGone?.()
        }}
      />
    </div>
  )
}
