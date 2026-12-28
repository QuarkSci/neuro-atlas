import { useSyncExternalStore } from 'react'
import { create } from 'zustand'

/**
 * What counts as a phone: a narrow window, or a touch screen too low for the side-by-side layout (a phone on its
 * side is as wide as a tablet). index.css, "Phone: one sheet", uses the same two conditions.
 */
const LOW = '(max-height: 500px) and (min-width: 560px) and (pointer: coarse)'
const PHONE = `(max-width: 767px), ${LOW}`

const matches = (q: string) => typeof window !== 'undefined' && window.matchMedia(q).matches

export const isPhone = () => matches(PHONE)
/** A phone on its side: the sheet stands at the right edge instead of the bottom. */
export const isLowPhone = () => matches(LOW)

export const usePhone = () =>
  useSyncExternalStore((done) => {
    const m = window.matchMedia(PHONE)
    m.addEventListener('change', done)
    return () => m.removeEventListener('change', done)
  }, isPhone)

/**
 * The two heights of the sheet. What is read beside the model (a structure, a lesson step) stands low, with the
 * model large above it; what is read instead of the model (lists, search, the tutor) takes the page.
 */
export type Snap = 'low' | 'full'

/** Panels with no use for a low height: a list of three rows is no list. */
export const PAGES = '.sidebar, .search-panel'
/** The height a panel opens at. */
export const firstSnap = (el: Element): Snap => (el.matches(`${PAGES}, .ai-panel`) ? 'full' : 'low')

/** `tool`: a tool of the dock is unfolded and stands where the sections were. */
export const useSheet = create<{ snap: Snap; tool: boolean }>(() => ({ snap: 'low', tool: false }))

const mark = () => {
  document.documentElement.dataset.sheet = useSheet.getState().snap
}
if (typeof document !== 'undefined') {
  mark()
  useSheet.subscribe(mark)
}

/** When the touch that folded a tool ends as a tap, it must not also pick a structure. */
let spent = 0
let folded = 0
/** `whole`: the touch did nothing but fold the tool. */
export const foldedByTouch = (whole: boolean) => {
  folded = performance.now()
  if (whole) spent = folded
}
export const spentTap = () => performance.now() - spent < 500

/** How each mounted sheet closes (ui/SheetGrip.tsx fills it in). */
export const sheetClosers = new Map<Element, () => void>()
const ORDER = ['.ai-panel', '.search-panel', '.sidebar']
/** The open sheet the reader sees: the tutor and the lists lie over a card. */
const topSheet = () => {
  const open = [...sheetClosers.keys()].filter((el) => el.matches('.open'))
  return ORDER.map((c) => open.find((el) => el.matches(c))).find((el) => !!el) ?? open[0]
}

const MENUS = '.menu.open'
let held: 'menu' | 'keyboard' | null = null
/** A finger lands on the model: whatever stands open besides the sheet has the first claim on this touch. */
export function touchModel() {
  held = !isPhone() ? null : document.querySelector(MENUS) ? 'menu' : document.documentElement.classList.contains('kb') ? 'keyboard' : null
}

/**
 * The sheets have no close button on a phone: a tap beside one closes it. Called for every tap on the model before it
 * means anything else; true when the tap is used up.
 */
export function tapOutside() {
  if (!isPhone()) return false
  if (held === 'keyboard') (document.activeElement as HTMLElement | null)?.blur()
  if (held) return true
  const top = topSheet()
  // Standing low (or at the side) a panel is used together with the model, so there only a tap beside the model closes it.
  if (!top || !(top.matches(PAGES) || (useSheet.getState().snap === 'full' && !isLowPhone()))) return false
  sheetClosers.get(top)!()
  return true
}

/** A tap that met nothing. `keep`: selector of a sheet that has its own use for such a tap. */
export function tapNothing(keep: string) {
  const top = isPhone() && performance.now() - folded > 500 ? topSheet() : undefined
  if (!top || (keep && top.matches(keep))) return false
  sheetClosers.get(top)!()
  return true
}

/**
 * The on-screen keyboard shrinks only the visual viewport, so whatever hangs from the bottom edge ends up under it.
 * `--kb` is the height it covers, `--kb-room` what is left above it.
 */
export function watchKeyboard() {
  const vv = window.visualViewport
  if (!vv) return () => {}
  const root = document.documentElement
  let least = Infinity
  const read = () => {
    const page = document.querySelector<HTMLElement>('.studio')?.offsetHeight ?? 0
    const typing = document.activeElement?.matches('input, textarea, [contenteditable]') ?? false
    // Zoomed in, the viewport is small for another reason. A tap on a button takes the focus before it counts: the panel
    // must not move from under the finger, so it comes down only with the keyboard.
    const on = (typing || root.classList.contains('kb')) && vv.scale < 1.05 && page - vv.height > 120
    // Safari pushes the page up to bring the field into view; the panel rises by itself, so the page goes back.
    if (on && scrollY > 0) scrollTo(0, 0)
    root.classList.toggle('kb', on)
    if (!on) least = Infinity
    if (on) {
      // Safari gives back some height once its address folds, though its bar of arrows still floats there.
      least = Math.min(least, vv.height)
      const room = least
      root.style.setProperty('--kb', `${Math.round(page - room)}px`)
      root.style.setProperty('--kb-room', `${Math.round(room)}px`)
    }
  }
  vv.addEventListener('resize', read)
  vv.addEventListener('scroll', read)
  return () => {
    vv.removeEventListener('resize', read)
    vv.removeEventListener('scroll', read)
    root.classList.remove('kb')
  }
}
