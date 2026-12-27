import { useEffect, useRef } from 'react'

/** Everything open that Escape closes, in the order it was opened. */
const open: { current: () => unknown }[] = []

/**
 * One press of Escape closes one thing: what was opened last. A `close` that returns false had nothing to close
 * (it is out of sight, or the key is someone else's) and the press goes to the one opened before it.
 */
export function useEscape(on: boolean, close: () => unknown) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!on) return
    open.push(latest)
    return () => void open.splice(open.indexOf(latest), 1)
  }, [on])
}

if (typeof window !== 'undefined') {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing) return
    for (const it of [...open].reverse())
      if (it.current() !== false) {
        e.stopPropagation()
        return
      }
  }
  window.addEventListener('keydown', onKey, true)
  import.meta.hot?.dispose(() => window.removeEventListener('keydown', onKey, true))
}
