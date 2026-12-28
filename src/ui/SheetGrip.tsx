import { useEffect, useRef } from 'react'
import { useT } from '@/i18n'
import { activeScene } from '@/scene/sceneRef'
import { PAGES, isLowPhone, isPhone, sheetClosers, useSheet, type Snap } from './phone'

/** Cards that stand low with the start of their text: they can be pulled anywhere, and a tap on the text opens the rest. */
const CARDS = '.inspector:not(.corridor-panel), .lesson-panel'
/** The parts of a sheet it can be pulled by, besides the grip. */
const HEADS = '.sheet-grip, .detail-header, .side-head, .panel-heading, .ai-head, .lesson-head, .co-head'
const CONTROLS = 'button:not(.sheet-grip), a, input, textarea, select'

/** The heights of this sheet in px; index.css holds the low one as `--sheet-low`. */
function heights(sheet: HTMLElement): Record<Snap, number> {
  const css = getComputedStyle(sheet)
  const page = sheet.closest('.studio')!.getBoundingClientRect()
  const full = sheet.getBoundingClientRect().bottom - page.top - (parseFloat(css.getPropertyValue('--sheet-top')) || 60)
  return { low: parseFloat(css.getPropertyValue('--sheet-low')), full }
}

export function setSnap(snap: Snap) {
  useSheet.setState({ snap })
  makeRoomSoon()
}

let room = 0
/** Once the sheet has settled, the model moves into the middle of what it leaves free. */
export function makeRoomSoon() {
  window.clearTimeout(room)
  room = window.setTimeout(() => activeScene()?.makeRoom(), 420)
}

/**
 * The handle of the phone's sheet. It, or the sheet's head, is dragged between the two heights; a flick carries on to
 * the next one, and below the lowest the sheet closes (`onDismiss`). A tap switches between the two; a list, which
 * has only the full height, closes.
 * Outside a phone it is not shown and does nothing.
 */
export function SheetGrip({ onDismiss }: { onDismiss?: () => void }) {
  const t = useT()
  const ref = useRef<HTMLButtonElement>(null)
  const snap = useSheet((s) => s.snap)
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  const pulled = useRef(0)

  useEffect(() => {
    const sheet = ref.current?.closest<HTMLElement>('.sheet')
    if (!sheet) return
    let drag: { id: number; y: number; h: number; at: Record<Snap, number>; last: number; time: number; v: number; moved: boolean } | null = null

    // The tap that opens a card on the model ends over the card: only one that began on it may open the rest.
    let pressed = 0
    const down = (e: PointerEvent) => {
      pressed = performance.now()
      const el = e.target as Element
      if (drag || e.button !== 0 || !isPhone() || isLowPhone() || el.closest(CONTROLS)) return
      if (!el.closest(HEADS) && !(useSheet.getState().snap === 'low' && sheet.matches(CARDS))) return
      drag = { id: e.pointerId, y: e.clientY, h: sheet.offsetHeight, at: heights(sheet), last: e.clientY, time: e.timeStamp, v: 0, moved: false }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
    }
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      if (!drag.moved && Math.abs(e.clientY - drag.y) < 5) return
      drag.moved = true
      sheet.classList.add('dragging')
      const dt = e.timeStamp - drag.time
      if (dt > 0) drag.v = 0.6 * ((e.clientY - drag.last) / dt) + 0.4 * drag.v
      drag.last = e.clientY
      drag.time = e.timeStamp
      const least = dismiss.current ? 40 : drag.at.low
      sheet.style.setProperty('--sheet-h', `${Math.max(least, Math.min(drag.at.full, drag.h - (e.clientY - drag.y)))}px`)
    }
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      const { at, moved, h, y, time } = drag
      // A finger that stopped before it let go throws nothing.
      const v = e.timeStamp - time > 90 ? 0 : drag.v
      drag = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      sheet.classList.remove('dragging')
      if (!moved) return
      // The click that follows is the end of the pull, not a tap on the grip.
      pulled.current = performance.now()
      const goal = h - (e.clientY - y) - v * 180
      const page = sheet.matches(PAGES)
      if (dismiss.current && goal < (page ? at.full * 0.7 : at.low * 0.6)) {
        dismiss.current()
        // It pours away from the height the finger left it at.
        window.setTimeout(() => sheet.style.removeProperty('--sheet-h'), 600)
        return
      }
      sheet.style.removeProperty('--sheet-h')
      setSnap(page || goal > (at.low + at.full) / 2 ? 'full' : 'low')
    }
    const tap = (e: MouseEvent) => {
      if (useSheet.getState().snap !== 'low' || !isPhone() || isLowPhone() || !sheet.matches(CARDS)) return
      if ((e.target as Element).closest('button, a') || performance.now() - pulled.current < 400 || performance.now() - pressed > 700) return
      setSnap('full')
    }
    sheetClosers.set(sheet, () => dismiss.current?.())
    sheet.addEventListener('pointerdown', down)
    sheet.addEventListener('click', tap)
    return () => {
      sheetClosers.delete(sheet)
      sheet.removeEventListener('click', tap)
      sheet.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  return (
    <button
      ref={ref}
      type="button"
      className="sheet-grip"
      aria-label={t.sheetSize}
      aria-expanded={snap !== 'low'}
      onClick={() => {
        if (performance.now() - pulled.current < 400) return
        if (ref.current?.closest('.sheet')?.matches(PAGES)) dismiss.current?.()
        else setSnap(snap === 'low' ? 'full' : 'low')
      }}
    />
  )
}
