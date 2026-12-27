import fit from '@/data/mri-fit.json'
import { MRI_VOLUME } from '@/data/mriVolume'
import { chainLoops, marching, smoothLoop, type P2 } from './slice'
import { PLANES, clampMni, loadPacked, type MriRegion } from './mriVolume'

/**
 * A stroke or a corridor of the 3D model, drawn on the MRI. The model is another head: its points are moved by a smooth
 * shift worked out from the centres of the structures both atlases name (pipeline/tools/mri_territories.py).
 */
type V3 = [number, number, number]
const [NX, NY, NZ] = MRI_VOLUME.size
const { origin: O, step: H } = MRI_VOLUME
/** The territories are kept at every second voxel. */
const FX = Math.ceil(NX / 2),
  FY = Math.ceil(NY / 2),
  FZ = Math.ceil(NZ / 2)

/** Mean distance between a structure of the model and of the scan after the shift, mm (each one left out in turn). */
export const FIT_MM = fit.after

export function toScan(p: readonly [number, number, number]): V3 {
  const s2 = 2 * fit.width ** 2
  let w = 0,
    x = 0,
    y = 0,
    z = 0
  for (const [a, b, c, dx, dy, dz] of fit.pairs) {
    const k = Math.exp(-((p[0] - a) ** 2 + (p[1] - b) ** 2 + (p[2] - c) ** 2) / s2) + 1e-9
    w += k
    x += k * dx
    y += k * dy
    z += k * dz
  }
  return [p[0] + x / w, p[1] + y / w, p[2] + z / w]
}

export const loadFed = () => loadPacked('fed', FX * FY * FZ * 2)

const SLICES = 0x7fff
/** Voxels and their coordinates summed up to each slice number: any clot's volume is a difference of two rows. */
let sums: { of: Uint8Array; rows: Float64Array } | null = null
function sumsOf(fed: Uint8Array) {
  if (sums?.of === fed) return sums.rows
  const n = FX * FY * FZ
  const rows = new Float64Array((SLICES + 1) * 4)
  for (let z = 0, i = 0; z < FZ; z++)
    for (let y = 0; y < FY; y++)
      for (let x = 0; x < FX; x++, i++) {
        const v = fed[i] | (fed[n + i] << 8)
        if (!v || v > SLICES) continue
        rows[v * 4]++
        rows[v * 4 + 1] += x
        rows[v * 4 + 2] += y
        rows[v * 4 + 3] += z
      }
  for (let i = 4; i < rows.length; i++) rows[i] += rows[i - 4]
  sums = { of: fed, rows }
  return rows
}

