/**
 * Panels that grow out of the button that opens them and pour back into it.
 *
 * One spring drives each panel from the button's own rectangle to its resting
 * place. While the two are close the scene draws them as a single body of
 * glass (`scene/glassPass.ts` reads `morphs`), so a drop swells out of the
 * button, hangs on a neck and lets go, as in the system menus.
 *
 * The state is a position and a velocity, never a timeline: pressing the
 * button halfway turns the panel around from where it is, without a jump.
 */

import { isPhone } from './phone'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface Spring {
  at: number
  v: number
}

export interface Morph {
  /** The glass the panel comes out of, if it comes out of one (and not, say, out of a point on the model). */
  source: HTMLElement | null
  /** How readily the two bodies flow together, CSS px; 0 once the drop has let go. */
  neck: number
  /** A bump that stays on its source: how far its glass reaches down inside it, CSS px, so that only its top is an outline. */
  sink?: number
}

/** Panels on the move, by element. */
export const morphs = new Map<HTMLElement, Morph>()

/** One body of liquid glass made of several rounded shapes that flow together wherever they come near each other. */
export interface Liquid {
  /** Window coordinates, CSS px. A shape without a radius is not there. */
  drops: { x: number; y: number; w: number; h: number; r: number }[]
  /** How far apart two shapes still reach for each other, CSS px. */
  neck: number
  moving: boolean
}

/** Bodies the scene draws besides the `.glass` elements. */
export const liquids = new Set<Liquid>()

const steppers = new Set<(dt: number) => void>()

/** Run `step` once per frame, before the glass is measured, until the returned function is called. */
export function everyFrame(step: (dt: number) => void) {
  steppers.add(step)
  if (!raf) raf = requestAnimationFrame(loop)
  return () => void steppers.delete(step)
}
let last = 0
let raf = 0
let held = false

/** Advance every panel once per frame; the scene calls it before it measures the glass, so glass and content never drift apart. */
export function stepMorphs(now: number) {
  if (held || now === last) return
  const dt = last ? Math.min(0.034, Math.max(0, (now - last) / 1000)) : 1 / 60
  last = now
  for (const step of steppers) step(dt)
}

function loop(now: number) {
  stepMorphs(now)
  raf = steppers.size ? requestAnimationFrame(loop) : 0
  if (!raf) last = 0
}

/** Exact step of a damped spring towards `goal` (closed form, so it does not depend on the frame rate). `response`: seconds per swing. */
export function swing(s: Spring, goal: number, response: number, damping: number, dt: number) {
  const w = (2 * Math.PI) / response
  const x = s.at - goal
  if (damping >= 1) {
    const c = s.v + w * x
    const e = Math.exp(-w * dt)
    s.at = goal + (x + c * dt) * e
    s.v = (s.v - w * c * dt) * e
    return
  }
  const wd = w * Math.sqrt(1 - damping * damping)
  const e = Math.exp(-damping * w * dt)
  const b = (s.v + damping * w * x) / wd
  const cos = Math.cos(wd * dt)
  const sin = Math.sin(wd * dt)
  s.at = goal + e * (x * cos + b * sin)
  s.v = e * ((b * wd - damping * w * x) * cos - (x * wd + damping * w * b) * sin)
}

export const clamp = (v: number) => Math.min(1, Math.max(0, v))
export const ease = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Distance over which two bodies attract, CSS px. */
const NECK = 40

const boxOf = (el: Element): Box => {
  const b = el.getBoundingClientRect()
  return { x: b.left, y: b.top, w: b.width, h: b.height }
}

// ── Where a panel comes from ─────────────────────────────────────────────

interface Press {
  /** The control that was pressed; null for a spot on the model. */
  el: HTMLElement | null
  box: Box
  at: number
}

/** A press counts as the cause of a panel that opens within this time, ms. */
const RECENT = 700
/** A drop that rises from a spot on the model, CSS px. */
const DROP = 26

let press: Press | null = null

const dropAt = (x: number, y: number): Box => ({ x: x - DROP / 2, y: y - DROP / 2, w: DROP, h: DROP })

