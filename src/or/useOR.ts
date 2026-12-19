import { create } from 'zustand'
import type { Skin } from './room'

export type OrCamera = 'surgeon' | 'microscope' | 'free'

/** A measurement between two surface points (scene mm). */
export interface Measure {
  id: number
  a: [number, number, number]
  b: [number, number, number]
  mm: number
}

/** `surgery`: everything opens locally, step by step. `study`: the teaching view with the global layer buttons. */
export type OrView = 'surgery' | 'study'

export interface ORState {
  on: boolean
  view: OrView
  camera: OrCamera
  skin: Skin
  lamp: boolean
  /** The ruler: two taps on a surface make a measurement. */
  measure: boolean
  measures: Measure[]
  /** First point of a measurement in progress. */
  pending: [number, number, number] | null
  /** Bumped when the operative field changes (the panel re-reads its report). */
  fieldRev: number
  /** Draws per second of the last half second (the scene draws only when something changes). */
  fps: number
  set: (p: Partial<Omit<ORState, 'set'>>) => void
}

export const useOR = create<ORState>((set) => ({
  on: false,
  view: 'surgery',
  camera: 'surgeon',
  skin: 'on',
  lamp: true,
  measure: false,
  measures: [],
  pending: null,
  fieldRev: 0,
  fps: 0,
  set: (p) => set(p),
}))

if (import.meta.env.DEV) (window as unknown as { __or: typeof useOR }).__or = useOR
