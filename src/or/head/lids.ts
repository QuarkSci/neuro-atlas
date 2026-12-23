import * as T from 'three'
import type { MeshBVH } from 'three-mesh-bvh'

/**
 * The closed eyelids (RL-B3). The base mesh keeps an open slit between the lids that leads into the empty eye socket, where the atlas'
 * ophthalmic vessels run: seen from the front a few pixels of them showed. The slit is found by rays from the front and closed by a narrow
 * strip inside the thickness of the lids; its upper margin also gives the roots of the lashes.
 */
export interface LidPoint {
  x: number
  y: number
  /** Front of the lid margins at this column. */
  z: number
}
const Y0 = -58,
  Y1 = -42,
  DY = 0.2

export function lidSlit(geometry: T.BufferGeometry, side: 1 | -1): LidPoint[] {
  const bvh = (geometry as T.BufferGeometry & { boundsTree?: MeshBVH }).boundsTree
  if (!bvh) return []
  const ray = new T.Ray(new T.Vector3(), new T.Vector3(0, 0, -1))
  const out: LidPoint[] = []
  for (let a = 18; a <= 52; a += 0.4) {
    const z: number[] = []
    for (let y = Y0; y <= Y1; y += DY) {
      ray.origin.set(side * a, y, 150)
      const h = bvh.raycastFirst(ray, T.DoubleSide)
      z.push(h ? 150 - h.distance : -99)
    }
    // The slit: a run of rays that fall far behind the skin just above and just below.
    let best = -1,
      depth = 1.2,
      rim = 0
    const reach = Math.round(1.6 / DY)
    for (let k = reach; k < z.length - reach; k++) {
      const lo = Math.max(...z.slice(k - reach, k)),
        hi = Math.max(...z.slice(k + 1, k + reach + 1))
      const d = Math.min(lo, hi) - z[k]
      if (d > depth) ((depth = d), (best = k), (rim = Math.min(lo, hi)))
    }
    if (best >= 0) out.push({ x: side * a, y: Y0 + best * DY, z: rim })
  }
  // A column whose slit is thinner than the ray spacing is missed: the line is smooth, so its neighbours tell where it is.
  const full: LidPoint[] = []
  for (const p of out) {
    const q = full[full.length - 1]
    if (q) {
      const n = Math.round(Math.abs(p.x - q.x) / 0.4)
      for (let k = 1; k < n; k++) full.push({ x: q.x + ((p.x - q.x) * k) / n, y: q.y + ((p.y - q.y) * k) / n, z: q.z + ((p.z - q.z) * k) / n })
    }
    full.push(p)
  }
  return full.map((p, i) => {
    const near = full.slice(Math.max(0, i - 3), i + 4)
    return { x: p.x, y: near.reduce((s, q) => s + q.y, 0) / near.length, z: near.reduce((s, q) => s + q.z, 0) / near.length }
  })
}

/** The strip that closes the slit: 5 mm high, 1.6 mm behind the front of the lid margins, a little longer than the slit. */
export function lidStrip(line: LidPoint[]) {
  const g = new T.BufferGeometry()
  if (line.length < 2) return g
  const a = line[0],
    b = line[line.length - 1]
  const s = Math.sign(b.x - a.x)
  const pts = [{ ...a, x: a.x - s * 2.5, z: a.z - 1.5 }, ...line, { ...b, x: b.x + s * 2.5, z: b.z - 2.5 }]
  const pos: number[] = [],
    idx: number[] = []
  pts.forEach((p, i) => {
    for (const [dy, dz] of [
      [-2.5, -2.4],
      [0, -1.4],
      [2.5, -2.4],
    ])
      pos.push(p.x, p.y + dy, p.z + dz)
    if (i) for (const k of [0, 1]) idx.push((i - 1) * 3 + k, i * 3 + k, (i - 1) * 3 + k + 1, (i - 1) * 3 + k + 1, i * 3 + k, i * 3 + k + 1)
  })
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
