import { PART_BY_ID } from '@/data'
import type { Mni } from '@/or/types'
import { add, dot, mul, sub, unit } from '@/or/vec'
import { analyse, type CorridorPath, type CorridorWorld } from './corridor'

/**
 * A corridor to any structure: where to aim inside it, and a short way in from the vault that keeps off the motor and
 * speech cortex, the deep nuclei, the other hemisphere and the vessels. A teaching heuristic, not a surgical plan.
 */
const TRACE = 1
/** A vessel nearer to the line than this costs extra, mm. */
const CLEAR = 4
/** Millimetres a millimetre through each tissue is worth: what one would go around if there is a way around. */
function price(id: string, target: string, targetSide: number): number {
  if (id === target || !id) return 1
  if (/internal-capsule/.test(id)) return 9
  if (/pons|medulla-oblongata|cerebral-crus|red-nucleus|substantia-nigra|colliculus/.test(id)) return 9
  if (/thalamus|putamen|caudate|pallidus|hypothalam|subthalamic|optic|fornix|hippocampus|amygdala/.test(id)) return 5
  if (/corpus-callosum|insula/.test(id)) return 3
  if (targetSide && id.includes(targetSide < 0 ? '-right-' : '-left-')) return 6
  return 1.15
}

const AROUND: Mni[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]

/** Cortex whose loss shows at once. It is thin, so its price is paid on touching it, not by the millimetre. */
const ELOQUENT = /(pre|post)central-gyrus|left-(inferior-frontal|supramarginal|angular|superior-temporal)-gyrus/
const TOLL = 60

/** The point of a structure farthest from its own surface; its centre when the volume does not hold it. */
export function heartOf(w: CorridorWorld, id: string): Mni | null {
  const p = PART_BY_ID.get(id)
  if (!p?.bbox) return (p?.centroid as Mni | undefined) ?? null
  const [lo, hi] = p.bbox
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])
  const h = Math.max(0.8, size / 34)
  let best = -1,
    at: Mni | null = null
  for (let x = lo[0] + h / 2; x < hi[0]; x += h)
    for (let y = lo[1] + h / 2; y < hi[1]; y += h)
      for (let z = lo[2] + h / 2; z < hi[2]; z += h) {
        if (w.tissueAt([x, y, z]) !== id) continue
        // Well inside its own tissue first (a gyrus's mesh also holds white matter), then far from the surface.
        let deep = 0
        while (deep < 4 && AROUND.every((a) => w.tissueAt([x + a[0] * (deep + 1), y + a[1] * (deep + 1), z + a[2] * (deep + 1)]) === id)) deep++
        const d = deep * 100 + (w.distanceTo(id, [x, y, z]) ?? 0)
        if (d > best) {
          best = d
          at = [x, y, z]
        }
      }
  return at ?? (p.centroid as Mni | undefined) ?? null
}

/** Exits a trajectory cannot have: the face, the orbits, the skull base, the venous sinuses of the midline and the back; low on the temple only for the temporal lobe itself. */
const TEMPORAL = /temporal|hippocamp|amygdala|fusiform/
const reachable = (e: Mni, id: string, low: boolean) => {
  if (low) return e[1] < -55 && e[2] > -58 && e[2] < -22 && Math.abs(e[0]) > 6
  if (e[1] > 25 && e[2] < 14) return false
  if (Math.abs(e[0]) < 8 && e[2] > 0) return false
  return e[2] > (TEMPORAL.test(id) ? -22 : e[1] < -40 ? 14 : 6)
}

export function autoEntry(w: CorridorWorld, target: Mni, id: string): CorridorPath | null {
  const side = Math.abs(target[0]) > 3 ? Math.sign(target[0]) : 0
  const low = /cerebell|pons|medulla|fourth-ventricle|^cb-|^bs-/.test(id)
  const found: { dir: Mni; cost: number }[] = []
  const N = 700
  for (let k = 0; k < N; k++) {
    const z = 1 - (2 * k + 1) / N,
      a = k * 2.399963
    const out: Mni = [Math.sqrt(1 - z * z) * Math.cos(a), Math.sqrt(1 - z * z) * Math.sin(a), z]
    if (z < -0.35) continue
    let cost = 0,
      last = -1,
      sum = 0,
      paid = false
    for (let t = 0; t < 130; t += TRACE) {
      const p = add(target, mul(out, t))
      const at = w.tissueAt(p)
      sum += price(at ?? '', id, side) * TRACE
      if (at && at !== id && !paid && ELOQUENT.test(at)) {
        paid = true
        sum += TOLL
      }
      if (side && Math.sign(p[0]) !== side && Math.abs(p[0]) > 2) sum += 8
      if (at) {
        last = t
        cost = sum
      }
    }
    if (last < 3) continue
    if (!reachable(add(target, mul(out, last)), id, low)) continue
    found.push({ dir: out, cost })
  }
  found.sort((a, b) => a.cost - b.cost)
  const tried: Mni[] = []
  let best: CorridorPath | null = null,
    least = Infinity
  for (const f of found) {
    if (tried.length >= 16 || f.cost > least) break
    if (tried.some((d) => dot(d, f.dir) > 0.985)) continue
    tried.push(f.dir)
    const path = analyse(w, add(target, mul(f.dir, 200)), target)
    if (!path) continue
    const near = path.vessels.filter((v) => v.mm < CLEAR).reduce((n, v) => n + (CLEAR - v.mm) * 12, 0)
    if (f.cost + near < least) {
      least = f.cost + near
      best = path
    }
  }
  return best
}
/** Any point on the line outside the head. */
export const beyond = (p: CorridorPath): Mni => sub(p.entry, mul(unit(p.dir), 12))
