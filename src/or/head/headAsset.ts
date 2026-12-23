import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { Scalp } from '../scalp'

/**
 * The patient's head (RL-B B-2, B-3): the CC0 MakeHuman base mesh fitted onto the atlas skull by `pipeline/tools/head_fit.py`, ambient
 * occlusion baked by `head_ao.mjs`. Stored in scene millimetres: quantised uint16 positions over the box, a uint32 index and two RGBA8
 * per-vertex masks — A: hair depth (0.5 = the hairline), eyebrows, lips, T-zone oil; B: redness, beard shadow, lash line, ambient occlusion.
 */
export interface TissueDepth {
  /** T-Table landmark code, `_l` / `_r` for the two sides. */
  id: string
  bone: [number, number, number]
  skin: [number, number, number] | null
  mm: number | null
  /** Depth before RL-B3. */
  beforeMm: number | null
  mean: number
  sd: number
  /** False: measured only (the vault keeps its place for the operative field). */
  fitted: boolean
}
export interface HeadMeta {
  vertices: number
  triangles: number
  boxMin: [number, number, number]
  boxMax: [number, number, number]
  layout: Record<'position' | 'index' | 'maskA' | 'maskB', [number, number]>
  centre: [number, number, number]
  vaultMm: number
  /** Skin landmarks (scene mm) and the bony ones under `bone`. */
  landmarks: Record<string, [number, number, number]> & { bone: Record<string, [number, number, number]> }
  /** Soft-tissue depths at the 2023 T-Table landmarks (head-b3 only). */
  tissue?: TissueDepth[]
}
export interface HeadAsset {
  geometry: T.BufferGeometry
  meta: HeadMeta
}

const base = () => `${import.meta.env.BASE_URL ?? '/'}or/head/`
/** RL-B3: sourced facial depths, closed lips, neck over the veins (`pipeline/tools/head_refit.py`); `head` is the RL-B2 mesh it starts from. */
const FILE = 'head-b3'
let pending: Promise<HeadAsset | null> | null = null
let loaded: HeadAsset | null = null

/** Starts (once) and returns the head download; resolves null when the files are missing (the procedural scalp is used then). */
export function preloadHead(): Promise<HeadAsset | null> {
  if (!pending)
    pending = (async () => {
      try {
        const [meta, bin] = await Promise.all([
          fetch(base() + FILE + '.json').then((r) => (r.ok ? (r.json() as Promise<HeadMeta>) : Promise.reject(new Error(`head json ${r.status}`)))),
          fetch(base() + FILE + '.bin').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`head bin ${r.status}`)))),
        ])
        loaded = { geometry: decode(meta, bin), meta }
        return loaded
      } catch (e) {
        console.warn('[head] patient head unavailable, the procedural scalp stands in:', (e as Error).message)
        return null
      }
    })()
  return pending
}
/** The head if it has finished loading (the operating room opens synchronously). */
export const headIfLoaded = () => loaded

/** The painted hair mask ends within one triangle: averaged over the neighbours a few times, the hairline thins out over 1-2 cm instead. */
function softHairline(mask: Uint8Array, index: ArrayLike<number>) {
  const n = mask.length / 4
  let v = Float32Array.from({ length: n }, (_, i) => mask[i * 4])
  for (let pass = 0; pass < 4; pass++) {
    const sum = v.slice()
    const count = new Float32Array(n).fill(1)
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i],
        b = index[i + 1],
        c = index[i + 2]
      sum[a] += v[b] + v[c]
      sum[b] += v[a] + v[c]
      sum[c] += v[a] + v[b]
      count[a] += 2
      count[b] += 2
      count[c] += 2
    }
    v = sum.map((x, i) => x / count[i])
  }
  for (let i = 0; i < n; i++) mask[i * 4] = Math.round(v[i])
  return mask
}

