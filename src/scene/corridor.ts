import * as T from 'three'
import type { SystemId } from '@/data/types'
import { mniToScene, type Mni } from '@/or/types'
import { add, dot, len, mul, sub, unit } from '@/or/vec'

/**
 * A straight surgical corridor through the model: which tissue lies on the way
 * from the brain surface to a target, how much of each a tube of a given width
 * takes, and how near every vessel comes. All in MNI mm. The numbers describe
 * the atlas model, never a patient.
 */
export interface CorridorRun {
  id: string
  from: number
  to: number
}
export interface NearVessel {
  id: string
  system: SystemId
  /** Shortest distance from the line to the vessel's wall. */
  mm: number
  /** Depth below the brain surface where that is. */
  at: number
  /** Its triangles near the path as (x, y, depth) corners: right, up, along. */
  tris: Float32Array
}
export interface CorridorPath {
  /** Outer table of the skull on the line, if the line meets the vault. */
  bone: Mni | null
  /** Where the line enters the brain. */
  entry: Mni
  target: Mni
  /** Unit vectors: down the path; and, for an eye looking down it, right and up. */
  dir: Mni
  right: Mni
  up: Mni
  length: number
  runs: CorridorRun[]
  vessels: NearVessel[]
}
export interface TubeShare {
  id: string
  mm3: number
}

/** What the analysis needs from the scene. */
export interface CorridorWorld {
  tissueAt(p: Mni): string | null
  distanceTo(id: string, p: Mni): number | null
  raycastSkull(origin: Mni, dir: Mni): { point: Mni; distance: number } | null
  vessels: { id: string; system: SystemId; geometry: T.BufferGeometry }[]
}

export const STEP = 0.25
/** Vessels are listed and drawn in the eye view when they come this close to the line. */
export const REACH = 21
/** Half the width of the eye view. */
export const EYE = 20
const FAR = 220

const cross = (a: Mni, b: Mni): Mni => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const along = (p: Pick<CorridorPath, 'entry' | 'dir'>, t: number): Mni => add(p.entry, mul(p.dir, t))

/** Directions across the path as an eye looking down it sees them: anterior up, or superior up when the path itself runs front to back. */
export function eyeFrame(dir: Mni): { right: Mni; up: Mni } {
  const axis: Mni = Math.abs(dir[1]) < 0.85 ? [0, 1, 0] : [0, 0, 1]
  const up = unit(sub(axis, mul(dir, dot(axis, dir))))
  return { right: cross(dir, up), up }
}

/**
 * Smallest distance along the line. A distance cannot fall faster than one mm per mm, so a sample `d` away allows a jump of
 * `d − best` without missing anything closer: the same answer as testing every step, in a fraction of the queries.
 * Null when nothing comes closer than `within`.
 */
export function nearest(f: (t: number) => number | null, length: number, within = Infinity): { mm: number; at: number } | null {
  let mm = within,
    at = -1
  for (let t = 0; t <= length + 1e-6;) {
    const d = f(t)
    if (d == null) return null
    if (d < mm) {
      mm = d
      at = t
    }
    t += Math.max(1, Math.floor((d - mm) / STEP)) * STEP
  }
  return at < 0 ? null : { mm, at }
}

/** Null when the line never enters the brain or the two points are too close to give it a direction. */
export function analyse(w: CorridorWorld, through: Mni, target: Mni): CorridorPath | null {
  if (len(sub(target, through)) < 3) return null
  const dir = unit(sub(target, through))
  // A straight path starts where the line first meets the brain, coming from outside the head.
  let back = FAR
  while (back > 0 && !w.tissueAt(add(target, mul(dir, -back)))) back -= 0.1
  if (back < 3) return null
  const entry = add(target, mul(dir, -back))
  const { right, up } = eyeFrame(dir)

  const runs: CorridorRun[] = []
  for (let t = 0; t <= back + 1e-6; t += STEP) {
    // Outside the volume's tissue: the subarachnoid space of a sulcus or cistern.
    const id = w.tissueAt(add(entry, mul(dir, t))) ?? ''
    const last = runs[runs.length - 1]
    if (last?.id === id) last.to = t
    else runs.push({ id, from: t, to: t })
  }

  const vessels: NearVessel[] = []
  const sphere = new T.Sphere()
  const ray = new T.Line3(new T.Vector3(...mniToScene(entry)), new T.Vector3(...mniToScene(target)))
  const q = new T.Vector3()
  for (const v of w.vessels) {
    if (!v.geometry.boundingSphere) v.geometry.computeBoundingSphere()
    sphere.copy(v.geometry.boundingSphere!)
    ray.closestPointToPoint(sphere.center, true, q)
    if (q.distanceTo(sphere.center) - sphere.radius > REACH) continue
    const n = nearest((t) => w.distanceTo(v.id, add(entry, mul(dir, t))), back, REACH)
    if (n) vessels.push({ id: v.id, system: v.system, ...n, tris: localTriangles(v.geometry, entry, dir, right, up, back) })
  }
  vessels.sort((a, b) => a.mm - b.mm)

  const hit = w.raycastSkull(add(target, mul(dir, -FAR)), dir)
  const bone = hit && hit.distance < FAR - back ? hit.point : null
  return { bone, entry, target, dir, right, up, length: back, runs, vessels }
}

