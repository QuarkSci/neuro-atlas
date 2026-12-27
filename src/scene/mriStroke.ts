import { MRI_VOLUME } from '@/data/mriVolume'
import type { Look, StrokeKind } from '@/data/strokeMri'
import { PLANES, loadPacked, type PlaneId } from './mriVolume'

/**
 * A stroke painted into the average MRI. DWI, ADC and FLAIR of the healthy head are worked out from its T2 scan (how much of
 * each voxel is fluid, grey or white matter); inside the territory the signal is then changed as strokeMri.ts says.
 */
type V3 = [number, number, number]
const [NX, NY, NZ] = MRI_VOLUME.size
const { origin: O, step: H } = MRI_VOLUME
const MX = Math.ceil(NX / 2),
  MY = Math.ceil(NY / 2),
  MZ = Math.ceil(NZ / 2)
const N = MX * MY * MZ

export const loadMask = () => loadPacked('mask', N * 2)

/** Part of the infarct at 1 mm: how much of each voxel belongs to it, blurred. */
interface Box {
  lo: V3
  n: V3
  v: Uint8Array
}
/** A territory is a run of the ordered list; only the few layers around the plane on screen are ever built from it. */
export interface Lesion {
  list: Uint32Array
  from: number
  to: number
}

/** Running mean over 2r + 1 voxels along each axis; up and back whole rows are summed at once, in the order they lie in memory. */
function blur(from: Uint8Array, [w, h, d]: V3, r: number) {
  const k = 1 / (2 * r + 1)
  const size = from.length
  let a: Uint8Array = from,
    b = new Uint8Array(size)
  for (let row = 0; row < size; row += w) {
    let sum = 0
    for (let q = 0; q < r; q++) sum += a[row + q]
    for (let q = 0; q < w; q++) {
      if (q + r < w) sum += a[row + q + r]
      if (q - r - 1 >= 0) sum -= a[row + q - r - 1]
      b[row + q] = sum * k + 0.5
    }
  }
  // Rows of w: along y a block is one layer, along z the whole box.
  for (const [s, n] of [
    [w, h],
    [w * h, d],
  ]) {
    a = b
    b = new Uint8Array(size)
    const sum = new Int32Array(w)
    for (let block = 0; block < size; block += s * n)
      for (let row = block; row < block + s; row += w) {
        for (let i = 0; i < w; i++) {
          let v = 0
          for (let q = 0; q < r; q++) v += a[row + q * s + i]
          sum[i] = v
        }
        for (let q = 0; q < n; q++) {
          const at = row + q * s
          const into = q + r < n ? at + r * s : -1,
            out = q - r - 1 >= 0 ? at - (r + 1) * s : -1
          if (into >= 0 && out >= 0) for (let i = 0; i < w; i++) b[at + i] = (sum[i] += a[into + i] - a[out + i]) * k + 0.5
          else
            for (let i = 0; i < w; i++) {
              if (into >= 0) sum[i] += a[into + i]
              if (out >= 0) sum[i] -= a[out + i]
              b[at + i] = sum[i] * k + 0.5
            }
        }
      }
  }
  return b
}

/** The same over three voxels, run straight through memory: this one has to keep up with a slider. `light`: the middle one counts twice. The box's empty margin takes care of the ends. */
function soften(from: Uint8Array, [w, h]: V3, light = false) {
  let a = from
  for (const s of [1, w, w * h]) {
    const b = new Uint8Array(a.length)
    if (light) for (let i = s, end = a.length - s; i < end; i++) b[i] = (a[i - s] + 2 * a[i] + a[i + s] + 2) >> 2
    else for (let i = s, end = a.length - s; i < end; i++) b[i] = ((a[i - s] + a[i] + a[i + s]) * 21846) >> 16
    a = b
  }
  return a
}

