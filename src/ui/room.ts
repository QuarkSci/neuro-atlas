import { useAI } from '@/ai/useAI'
import { useAtlas } from '@/store/useAtlas'
import { useMri } from '@/store/useMri'

/**
 * Where the window is too narrow for one more panel, what the reader has just opened stays and an older one folds.
 * Everything that fits side by side is placed by CSS (index.css, "Panels in each other's way").
 * Checked by scripts/audit-overlap.mjs.
 */
export function keepRoom() {
  const closeSearch = () => useAtlas.getState().panel === 'search' && useAtlas.setState({ panel: null })
  const offs = [
    useMri.subscribe((m, was) => m.open && !was.open && closeSearch()),
    useAI.subscribe((a, was) => {
      const w = window.innerWidth
      if (a.open && !was.open && (w < 1100 || (w < 1560 && useAtlas.getState().sidebar))) closeSearch()
    }),
    useAtlas.subscribe((s, was) => {
      const w = window.innerWidth
      const phone = w < 768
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
      if (phone && ai.open && s.sidebar && !was.sidebar) foldAI()
    }),
  ]
  return () => offs.forEach((off) => off())
}
