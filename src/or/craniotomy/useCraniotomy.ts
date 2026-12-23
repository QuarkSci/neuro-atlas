import { create } from 'zustand'

/**
 * React's view of the scenario: a revision number (the panel re-reads `TraumaScenario.view()` when it changes) and a short message. Live numbers
 * under the pointer never go through here: the scenario writes them straight into the read-out element.
 */
export interface CraniotomyUi {
  rev: number
  message: string | null
  set: (p: Partial<Omit<CraniotomyUi, 'set'>>) => void
}
export const useCraniotomy = create<CraniotomyUi>((set) => ({ rev: 0, message: null, set: (p) => set(p) }))