for (const type of ['pointerdown', 'pointerup', 'click'] as const)
  window.addEventListener(
    type,
    (e) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('button, a, [role="button"]') : null
      // Its box is kept as well: many controls leave the page in the same breath as their panel arrives.
      if (el) press = { el, box: boxOf(el), at: performance.now() }
      else if (type !== 'click') press = { el: null, box: dropAt(e.clientX, e.clientY), at: performance.now() }
    },
    true,
  )

const shown = (el: Element | null | undefined): el is HTMLElement => !!el?.isConnected && el.getBoundingClientRect().width > 1

/** The control that carries one of these names in `data-opens`; earlier names win, then the first one on screen. */
export function named(names: string) {
  for (const n of names.split(' ')) {
    const el = [...document.querySelectorAll<HTMLElement>(`[data-opens~="${n}"]`)].find(shown)
    if (el) return el
  }
  return null
}

/** The half of the window the last press was in: a sheet that can stand on either side takes the nearer one. */
export const pressedSide = (): 'left' | 'right' => (press && press.box.x + press.box.w / 2 < innerWidth / 2 ? 'left' : 'right')

/** Which control each panel came out of. */
const owners = new WeakMap<HTMLElement, HTMLElement>()

/** Resting places of the panels that are still on their way there: the camera frames the model for where they will be. */
const resting = new WeakMap<Element, DOMRect>()
export const restRect = (el: Element) => resting.get(el) ?? el.getBoundingClientRect()

export interface MoverOptions {
  /** The button, or the `data-opens` name of one that lives elsewhere. */
  from: () => HTMLElement | string | null
  /** Come out of whatever was just pressed, and fall back to `from`. */
  follow?: boolean
  /** A live spot to return to when no control is left (the structure an inspector describes). */
  at?: () => { x: number; y: number } | null
  /** The button itself turns into the panel, instead of letting a drop go. */
  whole?: boolean
  /** Heavy content (whole pages, large drawings) is faded without a blur. */
  plain?: boolean
  onClosed: () => void
}

export interface Mover {
  /** Head for open or closed, from wherever the panel is now. `atOnce`: be there without travelling. */
  go(open: boolean, atOnce?: boolean): void
  /** The open panel was given other content: flow from the size it had to the new one. */
  reshape(): void
  stop(): void
}

const PANEL_STYLE = ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'border-radius', 'overflow', 'translate', 'transform', 'transition', 'animation', 'visibility'] // prettier-ignore
const BODY_STYLE = ['position', 'left', 'top', 'width', 'height', 'flex', 'transform', 'opacity', 'filter', 'pointer-events']

const mark = (el: Element | null, name: string, on: boolean) => {
  if (el && el.classList.contains(name) !== on) el.classList.toggle(name, on)
}

/**
 * Drives `panel` (its resting place comes from CSS) out of a control and back.
 * `body` holds the content: it keeps its final layout and is only scaled and
 * faded, so text never rewraps on the way.
 */
