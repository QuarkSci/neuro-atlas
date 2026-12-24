import { create } from 'zustand'
import { CORRIDOR_BY_ID, corridorPoints, type CorridorId, type CorridorSide } from '@/data/corridors'
import type { CorridorPath, TubeShare } from '@/scene/corridor'
import type { Mni } from '@/or/types'

export type CorridorPick = 'entry' | 'target' | null

export const DIAMETER = { min: 2, max: 24 }
/** Depth a new route opens at: far enough in to show what the tube does, with the way ahead still in sight. */
const OPENING = 0.65

/** The surgical corridor: what the user planned, and what the scene measured for it. */
interface CorridorState {
  /** The ready-made route, or null once a point has been moved. */
  route: CorridorId | null
  side: CorridorSide
  /** Any point on the line outside the target; the path starts where the line enters the brain. */
  through: Mni
  target: Mni
  /** Structure the target was chosen as, for its name. */
  targetId: string | null
  diameter: number
  /** 0 … 1 of the way in. */
  at: number
  pick: CorridorPick
  /** A structure asked for by name: the scene finds the point in it and the way in. */
  aim: string | null
  /** The way in was found by the model, not by the user. */
  auto: boolean
  /** Card folded down to its head. */
  folded: boolean

  path: CorridorPath | null
  shares: TubeShare[]
  status: 'idle' | 'loading' | 'ready' | 'failed' | 'miss'

  setRoute: (id: CorridorId, side?: CorridorSide) => void
  setAim: (id: string) => void
  setThrough: (p: Mni) => void
  setTarget: (p: Mni, id: string | null) => void
  setDiameter: (mm: number) => void
  setAt: (at: number) => void
  setPick: (p: CorridorPick) => void
  setFolded: (v: boolean) => void
}

const first = corridorPoints('kocher', 'right')

export const useCorridor = create<CorridorState>((set) => ({
  route: 'kocher',
  side: 'right',
  through: first.entry,
  target: first.target,
  targetId: null,
  diameter: CORRIDOR_BY_ID.get('kocher')!.diameter,
  at: OPENING,
  pick: null,
  aim: null,
  auto: false,
  folded: false,
  path: null,
  shares: [],
  status: 'idle',

  setRoute: (route, side) =>
    set((s) => {
      const to = side ?? s.side
      const p = corridorPoints(route, to)
      return {
        route,
        side: to,
        through: p.entry,
        target: p.target,
        targetId: null,
        diameter: route === s.route ? s.diameter : CORRIDOR_BY_ID.get(route)!.diameter,
        at: OPENING,
        pick: null,
        aim: null,
        auto: false,
      }
    }),
  setAim: (aim) => set({ aim, targetId: aim, route: null, auto: true, pick: null, at: 1, diameter: 8, path: null, shares: [], status: 'loading' }),
  setThrough: (through) => set({ through, route: null, pick: null, at: OPENING, aim: null, auto: false }),
  setTarget: (target, targetId) => set({ target, targetId, route: null, pick: null, at: OPENING, aim: null, auto: false }),
  setDiameter: (mm) => set({ diameter: Math.max(DIAMETER.min, Math.min(DIAMETER.max, mm)) }),
  setAt: (at) => set({ at: Math.max(0, Math.min(1, at)) }),
  setPick: (pick) => set({ pick }),
  setFolded: (folded) => set({ folded }),
}))

if (import.meta.env.DEV) (window as unknown as { __corridor: typeof useCorridor }).__corridor = useCorridor
