import { create } from 'zustand'

/** The three-plane MRI viewer: which parts of the atlas it marks, and whether the stroke or corridor open in 3D is drawn too. */
interface MriState {
  open: boolean
  /** Leaf parts to mark, and the name they were chosen by; null: the stroke or corridor itself is the subject. */
  parts: string[]
  name: string | null
  /** Counts the atlas layers fetched so far: an area drawn from its mesh waits for its layer. */
  layers: number
  /** Opened from the stroke or the corridor. Any other structure is shown without them: they may have nothing to do with it. */
  plan: boolean
  /** A lesion put down by hand on a section plate: its middle in the space of the model, and its radius, mm. */
  focus: { at: [number, number, number]; r: number } | null
  /** The scan painted on the cut faces of the 3D model. */
  cut: 'loading' | 'ready' | 'failed'
  show: (parts: string[], name: string, plan?: boolean) => void
  showPlan: (parts?: string[]) => void
  showFocus: (focus: NonNullable<MriState['focus']>, name: string) => void
  close: () => void
}

export const useMri = create<MriState>((set) => ({
  open: false,
  parts: [],
  name: '',
  layers: 0,
  plan: false,
  focus: null,
  cut: 'loading',
  show: (parts, name, plan = false) => set({ open: true, parts, name, plan, focus: null }),
  showPlan: (parts = []) => set({ open: true, parts, name: null, plan: true, focus: null }),
  showFocus: (focus, name) => set({ open: true, parts: [], name, plan: false, focus }),
  close: () => set({ open: false }),
}))

if (import.meta.env.DEV) (window as unknown as { __mri: typeof useMri }).__mri = useMri
