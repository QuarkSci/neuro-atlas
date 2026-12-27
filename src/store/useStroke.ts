import { create } from 'zustand'
import { ARTERIES, clotFor, routeLength, type ArteryId, type StrokeSide } from '@/data/stroke'

/** Not on the surface: shown on the cut. */
const DEEP =
  /putamen|pallidus|caudate|internal-capsule|insula$|anterolateral-central|thalam|geniculate|hippocampus|amygdala|nigra|red-nucleus|colliculus|crus|pons|medulla|habenula|pineal|commissure|septum|striate|optic-tract|medullaris|brachium/

interface StrokeState {
  artery: ArteryId
  /** The basilar artery has no side; the last one chosen is kept for the next artery. */
  side: StrokeSide
  branch: string
  /** From where the route starts to the clot. */
  mm: number
  view: 'surface' | 'cut'
  /** On MRI: how long ago it happened. */
  hours: number
  /** The infarct's border on the MRI of the 3D cut. */
  border: boolean
  status: 'loading' | 'ready' | 'failed'
  /** The structure the reader came from: its own loss is read out. */
  part: string | null
  aim: (part: string) => boolean
  setArtery: (a: ArteryId) => void
  setSide: (s: StrokeSide) => void
  setBranch: (b: string) => void
  setMm: (mm: number) => void
  setHours: (h: number) => void
  setView: (v: 'surface' | 'cut') => void
  setBorder: (on: boolean) => void
}

export const useStroke = create<StrokeState>((set) => ({
  artery: 'mca',
  side: 'left',
  branch: 'central',
  mm: 0,
  view: 'surface',
  hours: 24,
  border: true,
  status: 'loading',
  part: null,
  aim: (part) => {
    const to = clotFor(part)
    if (to) set({ ...to, part, view: DEEP.test(part) ? 'cut' : 'surface' })
    return !!to
  },
  setArtery: (artery) => set({ artery, branch: Object.keys(ARTERIES[artery].branches)[0], mm: 0, part: null, view: ARTERIES[artery].opens ?? 'surface' }),
  // The other half of the same brain: the same branch, the same way along it.
  setSide: (side) =>
    set((s) => ({
      side,
      mm: (s.mm / (routeLength(s.artery, s.side, s.branch) || 1)) * routeLength(s.artery, side, s.branch),
      part: s.part && (clotFor(s.part)?.side === side ? s.part : null),
    })),
  // The clot stays where it is: the same distance from the start of the artery.
  setBranch: (branch) => set((s) => ({ branch, mm: Math.min(s.mm, routeLength(s.artery, s.side, branch)) })),
  setMm: (mm) => set((s) => ({ mm: Math.max(0, Math.min(routeLength(s.artery, s.side, s.branch), mm)) })),
  setHours: (hours) => set({ hours }),
  setView: (view) => set({ view }),
  setBorder: (border) => set({ border }),
}))

if (import.meta.env.DEV) (window as unknown as { __stroke: typeof useStroke }).__stroke = useStroke
