import { create } from 'zustand'

/** The three-plane MRI viewer: which parts of the atlas it marks, and whether the stroke or corridor open in 3D is drawn too. */
/** Its middle on the scan, its radius in mm, and its number on the plates. */
export interface Focus {
  at: [number, number, number]
  r: number
  n: number
  name: string
  /** Given a time or enhancement on the plates, as for multiple sclerosis; the scan draws infarcts only. */
  ms: boolean
}

interface MriState {
  open: boolean
  /** Leaf parts to mark, and the name they were chosen by; null: the stroke or corridor itself is the subject. */
  parts: string[]
  name: string | null
  /** Counts the atlas layers fetched so far: an area drawn from its mesh waits for its layer. */
  layers: number
  /** Opened from the stroke or the corridor. Any other structure is shown without them: they may have nothing to do with it. */
  plan: boolean
  /** Lesions put down by hand on the section plates, and the one the planes go to. */
  foci: Focus[] | null
  focus: number
  /** The scan painted on the cut faces of the 3D model. */
  cut: 'loading' | 'ready' | 'failed'
  show: (parts: string[], name: string, plan?: boolean) => void
  showPlan: (parts?: string[]) => void
  showFoci: (foci: Focus[], focus: number, name: string) => void
  setFocus: (focus: number) => void
  close: () => void
}

export const useMri = create<MriState>((set) => ({
  open: false,
  parts: [],
  name: '',
  layers: 0,
  plan: false,
  foci: null,
  focus: 0,
  cut: 'loading',
  show: (parts, name, plan = false) => set({ open: true, parts, name, plan, foci: null }),
  showPlan: (parts = []) => set({ open: true, parts, name: null, plan: true, foci: null }),
  showFoci: (foci, focus, name) => set({ open: true, parts: [], name, plan: false, foci, focus }),
  setFocus: (focus) => set({ focus }),
  close: () => set({ open: false }),
}))

if (import.meta.env.DEV) (window as unknown as { __mri: typeof useMri }).__mri = useMri