/** Voxels in the order of their slice number, so that any clot's territory is one run of the list. */
let order: { of: Uint8Array; start: Uint32Array; list: Uint32Array } | null = null
function orderOf(fed: Uint8Array) {
  if (order?.of === fed) return order
  const start = new Uint32Array(0x10001)
  const slice = (i: number) => fed[i] | (fed[N + i] << 8)
  for (let i = 0; i < N; i++) start[slice(i) + 1]++
  start[1] = 0 // number 0: fed by nothing
  for (let v = 1; v <= 0x10000; v++) start[v] += start[v - 1]
  const list = new Uint32Array(start[0x10000])
  const next = start.slice()
  for (let i = 0; i < N; i++) {
    const v = slice(i)
    if (v) list[next[v]++] = i
  }
  return (order = { of: fed, start, list })
}

export function lesionOf(fed: Uint8Array, first: number, last: number): Lesion | null {
  const { start, list } = orderOf(fed)
  const from = start[first],
    to = start[last + 1]
  return from === to ? null : { list, from, to }
}

/** The infarct around layer `at` of an axis, `reach` layers further on both sides than the picture itself needs. */
function slab({ list, from, to }: Lesion, axis: number, at: number, reach: number): Box | null {
  const lo: V3 = [MX, MY, MZ],
    hi: V3 = [-1, -1, -1]
  const a = at - reach,
    b = at + 1 + reach
  const near: number[] = []
  for (let q = from; q < to; q++) {
    const i = list[q]
    const r = (i / MX) | 0
    const z = (r / MY) | 0
    const c = axis === 2 ? z : axis === 1 ? r - z * MY : i - r * MX
    if (c < a || c > b) continue
    const x = i - r * MX,
      y = r - z * MY
    near.push(x, y, z)
    if (x < lo[0]) lo[0] = x
    if (x > hi[0]) hi[0] = x
    if (y < lo[1]) lo[1] = y
    if (y > hi[1]) hi[1] = y
    if (z < lo[2]) lo[2] = z
    if (z > hi[2]) hi[2] = z
  }
  if (!near.length) return null
  for (let k = 0; k < 3; k++) {
    lo[k] = k === axis ? a : lo[k] - 3
    hi[k] = k === axis ? b : hi[k] + 3
  }
  const n: V3 = [hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1]
  const v = new Uint8Array(n[0] * n[1] * n[2])
  for (let q = 0; q < near.length; q += 3) v[((near[q + 2] - lo[2]) * n[1] + near[q + 1] - lo[1]) * n[0] + near[q] - lo[0]] = 255
  return { lo, n, v }
}
const edgeAt = (l: Lesion, axis: number, at: number, small: boolean) => {
  const b = slab(l, axis, at, 1)
  return b && { raw: b, soft: { ...b, v: soften(b.v, b.n) }, light: small ? { ...b, v: soften(b.v, b.n, true) } : null }
}
/** How far inside the infarct a voxel lies. The wide kernel leaves about 5 mm of scar around the hollow, the narrow one about 2 mm. */
const coreAt = (l: Lesion, axis: number, at: number, narrow: boolean) => {
  const b = slab(l, axis, at, 5)
  return b && { ...b, v: narrow ? blur(blur(b.v, b.n, 1), b.n, 1) : blur(blur(b.v, b.n, 3), b.n, 2) }
}

/** How much an infarct counts as a small one (1 up to 3 ml, 0 from 8 ml; a voxel is 1 mm³) and as a mere speck. */
const sizeOf = (l: Lesion) => {
  const n = l.to - l.from
  return { small: 1 - step(3000, 8000, n), speck: 1 - step(150, 400, n) }
}

/**
 * The whole infarct for the cut faces of the 3D model, where any plane may cross it: the blurred volumes `cutOf` reads slice by
 * slice, four to a voxel. Fourth: the wide core, or the bare voxels of a speck; an infarct never needs both.
 */
export interface Infarct {
  lo: V3
  n: V3
  rgba: Uint8Array
  small: number
  speck: number
  /** The cores are only worked out once there is a hollow to draw. */
  cored: boolean
  /** The cores are still those of the infarct before it. */
  stale: boolean
}
/**
 * `before`: take the cores over from this one, for a clot on the move. They take most of the time, change little from step to
 * step and only count inside the new border. Only between large infarcts; a small one is quick anyway.
 */