export function createMover(panel: HTMLElement, body: HTMLElement, o: MoverOptions): Mover {
  // Length runs a little ahead of width: a falling drop first, then a sheet.
  const tall: Spring = { at: 0, v: 0 }
  const wide: Spring = { at: 0, v: 0 }
  let goal = 0
  let settled = false
  /** Relative to the parent, which may itself be gliding. */
  let rest: Box & { r: number; bw: number; bh: number }
  let pace = 1
  /** The content arrives through a blur; a phone would have to repaint it every frame, so there it only fades. */
  let hazy = !o.plain
  let button: HTMLElement | null = null
  let source: HTMLElement | null = null
  let lastBox: Box = dropAt(innerWidth / 2, innerHeight)
  /** Set while the open panel only changes size. */
  let old: Box | null = null

  const parentBox = () => (panel.offsetParent ? boxOf(panel.offsetParent) : { x: 0, y: 0, w: 0, h: 0 })
  const relative = (b: Box): Box => {
    const p = parentBox()
    return { ...b, x: b.x - p.x, y: b.y - p.y }
  }
  const clear = () => {
    for (const k of PANEL_STYLE) panel.style.removeProperty(k)
    for (const k of BODY_STYLE) body.style.removeProperty(k)
  }
  const measure = () => {
    clear()
    hazy = !o.plain && !isPhone()
    panel.style.transition = panel.style.animation = 'none'
    const b = panel.getBoundingClientRect()
    rest = { ...relative(boxOf(panel)), r: parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0, bw: body.offsetWidth, bh: body.offsetHeight }
    // A sheet as tall as the window has further to go than a menu.
    pace = 1 + 0.16 * ease(320, 760, Math.max(b.width, b.height))
    return b
  }

  const setButton = (el: HTMLElement | null) => {
    if (button !== el) release()
    button = el
    if (el) owners.set(panel, el)
    else owners.delete(panel)
    const glass = el && !o.whole ? el.closest<HTMLElement>('.glass') : null
    // A panel inside the same glass has no second body to part from, and one that is leaving is no body to hang on.
    source = glass && !glass.contains(panel) && glass.getAttribute('aria-hidden') !== 'true' ? glass : null
  }
  const release = () => {
    mark(source, 'pouring', false)
    mark(button, 'poured', false)
    button?.style.removeProperty('--melt')
    button?.style.removeProperty('visibility')
  }
  const byDefault = () => {
    const f = o.from()
    const el = typeof f === 'string' ? named(f) : f
    return shown(el) ? el : null
  }
  /** A command in a menu that is closing speaks for the button of that menu. */
  const lasting = (el: HTMLElement | null) => {
    const menu = el?.closest<HTMLElement>('.menu.morph')
    return menu ? (owners.get(menu) ?? null) : el
  }

  const leaveFrom = () => {
    const fresh = o.follow && press && performance.now() - press.at < RECENT && !(press.el && panel.contains(press.el)) ? press : null
    const el = fresh ? lasting(fresh.el) : null
    if (fresh) lastBox = shown(el) ? boxOf(el) : fresh.box
    setButton(fresh ? el : byDefault())
  }
  const returnTo = () => {
    const f = o.from()
    // Closed with another button that also opens it: that one takes the panel in.
    if (typeof f === 'string' && press?.el && performance.now() - press.at < RECENT && press.el.dataset.opens?.split(' ').some((n) => f.split(' ').includes(n)) && shown(press.el))
      return setButton(press.el)
    if (shown(button)) return setButton(button)
    const names = owners.get(panel)?.dataset.opens
    const again = names ? named(names) : null
    setButton(again ?? byDefault())
  }
  const fromBox = (): Box => {
    if (shown(button)) return (lastBox = boxOf(button))
    const p = !goal && o.at?.()
    if (p) lastBox = dropAt(p.x, p.y)
    return lastBox
  }

  const place = () => {
    const parent = parentBox()
    const from = old ? { ...old, x: old.x + parent.x, y: old.y + parent.y } : fromBox()
    const w = Math.max(8, lerp(from.w, rest.w, wide.at))
    const h = Math.max(8, lerp(from.h, rest.h, tall.at))
    const cx = lerp(from.x + from.w / 2, parent.x + rest.x + rest.w / 2, wide.at)
    const cy = lerp(from.y + from.h / 2, parent.y + rest.y + rest.h / 2, tall.at)
    const p = Math.min(tall.at, wide.at)
    // Round while small, then the corners tighten to the sheet's own radius.
    const r = Math.min(w / 2, h / 2, old ? rest.r : lerp(Math.max(rest.r, Math.min(rest.w, rest.h) / 2), rest.r, ease(0.25, 1, p)))
    mark(panel, 'morphing', true)
    Object.assign(panel.style, {
      position: panel.offsetParent ? 'absolute' : 'fixed',
      left: `${cx - w / 2 - parent.x}px`,
      top: `${cy - h / 2 - parent.y}px`,
      right: 'auto',
      bottom: 'auto',
      width: `${w}px`,
      height: `${h}px`,
      minWidth: '0',
      minHeight: '0',
      maxWidth: 'none',
      maxHeight: 'none',
      borderRadius: `${r}px`,
      overflow: 'hidden',
      translate: 'none',
      transform: 'none',
      transition: 'none',
      animation: 'none',
    })
    const sharp = old ? 1 : ease(0.45, 0.95, p)
    Object.assign(body.style, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: `${rest.bw}px`,
      height: `${rest.bh}px`,
      flex: 'none',
      transform: `translate(-50%, -50%) scale(${old ? 1 : lerp(0.55, 1, Math.max(0, p))})`,
      opacity: old ? '1' : String(goal ? ease(o.plain ? 0.55 : 0.3, o.plain ? 0.95 : 0.8, p) : ease(0.45, 0.95, p)),
      filter: sharp < 1 && hazy ? `blur(${((1 - sharp) * 10).toFixed(2)}px)` : 'none',
      pointerEvents: goal ? 'auto' : 'none',
    })
    if (old) return void morphs.set(panel, { source: null, neck: 0 })
    if (button) {
      // The icon melts into the drop it becomes and comes back with it; a button that turns into the panel stays gone.
      button.style.setProperty('--melt', String(1 - ease(0, 0.3, p) * (o.whole ? 1 : 1 - ease(0.7, 1, p))))
      if (o.whole) mark(button, 'poured', true)
    }
    // No pull while the drop still sits inside its button: two bodies in one place would only swell it.
    const neck = source ? NECK * ease(0, 0.16, tall.at) * (1 - ease(0.45, 0.92, p)) : 0
    morphs.set(panel, { source, neck })
    mark(source, 'pouring', neck > 0.5)
    mark(panel, 'pouring', neck > 0.5)
  }

  const settle = () => {
    steppers.delete(step)
    morphs.delete(panel)
    resting.delete(panel)
    old = null
    settled = true
    release()
    clear()
    mark(panel, 'pouring', false)
    if (goal) {
      if (o.whole && button) button.style.visibility = 'hidden'
      // Land with transitions still off, or the resting place would be approached a second time.
      panel.style.transition = panel.style.animation = 'none'
      void panel.offsetWidth
      panel.style.removeProperty('transition')
      panel.style.removeProperty('animation')
      mark(panel, 'morphing', false)
    } else {
      panel.style.visibility = 'hidden'
      mark(panel, 'morphing', false)
      o.onClosed()
    }
  }

  const step = (dt: number) => {
    if (goal) {
      swing(tall, 1, 0.36 * pace, 0.74, dt)
      swing(wide, 1, 0.42 * pace, 0.78, dt)
    } else {
      swing(wide, 0, 0.27 * pace, 1, dt)
      swing(tall, 0, 0.31 * pace, 1, dt)
    }
    const still = [tall, wide].every((s) => Math.abs(s.at - goal) < 0.002 && Math.abs(s.v) < 0.04)
    if (still) settle()
    else place()
  }
  const run = () => {
    settled = false
    if (o.whole) button?.style.removeProperty('visibility')
    steppers.add(step)
    place()
    if (!raf) raf = requestAnimationFrame(loop)
  }
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  return {
    go(open, atOnce) {
      const moving = steppers.has(step)
      if (atOnce || calm()) {
        goal = open ? 1 : 0
        tall.at = wide.at = goal
        if (open) {
          clear()
          leaveFrom()
          settle()
        } else {
          settle()
        }
        return
      }
      if (moving && old) {
        // Closing in the middle of a change of size: finish that first.
        settle()
        tall.at = wide.at = 1
      }
      const b = steppers.has(step) ? null : measure()
      if (open) {
        if (!moving) leaveFrom()
        if (b) resting.set(panel, b)
      } else {
        returnTo()
        resting.delete(panel)
      }
      goal = open ? 1 : 0
      run()
    },
    reshape() {
      if (!goal || !settled || calm()) return
      const was: Box = { x: rest.x, y: rest.y, w: rest.w, h: rest.h }
      measure()
      if (Math.abs(was.w - rest.w) + Math.abs(was.h - rest.h) < 2) return clear()
      old = was
      Object.assign(tall, { at: 0, v: 0 })
      Object.assign(wide, { at: 0, v: 0 })
      run()
    },
    stop() {
      steppers.delete(step)
      morphs.delete(panel)
      resting.delete(panel)
      release()
    },
  }
}

// Stills for the motion check: freeze the clock and advance it by hand (headless browsers drop frames in real time).
if (import.meta.env.DEV) {
  ;(window as unknown as { __morph: unknown }).__morph = {
    hold: () => (held = true),
    tick(ms: number) {
      for (let left = ms; left > 0.01; left -= 1000 / 120) for (const step of steppers) step(Math.min(left, 1000 / 120) / 1000)
    },
    free() {
      held = false
      last = 0
    },
    moving: () => steppers.size,
  }
}