function localTriangles(g: T.BufferGeometry, entry: Mni, dir: Mni, right: Mni, up: Mni, length: number): Float32Array {
  const pos = g.attributes.position,
    index = g.index
  const O = mniToScene(entry),
    axes = [right, up, dir].map(mniToScene)
  const local = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - O[0],
      y = pos.getY(i) - O[1],
      z = pos.getZ(i) - O[2]
    for (let a = 0; a < 3; a++) local[i * 3 + a] = x * axes[a][0] + y * axes[a][1] + z * axes[a][2]
  }
  const out: number[] = []
  const count = index ? index.count : pos.count
  const c = [0, 0, 0]
  for (let k = 0; k < count; k += 3) {
    const t = [0, 1, 2].map((e) => (index ? index.getX(k + e) : k + e) * 3)
    for (let a = 0; a < 3; a++) c[a] = (local[t[0] + a] + local[t[1] + a] + local[t[2] + a]) / 3
    const dz = c[2] - Math.max(0, Math.min(length, c[2]))
    if (Math.hypot(c[0], c[1], dz) > REACH + 1) continue
    for (const i of t) out.push(local[i], local[i + 1], local[i + 2])
  }
  return new Float32Array(out)
}

/** Volume of each tissue inside a tube of radius `r` from the surface to the target ('' = outside the brain). */
export function tubeShares(w: Pick<CorridorWorld, 'tissueAt'>, p: CorridorPath, r: number): TubeShare[] {
  const h = r > 6 ? 1 : 0.5
  const n = new Map<string, number>()
  const m = Math.floor(r / h)
  const layers = Math.max(1, Math.round(p.length / h))
  const dz = p.length / layers
  // Samples sit in the middle of their cells.
  for (let k = 0; k < layers; k++) {
    const c = along(p, (k + 0.5) * dz)
    for (let i = -m; i <= m; i++)
      for (let j = -m; j <= m; j++) {
        if ((i * i + j * j) * h * h > r * r) continue
        const id = w.tissueAt(add(c, add(mul(p.right, i * h), mul(p.up, j * h)))) ?? ''
        n.set(id, (n.get(id) ?? 0) + 1)
      }
  }
  const total = [...n.values()].reduce((a, b) => a + b, 0)
  const volume = Math.PI * r * r * p.length
  return [...n].map(([id, k]) => ({ id, mm3: (k / total) * volume })).sort((a, b) => b.mm3 - a.mm3)
}

/** Runs shorter than this are the volume's grain at a border, not a structure on the way. */
const MIN_RUN = 1

/** The path as it is read out: border grains dropped, and the stretches they split put back together. */
export function mainRuns(p: CorridorPath): CorridorRun[] {
  const out: CorridorRun[] = []
  for (const r of p.runs) {
    if (r.to - r.from < MIN_RUN) continue
    const last = out[out.length - 1]
    if (last?.id === r.id) last.to = r.to
    else out.push({ ...r })
  }
  return out.length ? out : p.runs
}

/** The structure at depth t. */
export const runAt = (runs: CorridorRun[], t: number) => runs.findLast((r) => r.from <= t + 1e-6) ?? runs[0]

/** The plane that opens the path to view: it holds the path; the half on the operator's side is taken away. Scene space. */
export function cutPlane(p: CorridorPath) {
  const mid = along(p, p.length / 2)
  // Most paths run down or back, so the cut is nearly sagittal; one that comes from the side gets a coronal cut instead.
  const lateral = Math.abs(p.dir[0]) > 0.75
  const axis: Mni = lateral ? [0, 1, 0] : [1, 0, 0]
  const n = unit(sub(axis, mul(p.dir, dot(axis, p.dir))))
  const out = lateral ? (mid[1] < -25 ? -1 : 1) : (Math.abs(p.entry[0]) > 1 ? p.entry[0] : 1) > 0 ? 1 : -1
  const eye = new T.Vector3(...mniToScene(mul(n, out)))
  return { normal: eye.clone().negate(), point: new T.Vector3(...mniToScene(p.entry)), eye }
}