export function infarctOf(lesion: Lesion, cored: boolean, before: Infarct | null = null): Infarct {
  const lo: V3 = [MX, MY, MZ],
    hi: V3 = [-1, -1, -1]
  const { list, from, to } = lesion
  for (let q = from; q < to; q++) {
    const i = list[q]
    const r = (i / MX) | 0
    const z = (r / MY) | 0
    const at = [i - r * MX, r - z * MY, z]
    for (let k = 0; k < 3; k++) {
      if (at[k] < lo[k]) lo[k] = at[k]
      if (at[k] > hi[k]) hi[k] = at[k]
    }
  }
  const n = lo.map((v, k) => hi[k] - v + 7) as V3
  for (let k = 0; k < 3; k++) lo[k] -= 3
  const raw = new Uint8Array(n[0] * n[1] * n[2])
  for (let q = from; q < to; q++) {
    const i = list[q]
    const r = (i / MX) | 0
    const z = (r / MY) | 0
    raw[((z - lo[2]) * n[1] + r - z * MY - lo[1]) * n[0] + i - r * MX - lo[0]] = 255
  }
  const { small, speck } = sizeOf(lesion)
  const soft = soften(raw, n)
  const light = small > 0 ? soften(raw, n, true) : null
  const stale = cored && !!before?.cored && small < 1 && before.small < 1
  const thin = cored && !stale && small > 0 ? blur(blur(raw, n, 1), n, 1) : null
  const last = speck > 0 ? raw : cored && !stale && small < 1 ? blur(blur(raw, n, 3), n, 2) : null
  const rgba = new Uint8Array(raw.length * 4)
  for (let i = 0, o = 0; i < raw.length; i++, o += 4) {
    rgba[o] = soft[i]
    if (light) rgba[o + 1] = light[i]
    if (thin) rgba[o + 2] = thin[i]
    if (last) rgba[o + 3] = last[i]
  }
  if (stale) {
    const { lo: l0, n: n0, rgba: old } = before!
    const x0 = Math.max(lo[0], l0[0]),
      x1 = Math.min(lo[0] + n[0], l0[0] + n0[0])
    for (let z = Math.max(lo[2], l0[2]); z < Math.min(lo[2] + n[2], l0[2] + n0[2]); z++)
      for (let y = Math.max(lo[1], l0[1]); y < Math.min(lo[1] + n[1], l0[1] + n0[1]); y++) {
        let o = (((z - lo[2]) * n[1] + y - lo[1]) * n[0] + x0 - lo[0]) * 4,
          i = (((z - l0[2]) * n0[1] + y - l0[1]) * n0[0] + x0 - l0[0]) * 4
        for (let x = x0; x < x1; x++, o += 4, i += 4) {
          rgba[o + 2] = old[i + 2]
          rgba[o + 3] = old[i + 3]
        }
      }
  }
  return { lo, n, rgba, small, speck, cored, stale }
}

const step = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** Healthy tissue and fluid of each sequence, black to white. ADC white is 2.1 × 10⁻³ mm²/s. */
const TISSUE: Record<'dwi' | 'adc' | 'flair', [white: number, grey: number, fluid: number]> = { dwi: [0.3, 0.37, 0.03], adc: [0.37, 0.39, 1], flair: [0.36, 0.46, 0.05] }

/** For each brightness of the base scan: the tissue part of the picture, and the share of fluid. */
const tables = new Map<StrokeKind, { solid: Float32Array; fluid: Float32Array; wet: number }>()
export function tableOf(kind: StrokeKind) {
  let t = tables.get(kind)
  if (t) return t
  const base = kind === 't1' ? 't1' : 't2'
  const [grey, white, water] = MRI_VOLUME.means[base]
  t = { solid: new Float32Array(256), fluid: new Float32Array(256), wet: kind === 't1' || kind === 't2' ? water : TISSUE[kind][2] }
  for (let i = 0; i < 256; i++) {
    const v = i / 255
    t.fluid[i] = base === 't2' ? step(grey + 0.06, water - 0.04, v) : 1 - step(water + 0.05, grey - 0.12, v)
    if (kind === 't1' || kind === 't2') t.solid[i] = v
    else {
      const [w, g] = TISSUE[kind]
      const s = Math.max(0, Math.min(1, (v - white) / (grey - white)))
      t.solid[i] = (w + (g - w) * s) * Math.min(1, v / (white * 0.8))
    }
  }
  tables.set(kind, t)
  return t
}

