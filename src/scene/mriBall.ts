import { MRI_VOLUME } from '@/data/mriVolume'
import type { P2 } from './slice'
import { clampMni, toPicture, type MriRegion } from './mriVolume'
import type { Lesion } from './mriStroke'

/** A lesion the reader put down by hand: a ball in the brain of the scan, drawn by the same rules as a stroke (mriStroke.ts). */
type V3 = [number, number, number]
const { origin: O, step: H } = MRI_VOLUME
const [MX, MY, MZ] = MRI_VOLUME.size.map((n) => Math.ceil(n / 2))
const G = H * 2
/** The mask's brain channel starts to count as brain here, as in the pictures. */
const BRAIN = 103

/** `at`: on the scan (plateOnScan.ts); r in mm. */
export function ballOnScan(at: V3, r: number, mask: Uint8Array): { lesion: Lesion; region: MriRegion } | null {
  const c = clampMni(at)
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

export interface Ball {
  at: V3
  r: number
}
/** Lesions that touch are one infarct: one border, one scar, one age. */
export interface BallGroup {
  members: number[]
  lesion: Lesion
  ml: number
}

/** Every lesion put down by hand: its own border (null outside the brain), and the infarcts they make up together. */
export function ballsOnScan(balls: readonly Ball[], mask: Uint8Array): { regions: (MriRegion | null)[]; groups: BallGroup[] } {
  const made = balls.map((b) => ballOnScan(b.at, b.r, mask))
  const near = (i: number, j: number) => {
    const a = made[i]!.region.centre,
      b = made[j]!.region.centre
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= balls[i].r + balls[j].r
  }
  const groups: BallGroup[] = []
  const seen = new Set<number>()
  made.forEach((m, i) => {
    if (!m || seen.has(i)) return
    seen.add(i)
    const members = [i]
    for (const k of members)
      made.forEach((n, j) => {
        if (n && !seen.has(j) && near(k, j)) {
          seen.add(j)
          members.push(j)
        }
      })
    if (members.length === 1) return groups.push({ members, lesion: m.lesion, ml: m.region.ml! })
    // A voxel of the mask is 1 mm³; what two lesions share counts once.
    const list = Uint32Array.from(new Set(members.flatMap((k) => [...made[k]!.lesion.list])))
    groups.push({ members: members.sort((a, b) => a - b), lesion: { list, from: 0, to: list.length }, ml: (list.length * G ** 3) / 1000 })
  })
  return { regions: made.map((m) => m?.region ?? null), groups }
}