/** Everything fed through a clot, as an area of the scan. `from`: the clot's range of slice numbers. */
export function lostOnScan(fed: Uint8Array, first: number, last: number): MriRegion | null {
  const n = FX * FY * FZ
  const dead = (i: number) => {
    const v = fed[i] | (fed[n + i] << 8)
    return v >= first && v <= last
  }
  const sum = sumsOf(fed)
  const upTo = (k: number, n: number) => sum[Math.min(n, SLICES) * 4 + k] - sum[(first - 1) * 4 + k]
  const count = upTo(0, last)
  if (!count) return null
  /**
   * Where the planes open: the voxel nearest to the mean, as the mean of a curved area can lie outside it. A territory in two
   * parts has its mean in the gap between them, where the planes would show next to nothing; then the voxel with the fullest planes.
   */
  const middle = () => {
    const c = [1, 2, 3].map((k) => upTo(k, last) / count)
    const layers = [new Uint32Array(FX), new Uint32Array(FY), new Uint32Array(FZ)]
    let best = Infinity,
      q = [0, 0, 0]
    for (let z = 0, i = 0; z < FZ; z++)
      for (let y = 0; y < FY; y++)
        for (let x = 0; x < FX; x++, i++)
          if (dead(i)) {
            layers[0][x]++
            layers[1][y]++
            layers[2][z]++
            const d = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2
            if (d < best) {
              best = d
              q = [x, y, z]
            }
          }
    // Of the three planes the emptiest one, against the fullest layer the territory has in that direction.
    const top = layers.map((l) => l.reduce((a, b) => Math.max(a, b), 1))
    const full = (x: number, y: number, z: number) => Math.min(layers[0][x] / top[0], layers[1][y] / top[1], layers[2][z] / top[2])
    let most = full(q[0], q[1], q[2])
    if (most < 0.4)
      for (let z = 0, i = 0; z < FZ; z++)
        for (let y = 0; y < FY; y++)
          for (let x = 0; x < FX; x++, i++)
            if (dead(i) && full(x, y, z) > most) {
              most = full(x, y, z)
              q = [x, y, z]
            }
    return q.map((v, i) => O[i] + v * H * 2) as V3
  }
  let centre: V3 | null = null
  const vox = (v: number, i: number, max: number) => Math.max(0, Math.min(max - 1, Math.round((v - O[i]) / (H * 2))))
  return {
    from: 'rough',
    // Only asked for once, to place the planes; the rest must keep up with the slider.
    get centre() {
      return (centre ??= middle())
    },
    ml: (count * (H * 2) ** 3) / 1000,
    outline: (id, p) => {
      // The plane at the territory's own grain, scaled up to the picture afterwards.
      const at = [vox(p[0], 0, FX), vox(p[1], 1, FY), vox(p[2], 2, FZ)]
      const w = id === 'sagittal' ? FY : FX,
        h = id === 'axial' ? FY : FZ
      const m = new Uint8Array(w * h)
      let any = false
      for (let j = 0, k = 0; j < h; j++)
        for (let i = 0; i < w; i++, k++) {
          const u = w - 1 - i,
            v = h - 1 - j
          const cell = id === 'axial' ? (at[2] * FY + v) * FX + u : id === 'coronal' ? (v * FY + at[1]) * FX + u : (v * FY + u) * FX + at[0]
          if (dead(cell)) any = !!(m[k] = 1)
        }
      if (!any) return []
      // Voxel k of the small grid sits on voxel 2k of the scan; both pictures run from the far end.
      const { w: W, h: Hh } = PLANES[id]
      const loops = chainLoops(marching(m, w, h, 0, 0, 1), 0.25)
        .filter((l) => l.length > 14) // specks of a few voxels say nothing
        .map((l) => smoothLoop(l, 3))
      return loops.map((l) => l.map(([x, y]): P2 => [W - 0.5 - 2 * (w - 0.5 - x), Hh - 0.5 - 2 * (h - 0.5 - y)]))
    },
  }
}

export interface ScanLine {
  entry: V3
  target: V3
  length: number
}
/** A corridor on the scan: it ends in the chosen structure as the scan has it, and starts where the line meets this brain. */
export function lineOnScan(
  path: { entry: readonly [number, number, number]; target: readonly [number, number, number] },
  region: MriRegion | null,
  labels: Uint8Array,
): ScanLine | null {
  const from = toScan(path.entry)
  // A target from an atlas drawn in MNI space is where it should be already.
  let target = clampMni(region?.from === 'mni' ? ([...path.target] as V3) : toScan(path.target))
  if (region?.nearest) target = region.nearest(target)
  const d = from.map((v, i) => v - target[i])
  const len = Math.hypot(...d)
  if (len < 1) return null
  const dir = d.map((v) => v / len) as V3
  const at = (mm: number) => target.map((v, i) => v + dir[i] * mm) as V3
  const brain = (mm: number) => {
    const v = at(mm).map((x, i) => Math.round((x - O[i]) / H))
    return v.every((x, i) => x >= 0 && x < MRI_VOLUME.size[i]) && labels[(v[2] * NY + v[1]) * NX + v[0]] > 0
  }
  let out = 160
  while (out > 1 && !(brain(out) && brain(out - 1) && brain(out - 2))) out -= 0.25
  return out > 1 ? { entry: at(out), target, length: out } : null
}
export const alongScan = (l: ScanLine, share: number) => l.entry.map((v, i) => v + (l.target[i] - v) * share) as V3
