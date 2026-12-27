import { MRI_VOLUME } from '@/data/mriVolume'
import type { P2 } from './slice'
import { clampMni, toPicture, type MriRegion } from './mriVolume'
import { toScan } from './mriPlan'
import type { Lesion } from './mriStroke'

/** A lesion the reader put down by hand: a ball in the brain of the scan, drawn by the same rules as a stroke (mriStroke.ts). */
type V3 = [number, number, number]
const { origin: O, step: H } = MRI_VOLUME
const [MX, MY, MZ] = MRI_VOLUME.size.map((n) => Math.ceil(n / 2))
const G = H * 2
/** The mask's brain channel starts to count as brain here, as in the pictures. */
const BRAIN = 103

/** `at`: in the space of the 3D model, as the section plates give it; r in mm. */
export function ballOnScan(at: V3, r: number, mask: Uint8Array): { lesion: Lesion; region: MriRegion } | null {
  const c = clampMni(toScan(at))
  const q = c.map((v, k) => (v - O[k]) / G)
  const size = [MX, MY, MZ]
  const lo = q.map((v) => Math.max(0, Math.floor(v - r / G))),
    hi = q.map((v, k) => Math.min(size[k] - 1, Math.ceil(v + r / G)))
  const N = MX * MY * MZ
  const list: number[] = []
  let all = 0,
    near = -1,
    least = Infinity
  for (let z = lo[2]; z <= hi[2]; z++)
    for (let y = lo[1]; y <= hi[1]; y++)
      for (let x = lo[0]; x <= hi[0]; x++) {
        const d = Math.hypot(x - q[0], y - q[1], z - q[2]) * G
        const i = (z * MY + y) * MX + x
        const brain = mask[N + i] >= BRAIN
        if (brain && d < least) {
          least = d
          near = i
        }
        if (d > r) continue
        all++
        if (brain) list.push(i)
      }
  // Smaller than a voxel: the nearest one stands for it.
  if (!list.length) {
    if (all || near < 0) return null
    list.push(near)
  }
  return {
    lesion: { list: Uint32Array.from(list), from: 0, to: list.length },
    region: {
      from: 'rough',
      centre: c,
      ml: (((4 / 3) * Math.PI * r ** 3) / 1000) * (all ? list.length / all : 1),
      outline: (id, p) => {
        const axis = { sagittal: 0, coronal: 1, axial: 2 }[id]
        const cut = r * r - (p[axis] - c[axis]) ** 2
        if (cut <= 0) return []
        const [u, v] = toPicture(id, c)
        const w = Math.sqrt(cut) / H
        return [Array.from({ length: 48 }, (_, i): P2 => [u + w * Math.cos((i * Math.PI) / 24), v + w * Math.sin((i * Math.PI) / 24)])]
      },
    },
  }
}