function decode(meta: HeadMeta, bin: ArrayBuffer) {
  const at = (k: keyof HeadMeta['layout']) => meta.layout[k]
  const q = new Uint16Array(bin, at('position')[0], at('position')[1] / 2)
  const pos = new Float32Array(q.length)
  const lo = meta.boxMin,
    hi = meta.boxMax
  for (let i = 0; i < q.length; i++) {
    const k = i % 3
    pos[i] = lo[k] + (q[i] / 65535) * (hi[k] - lo[k])
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setIndex(new T.BufferAttribute(new Uint32Array(bin, at('index')[0], at('index')[1] / 4), 1))
  g.setAttribute('maskA', new T.BufferAttribute(softHairline(new Uint8Array(bin, at('maskA')[0], at('maskA')[1]).slice(), g.index!.array), 4, true))
  g.setAttribute('maskB', new T.BufferAttribute(new Uint8Array(bin, at('maskB')[0], at('maskB')[1]), 4, true))
  g.computeVertexNormals()
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

/**
 * The `Scalp` contract over the real head: `surfaceAt(dir)` is the outermost skin point along `dir` from the head centre, read from a
 * 2° radial grid ray-cast once against the mesh (so HeadLayers, the pins, presets and the EVD keep working unchanged).
 */
export function headScalp(asset: HeadAsset, skull: T.BufferGeometry[]): Scalp {
  const geometry = asset.geometry.clone()
  const box = new T.Box3()
  for (const g of skull) {
    g.computeBoundingBox()
    box.union(g.boundingBox!)
  }
  const size = box.getSize(new T.Vector3())
  // Same head centre as scalp.ts (and head_fit.py).
  const centre = new T.Vector3((box.min.x + box.max.x) / 2, box.min.y + size.y * 0.62, box.min.z + size.z * 0.5)
  const bvh = new MeshBVH(geometry)
  const nT = 180,
    nP = 90
  const R = new Float32Array(nP * nT)
  const ray = new T.Ray()
  const far = 400
  for (let j = 0; j < nP; j++)
    for (let k = 0; k < nT; k++) {
      const phi = ((j + 0.5) / nP) * Math.PI,
        th = ((k + 0.5) / nT) * Math.PI * 2
      const d = new T.Vector3(Math.sin(phi) * Math.sin(th), Math.cos(phi), Math.sin(phi) * Math.cos(th))
      // From outside inwards: the first hit is the outermost skin.
      ray.origin.copy(centre).addScaledVector(d, far)
      ray.direction.copy(d).negate()
      const hit = bvh.raycastFirst(ray, T.DoubleSide)
      R[j * nT + k] = hit ? far - hit.distance : 0
    }
  // Directions that miss (below the cut of the neck): nearest row above.
  for (let j = 1; j < nP; j++) for (let k = 0; k < nT; k++) if (!R[j * nT + k]) R[j * nT + k] = R[(j - 1) * nT + k]
  const surfaceAt = (dir: T.Vector3) => {
    const u = dir.clone().normalize()
    const phi = Math.acos(Math.max(-1, Math.min(1, u.y)))
    let th = Math.atan2(u.x, u.z)
    if (th < 0) th += Math.PI * 2
    const jf = Math.max(0, Math.min(nP - 1.001, (phi / Math.PI) * nP - 0.5))
    const kf = (th / (Math.PI * 2)) * nT - 0.5
    const j0 = Math.floor(jf),
      k0 = Math.floor(kf),
      fj = jf - j0,
      fk = kf - k0
    const v = (j: number, k: number) => R[Math.min(nP - 1, j) * nT + (((k % nT) + nT) % nT)]
    const r = v(j0, k0) * (1 - fj) * (1 - fk) + v(j0 + 1, k0) * fj * (1 - fk) + v(j0, k0 + 1) * (1 - fj) * fk + v(j0 + 1, k0 + 1) * fj * fk
    return u.multiplyScalar(r).add(centre)
  }
  ;(geometry as T.BufferGeometry & { boundsTree?: MeshBVH }).boundsTree = bvh
  return { geometry, centre, surfaceAt, chinY: box.min.y, vertexY: box.max.y, box, thickness: asset.meta.vaultMm }
}