/** Outside the brain a diffusion scan is almost empty and an ADC map is blank. */
export const outsideOf = (kind: StrokeKind) => (kind === 'adc' ? 0 : kind === 'dwi' ? 0.3 : 0.85)

/** Which voxel each pixel of a plane shows: first one, and the steps right and down. */
function walk(id: PlaneId, p: V3) {
  const vox = (a: number) => Math.max(0, Math.min(MRI_VOLUME.size[a] - 1, Math.round((p[a] - O[a]) / H)))
  const x = id === 'sagittal' ? vox(0) : NX - 1,
    y = id === 'coronal' ? vox(1) : NY - 1,
    z = id === 'axial' ? vox(2) : NZ - 1
  return { x, y, z, right: id === 'sagittal' ? 1 : 0, down: id === 'axial' ? 1 : 2 }
}

/** One infarct of a picture with its own look: a scan can hold a fresh one among old ones. */
export interface Aged {
  lesion: Lesion
  look: Look
}
/** What every sequence of a plane has in common: the infarct's share of each pixel, its hollow core, and the brain's rim. */
interface Cut {
  share: Float32Array
  hollow: Float32Array | null
  brain: Float32Array
}
/** Three planes of each infarct on screen are kept; `room` grows with their number. */
let cuts: { key: string; lesion: Lesion | null; mask: Uint8Array; cut: Cut }[] = []
function cutOf(mask: Uint8Array, lesion: Lesion | null, old: boolean, id: PlaneId, p: V3, room = 3): Cut {
  const w0 = walk(id, p)
  const key = `${id}${id === 'axial' ? w0.z : id === 'coronal' ? w0.y : w0.x}${old}`
  const kept = cuts.find((c) => c.key === key && c.lesion === lesion && c.mask === mask)
  if (kept) return kept.cut
  const { w, h } = PLANES[id]
  const share = new Float32Array(w * h),
    hollow = old ? new Float32Array(w * h) : null,
    brain = new Float32Array(w * h)
  const axis = id === 'axial' ? 2 : id === 'coronal' ? 1 : 0
  const layer = (id === 'axial' ? w0.z : id === 'coronal' ? w0.y : w0.x) >> 1
  // The soft border wipes out an infarct only one or two mm wide, so a small one
  // gets a lighter border, and a mere speck counts by its bare voxels. Its scar is thin, for within the wide one it could never hollow out.
  const { small, speck } = lesion ? sizeOf(lesion) : { small: 0, speck: 0 }
  const edge = lesion && edgeAt(lesion, axis, layer, small > 0)
  const wideCore = lesion && old && small < 1 ? coreAt(lesion, axis, layer, false) : null
  const thinCore = lesion && old && small > 0 ? coreAt(lesion, axis, layer, true) : null
  /** Odd voxels lie between two of the 1 mm grid: the mean of the eight around. */
  const mean = (a: Uint8Array, q: number, dx: number, dy: number, dz: number) =>
    (a[q] + a[q + dx] + a[q + dy] + a[q + dx + dy] + a[q + dz] + a[q + dx + dz] + a[q + dy + dz] + a[q + dx + dy + dz]) / 8
  const inBox = ({ lo, n, v }: Box, x: number, y: number, z: number) => {
    const ax = (x >> 1) - lo[0],
      ay = (y >> 1) - lo[1],
      az = (z >> 1) - lo[2]
    if (ax < 0 || ay < 0 || az < 0 || ax >= n[0] - 1 || ay >= n[1] - 1 || az >= n[2] - 1) return 0
    return mean(v, (az * n[1] + ay) * n[0] + ax, x & 1, (y & 1) * n[0], (z & 1) * n[0] * n[1])
  }
  for (let j = 0, o = 0; j < h; j++)
    for (let i = 0; i < w; i++, o++) {
      const x = w0.right === 0 ? w0.x - i : w0.x
      const y = w0.right === 1 ? w0.y - i : w0.down === 1 ? w0.y - j : w0.y
      const z = w0.down === 2 ? w0.z - j : w0.z
      const X = x >> 1,
        Y = y >> 1,
        Z = z >> 1
      const m = N + (Z * MY + Y) * MX + X
      // Two to three mm of fluid around the brain belong to the picture; beyond it fades out.
      const r = mask[m]
      brain[o] = r >= 120 ? 1 : r < 80 ? 0 : Math.max(0, Math.min(1, (mean(mask, m, x & 1, (y & 1) * MX, (z & 1) * MX * MY) - 99) / 7))
      if (!edge) continue
      share[o] = step(64, 191, inBox(edge.soft, x, y, z))
      if (edge.light && share[o] < 1) share[o] = Math.max(share[o], small * step(38, 140, inBox(edge.light, x, y, z)), speck && (speck * inBox(edge.raw, x, y, z)) / 255)
      if (!hollow || !share[o]) continue
      const deep = (b: Box | null) => (b ? step(199, 255, inBox(b, x, y, z)) : 0)
      hollow[o] = share[o] * (small * deep(thinCore) + (1 - small) * deep(wideCore))
    }
  const cut = { share, hollow, brain }
  cuts = [{ key, lesion, mask, cut }, ...cuts].slice(0, room)
  return cut
}

