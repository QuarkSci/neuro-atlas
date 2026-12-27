import { SECTION_BY_ID } from '@/data/sections'
import { toScan } from '@/scene/mriPlan'
import { focalMni, type FocalLesion } from './lesionFocal'
import { shapePolygon } from './sectionLayout'

type V3 = [number, number, number]

/**
 * Where a point of a section plate lies on the average MRI.
 *
 * The pretectal and forebrain plates go through the 3D model and the shift between it and the scan (mriPlan.ts). In the brain stem that shift
 * has no named structures to hold on to: the lower medulla came out 8 mm behind itself, the upper pons at the level of the
 * midbrain. So the stem plates are laid straight on the scan, by landmarks measured on its T1 picture. Each plane is square
 * to the stem (15° forward and down) and set at the level its plate shows:
 * decussation, just below the obex, mid olive, under the pontomedullary groove, facial colliculus, middle of the pons,
 * upper pons, and the two colliculi. From the pretectum up the scan names enough structures, and the shift does better.
 */
interface Fit {
  /** Midline landmark, y and z in mm: the back of the closed medulla, the floor of the fourth ventricle, or the aqueduct. */
  o: [number, number]
  /** The same landmark on the plate, in its units down the picture. */
  y: number
  /** From it to the front edge, mm; half of the widest breadth, mm. */
  front: number
  half: number
  /** To the back edge, mm, where the plate draws the tectum thicker than the scan has it. */
  rear?: number
}
const STEM: Record<string, Fit> = {
  'medulla-pyramidal-decussation': { o: [-50.5, -65], y: 60, front: 12.6, half: 7.3 },
  'medulla-sensory-decussation': { o: [-49.5, -60.5], y: 56, front: 14.2, half: 8.1 },
  'medulla-olive': { o: [-44, -52], y: 116, front: 13.5, half: 10.2 },
  'medulla-rostral': { o: [-42.8, -46], y: 126, front: 16.3, half: 12.8 },
  'pons-facial-colliculus': { o: [-40.3, -38], y: 120, front: 23.1, half: 22.6 },
  'pons-trigeminal': { o: [-38, -31], y: 108, front: 24.3, half: 21.3 },
  'pons-isthmus': { o: [-36.2, -23], y: 112, front: 24.8, half: 16.4 },
  'midbrain-inferior-colliculus': { o: [-35, -14], y: 130, front: 24.3, half: 17.9, rear: 4.5 },
  'midbrain-superior-colliculus': { o: [-32, -9], y: 130, front: 25.4, half: 21.2, rear: 6 },
}
const TILT = (15 * Math.PI) / 180

export function focalOnScan(f: FocalLesion): { at: V3; r: number } | null {
  const fit = STEM[f.plate]
  if (!fit) {
    const m = focalMni(f)
    return m && { at: toScan(m.at), r: m.r }
  }
  const pts = SECTION_BY_ID.get(f.plate)?.outline.flatMap((s) => shapePolygon(s) ?? []) ?? []
  if (!pts.length) return null
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1])
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs)
  const down = f.y - fit.y
  const a = down < 0 && fit.rear ? (down * fit.rear) / (fit.y - Math.min(...ys)) : (down * fit.front) / (Math.max(...ys) - fit.y)
  // The picture's right half is the patient's left.
  return { at: [(((x0 + x1) / 2 - f.x) * 2 * fit.half) / (x1 - x0), fit.o[0] + a * Math.cos(TILT), fit.o[1] - a * Math.sin(TILT)], r: f.rMm }
}
