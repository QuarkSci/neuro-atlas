import * as T from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import { pairSurfaces } from '../drill/boneWorld'
import type { P2 } from './exposure'

type Geo = T.BufferGeometry & { boundsTree?: MeshBVH }

/** Half size of the operative patch, mm (on the tangent plane at the bone). */
export const FIELD_HALF = 96
const STEP = 2
const N = Math.round((2 * FIELD_HALF) / STEP) + 1

/** A 7×7 median (removes pits and spikes), then two box blurs. */
function smooth(a: Float32Array) {
  const pass = (r: number, pick: (w: number[]) => number) => {
    const src = a.slice()
    const w: number[] = []
    for (let j = 0; j < N; j++)
      for (let k = 0; k < N; k++) {
        w.length = 0
        for (let y = Math.max(0, j - r); y <= Math.min(N - 1, j + r); y++) for (let x = Math.max(0, k - r); x <= Math.min(N - 1, k + r); x++) w.push(src[y * N + x])
        a[j * N + k] = pick(w)
      }
  }
  pass(3, (w) => w.sort((p, q) => p - q)[w.length >> 1])
  const mean = (w: number[]) => w.reduce((s, v) => s + v, 0) / w.length
  pass(2, mean)
  pass(2, mean)
}

/** The tangent frame of the operative site: `uv` is the radial projection from the head centre onto the plane at radius `R`. */
export class FieldFrame {
  readonly c: T.Vector3
  readonly n: T.Vector3
  readonly u: T.Vector3
  readonly v: T.Vector3
  readonly R: number

  constructor(c: T.Vector3, site: T.Vector3, vAxis: 'superior' | 'medial') {
    this.c = c.clone()
    const d = site.clone().sub(c)
    this.R = d.length()
    this.n = d.normalize()
    // u: anterior (scene +z) in the tangent plane. v: superior (+y), or toward the midline for sites near the vertex.
    this.u = new T.Vector3(0, 0, 1).addScaledVector(this.n, -this.n.z).normalize()
    const want = vAxis === 'superior' ? new T.Vector3(0, 1, 0) : new T.Vector3(-Math.sign(this.n.x) || 1, 0, 0)
    const v = new T.Vector3().crossVectors(this.n, this.u).normalize()
    if (v.dot(want) < 0) v.negate()
    this.v = v
  }

  dir(u: number, v: number, out = new T.Vector3()) {
    return out.copy(this.n).multiplyScalar(this.R).addScaledVector(this.u, u).addScaledVector(this.v, v).normalize()
  }
  point(u: number, v: number, r: number, out = new T.Vector3()) {
    return this.dir(u, v, out).multiplyScalar(r).add(this.c)
  }
  uv(p: T.Vector3): P2 | null {
    const d = p.clone().sub(this.c)
    const k = d.dot(this.n)
    return k > 0 ? [(this.R * d.dot(this.u)) / k, (this.R * d.dot(this.v)) / k] : null
  }
}

/**
 * Radii of the real surfaces over the patch, sampled radially from the head centre: scalp, outer and inner table of the
 * vault, cortex. Every sheet, wall and flap of the operative field is built from these, so they lie on the atlas anatomy.
 */
export class FieldGrid {
  readonly frame: FieldFrame
  private s = new Float32Array(N * N)
  private o = new Float32Array(N * N)
  private i = new Float32Array(N * N)
  private x = new Float32Array(N * N)

  constructor(frame: FieldFrame, scalpAt: (dir: T.Vector3) => T.Vector3, skull: Geo[], cortex: Geo[]) {
    this.frame = frame
    const ray = new T.Ray()
    const d = new T.Vector3()
    const missing: number[] = []
    for (let j = 0; j < N; j++)
      for (let k = 0; k < N; k++) {
        const id = j * N + k
        frame.dir(k * STEP - FIELD_HALF, j * STEP - FIELD_HALF, d)
        const rs = scalpAt(d).distanceTo(frame.c)
        this.s[id] = rs
        ray.origin.copy(frame.c)
        ray.direction.copy(d)
        const hits: number[] = []
        for (const g of skull) for (const h of g.boundsTree!.raycast(ray, T.DoubleSide, 0, 200)) hits.push(h.distance)
        const runs = pairSurfaces(hits)
        // Overlapping bones at a suture read as two thin runs: they are one vault.
        const run = runs[0] && ([runs[0][0], runs[0][1]] as [number, number])
        if (run) for (const r of runs.slice(1)) if (r[0] - run[1] < 2.5 && rs - r[1] > 1.5) run[1] = Math.max(run[1], r[1])
        // A run far below the scalp is the skull base or an orbit wall, not the vault under this patch.
        if (!run || rs - run[1] > 20 || run[1] > rs - 0.5) {
          missing.push(id)
          continue
        }
        this.i[id] = run[0]
        this.o[id] = run[1]
        ray.origin.copy(frame.c).addScaledVector(d, run[0] - 0.05)
        ray.direction.copy(d).negate()
        let best = Infinity
        for (const g of cortex) {
          const h = g.boundsTree!.raycastFirst(ray, T.DoubleSide, 0, 40)
          if (h && h.distance < best) best = h.distance
        }
        this.x[id] = isFinite(best) ? run[0] - 0.05 - best : run[0] - 3
      }
    this.fill(missing)
    // The atlas bone is pitted at sutures and ragged at part borders: a living vault is smooth.
    smooth(this.o)
    smooth(this.i)
    for (let id = 0; id < N * N; id++) {
      this.i[id] = Math.min(this.i[id], this.o[id] - 2)
      this.x[id] = Math.min(this.x[id], this.i[id] - 0.05)
    }
  }

  /** Cells without bone take their filled neighbours' soft-tissue, bone and gap thicknesses. */
  private fill(missing: number[]) {
    const open = new Set(missing)
    while (open.size) {
      const done: [number, number, number, number][] = []
      for (const id of open) {
        const k = id % N,
          j = (id - k) / N
        let t = 0,
          b = 0,
          g = 0,
          n = 0
        for (const [a, c] of [
          [k - 1, j],
          [k + 1, j],
          [k, j - 1],
          [k, j + 1],
        ]) {
          const q = c * N + a
          if (a < 0 || c < 0 || a >= N || c >= N || open.has(q)) continue
          t += this.s[q] - this.o[q]
          b += this.o[q] - this.i[q]
          g += this.i[q] - this.x[q]
          n++
        }
        if (n) done.push([id, t / n, b / n, g / n])
      }
      if (!done.length) break
      for (const [id, t, b, g] of done) {
        this.o[id] = this.s[id] - t
        this.i[id] = this.o[id] - b
        this.x[id] = this.i[id] - g
        open.delete(id)
      }
    }
  }

  private at(a: Float32Array, u: number, v: number) {
    const fx = Math.max(0, Math.min(N - 1.001, (u + FIELD_HALF) / STEP)),
      fy = Math.max(0, Math.min(N - 1.001, (v + FIELD_HALF) / STEP))
    const k = Math.floor(fx),
      j = Math.floor(fy),
      dx = fx - k,
      dy = fy - j
    const q = j * N + k
    return a[q] * (1 - dx) * (1 - dy) + a[q + 1] * dx * (1 - dy) + a[q + N] * (1 - dx) * dy + a[q + N + 1] * dx * dy
  }
  scalp = (u: number, v: number) => this.at(this.s, u, v)
  outer = (u: number, v: number) => this.at(this.o, u, v)
  inner = (u: number, v: number) => this.at(this.i, u, v)
  cortex = (u: number, v: number) => this.at(this.x, u, v)
}
