import { DBS_TARGETS, TARGET_SLAB } from '@/data/sections/targets'
import type { AtlasSlice } from '@/scene/atlasSlice'

/**
 * Geometry of a cut plane as the figure uses it (a, b in millimetres).
 */
type V3 = readonly [number, number, number]

/** An MNI point in the slice's plane coordinates, and how far it lies off the plane (mm, unsigned). */
export function toPlane(slice: AtlasSlice, p: V3): { a: number; b: number; off: number } {
  const o = slice.toMNI(0, 0)
  const u = slice.toMNI(1, 0).map((x, i) => x - o[i])
  const v = slice.toMNI(0, 1).map((x, i) => x - o[i])
  const d = p.map((x, i) => x - o[i])
  const dot = (m: number[]) => d[0] * m[0] + d[1] * m[1] + d[2] * m[2]
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
  return { a: dot(u), b: dot(v), off: Math.abs(dot(n)) }
}

/**
 * The plates of the brainstem and the axial ones are drawn dorsal side up, seen
 * from above. A scanner shows the same slice from below, front side up; the
 * patient's right is on the left either way, so turning the figure over top
 * to bottom gives the clinical (radiological) picture. Coronal plates already are.
 */
export const dorsalUp = (slice: AtlasSlice) => slice.toMNI(0, 1)[1] - slice.toMNI(0, 0)[1] < -0.5

export const flipWindow = ([x0, y0, x1, y1]: [number, number, number, number]): [number, number, number, number] => [x0, -y1, x1, -y0]

/** The same slice seen from the other side: b → −b everywhere, MNI read-out included. */
export function flipSlice(slice: AtlasSlice): AtlasSlice {
  return {
    window: flipWindow(slice.window),
    toMNI: (a, b) => slice.toMNI(a, -b),
    regions: slice.regions.map((r) => ({ ...r, loops: r.loops.map((l) => l.map(([x, y]) => [x, -y] as [number, number])) })),
  }
}

/** The stimulation targets that fall on this cut, inside its window. */
export function targetsOn(slice: AtlasSlice) {
  const [x0, y0, x1, y1] = slice.window
  return DBS_TARGETS.map((t) => ({ ...t, ...toPlane(slice, t.point) })).filter((t) => t.off <= TARGET_SLAB && t.a > x0 && t.a < x1 && t.b > y0 && t.b < y1)
}
