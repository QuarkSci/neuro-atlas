import { create } from 'zustand'
import type { InstrumentId } from './instruments'
import type { HandSkill } from './handMetrics'

export type Held = 'auto' | InstrumentId
export type Second = 'suction' | 'retractor' | 'none'

export interface Hands3dState {
  /** Draw the surgeon's hands and arms. */
  on: boolean
  /** Craniotomy: draw the hands as ghosts, so that nothing behind them is lost. */
  ghost: boolean
  /** What the dominant hand holds: `auto` = the instrument the ToolEngine is simulating (probe / catheter / drill). */
  held: Held
  second: Second
  dominant: 'right' | 'left'
  /** Physiological tremor, 0 = off, 1 = a healthy hand (≈ 0.15 mm at the tip, 9–11 Hz); shown on the picture only, never fed to the measurements. */
  tremor: number
  /** Forceps squeezed / suction vent open, held by the buttons (the keys B and V do the same). */
  squeeze: boolean
  vent: boolean
  /** Live numbers for the panel (updated by the rig). */
  info: { wristDeg: number; slideMm: number; tris: number; minClearMm: number }
  /** Skill measures of the current instrument run (src/or/hands3d/handMetrics.ts). */
  skill: HandSkill | null
  set: (p: Partial<Omit<Hands3dState, 'set'>>) => void
}

export const useHands3d = create<Hands3dState>((set) => ({
  on: true,
  ghost: false,
  held: 'auto',
  second: 'suction',
  dominant: 'right',
  tremor: 0,
  squeeze: false,
  vent: false,
  info: { wristDeg: 0, slideMm: 0, tris: 0, minClearMm: 0 },
  skill: null,
  set: (p) => set(p),
}))

if (import.meta.env.DEV) (window as unknown as { __hands3d: typeof useHands3d }).__hands3d = useHands3d
