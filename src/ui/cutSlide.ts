import { CLIP_RANGE } from '@/data/levels'
import { useAtlas, type ClipAxis } from '@/store/useAtlas'

let run = 0

/** Close the cutaway by sliding its planes out of the model, so the missing part grows back instead of appearing at once. */
export function slideCutAway(ms = 650) {
  const s = useAtlas.getState()
  if (!s.cutaway) return
  const start = s.clip
  const axes = (Object.keys(start) as ClipAxis[]).filter((a) => start[a].enabled)
  const mine = ++run
  // The planes come back to where they were for the next time the cutaway is opened.
  const finish = () => {
    s.setCutaway(false)
    for (const a of axes) s.setClipAxis(a, { mm: start[a].mm })
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish()
  let from = 0
  const last: Partial<Record<ClipAxis, number>> = {}
  const step = (now: number) => {
    from ||= now
    const { cutaway, clip } = useAtlas.getState()
    // Closed, reopened or moved by hand meanwhile: that wins.
    if (mine !== run || !cutaway || axes.some((a) => last[a] !== undefined && clip[a].mm !== last[a])) return
    const k = Math.min(1, (now - from) / ms)
    if (k >= 1) return finish()
    const e = k * k * (3 - 2 * k)
    for (const a of axes) {
      const out = CLIP_RANGE[a][start[a].flip ? 1 : 0]
      last[a] = start[a].mm + (out - start[a].mm) * e
      s.setClipAxis(a, { mm: last[a] })
    }
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
