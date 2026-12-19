import { CRANIAL_LAYER_BY_ID } from './layers'

/**
 * Split of the soft-tissue thickness, outside → in, from AG-21's sourced nominal thicknesses (`layers.ts`: skin 2.5, subcutis 3.0,
 * galea + loose areolar 1.4, pericranium 0.35 mm — Hori 1972). The scalp of `scalp.ts` is one thickness everywhere, so the layers are
 * fractions of it, in proportion to those values; the last 3 % stays free over the outer table (no z-fighting with the bone).
 */
const SCALP_MM = (['skin', 'subcutis', 'galea', 'pericranium'] as const).map((id) => CRANIAL_LAYER_BY_ID[id].nominalMm.value)
const fr = (i: number) => (0.97 * SCALP_MM.slice(0, i).reduce((x, y) => x + y, 0)) / SCALP_MM.reduce((x, y) => x + y, 0)
export const HEAD_FRACTIONS = {
  skin: [fr(0), fr(1)],
  fat: [fr(1), fr(2)],
  galea: [fr(2), fr(3)],
  pericranium: [fr(3), fr(4)],
} as const satisfies Record<string, readonly [number, number]>
