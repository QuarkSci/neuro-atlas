import type { RealSlice } from './real'
import manifest from './mri.json'

/**
 * MRI on each section's own plane, cut by `pipeline/tools/mri_slices.py`:
 * the clinical contrasts (ICBM 2009b, an average of many adults, 0.5 mm) and
 * one ex vivo brain at 7 T, where the small nuclei are actually visible.
 */
export type MriKind = 't1' | 't2' | 'pd' | '7t'

export const MRI_KINDS: { id: MriKind; name: string }[] = [
  { id: 't1', name: 'T1' },
  { id: 't2', name: 'T2' },
  { id: 'pd', name: 'PD' },
  { id: '7t', name: '7T' },
]

export const MRI_SLICES = manifest as unknown as Record<string, Partial<Record<MriKind, RealSlice>>>