/** One plane of a sequence with the infarct in it. */
export function drawStroke(cv: HTMLCanvasElement, base: Uint8Array, mask: Uint8Array, kind: StrokeKind, lesion: Lesion | null, look: Look, id: PlaneId, p: V3) {
  drawStrokes(cv, base, mask, kind, lesion ? [{ lesion, look }] : [], id, p)
}

/** The same with any number of separate infarcts. Each is drawn by its own size: three lacunes must not get the wide scar of one large infarct. */
export function drawStrokes(cv: HTMLCanvasElement, base: Uint8Array, mask: Uint8Array, kind: StrokeKind, all: readonly Aged[], id: PlaneId, p: V3) {
  const { w, h } = PLANES[id]
  const g = cv.getContext('2d')!
  const img = g.createImageData(w, h)
  const px = new Uint32Array(img.data.buffer)
  const { solid, fluid, wet } = tableOf(kind)
  const plain = kind === 't1' || kind === 't2'
  const outside = outsideOf(kind)
  const parts = all.map(({ lesion, look }) => ({ ...cutOf(mask, lesion, look.cavity > 0, id, p, 3 * all.length), change: look[kind] - 1, cavity: look.cavity }))
  const { brain } = parts[0] ?? cutOf(mask, null, false, id, p)
  const s0 = walk(id, p)
  const stride = [1, NX, NX * NY]
  const start = s0.z * stride[2] + s0.y * NX + s0.x
  for (let j = 0, o = 0; j < h; j++)
    for (let i = 0, at = start - j * stride[s0.down]; i < w; i++, o++, at -= stride[s0.right]) {
      const v = base[at]
      let s = solid[v],
        f = fluid[v]
      for (const { share, hollow, change, cavity } of parts) {
        const part = share[o]
        if (!part) continue
        // Fluid of the furrows is not brain and does not die; plain scans carry it in the same number.
        s *= 1 + change * part * (plain ? 1 - f : 1)
        if (hollow) {
          const c = hollow[o] * cavity
          if (plain) s += (wet - s) * c
          else f += (1 - f) * c
        }
      }
      const c = plain ? s : (s * (1 - f) + wet * f) * (outside + (1 - outside) * brain[o])
      px[o] = 0xff000000 | ((c >= 1 ? 255 : c <= 0 ? 0 : (c * 255) | 0) * 0x010101)
    }
  g.putImageData(img, 0, 0)
}
