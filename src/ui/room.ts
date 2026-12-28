import { useAI } from '@/ai/useAI'
import { useAtlas } from '@/store/useAtlas'
import { useCorridor } from '@/store/useCorridor'
import { useMri } from '@/store/useMri'
import { isPhone } from './phone'
import { setSnap } from './SheetGrip'

/** Actions of the tutor that change what is on screen, as opposed to those that only look something up. */
const SHOWS = new Set([
  'select_structure',
  'open_plate',
  'place_lesion',
  'set_lesion_territory',
  'trace_pathway',
  'open_lesson',
  'simulate_lesion',
  'simulate_territory',
  'set_view',
])

/** The same when an action is run again from its chip. */
export const makeWay = (action: string) => isPhone() && SHOWS.has(action) && setSnap('low')

/**
 * Where the window is too narrow for one more panel, what the reader has just opened stays and an older one folds.
 * Everything that fits side by side is placed by CSS (index.css, "Panels in each other's way").
 * Checked by scripts/audit-overlap.mjs.
 */
export function keepRoom() {
  const closeSearch = () => useAtlas.getState().panel === 'search' && useAtlas.setState({ panel: null })
  const offs = [
    useMri.subscribe((m, was) => m.open && !was.open && closeSearch()),
    // A point is to be tapped on the model, so the panel leaves it in sight.
    useCorridor.subscribe((c, was) => c.pick && c.pick !== was.pick && isPhone() && setSnap('low')),
    useAI.subscribe((a, was) => {
      const w = window.innerWidth
      // One sheet on a phone: what is opened takes the place of what was there.
      if (a.open && !was.open && isPhone()) useAtlas.setState({ sidebar: false })
      // The tutor shows something: on a phone its page makes way, and answer and model are seen together.
      if (a.open && a.messages !== was.messages && isPhone()) {
        const done = a.messages.at(-1)?.actions
        const before = was.messages.at(-1)?.actions?.length ?? 0
        if (done && a.busy && done.length > before && done.slice(before).some((x) => x.ok && SHOWS.has(x.call.name))) setSnap('low')
      }
      if (a.open && !was.open && (w < 1100 || (w < 1560 && useAtlas.getState().sidebar))) closeSearch()
    }),
    useAtlas.subscribe((s, was) => {
      const w = window.innerWidth
      const phone = isPhone()
      const ai = useAI.getState()
      // While the tutor answers it opens things itself: its panel must stay.
      const foldAI = () => !ai.busy && useAI.setState({ open: false })
      // Not setSidebar: folding for room is not the reader's choice and is not remembered.
      const foldSidebar = () => s.sidebar && useAtlas.setState({ sidebar: false })
      const card = (s.mode !== was.mode && (s.mode === 'corridor' || s.mode === 'stroke')) || (!!s.lesson && !was.lesson)
      if (card) {
        if (phone) foldSidebar()
        if (ai.open && w < 1100) foldAI()
        else if (ai.open && w < 1560) foldSidebar()
      }
      if (s.cutaway && !was.cutaway) {
        if (phone) closeSearch()
        if (phone && s.inspectorOpen) useAtlas.setState({ inspectorOpen: false })
        if (phone && ai.open) foldAI()
        if (phone || (w < 1024 && (ai.open || s.inspectorOpen || s.lesson || s.panel === 'search' || s.mode === 'corridor'))) foldSidebar()
      }
      if (phone && ai.open && ((s.sidebar && !was.sidebar) || (s.panel === 'search' && was.panel !== 'search'))) foldAI()
    }),
  ]
  return () => offs.forEach((off) => off())
}
