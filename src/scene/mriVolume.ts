import * as T from 'three'
import { MRI_VOLUME, labelsOf } from '@/data/mriVolume'
import { mniToScene } from '@/or/types'
import { chainLoops, marching, sliceSegments, smoothLoop, type P2 } from './slice'
import { activeScene } from './sceneRef'

/** Loading and cutting the whole-head MRI. Voxels run x (left → right), y (back → front), z (down → up). */
export type MriVolumeKind = 't1' | 't2'
export type Axis = 0 | 1 | 2
type V3 = [number, number, number]

const [NX, NY, NZ] = MRI_VOLUME.size
const { origin: O, step: H } = MRI_VOLUME
const base = `${import.meta.env.BASE_URL}mri/`
const keep = new Map<string, Promise<Uint8Array>>()
function once(key: string, make: () => Promise<Uint8Array>) {
  let p = keep.get(key)
  if (!p) {
    p = make()
    keep.set(key, p)
    p.catch(() => keep.delete(key))
  }
  return p
}

export const loadScan = (kind: MriVolumeKind) =>
  once(kind, async () => {
    const out = new Uint8Array(NX * NY * NZ)
    const { cols, rows } = MRI_VOLUME
    const per = cols * rows
    await Promise.all(
      Array.from({ length: Math.ceil(NZ / per) }, async (_, s) => {
        const img = new Image()
        img.src = `${base}${kind}-${String(s).padStart(2, '0')}.webp`
        await img.decode()
        const cv = document.createElement('canvas')
        cv.width = cols * NX
        cv.height = rows * NY
        const g = cv.getContext('2d', { willReadFrequently: true })!
        g.drawImage(img, 0, 0)
        const d = g.getImageData(0, 0, cv.width, cv.height).data
        for (let k = 0; k < per && s * per + k < NZ; k++) {
          const cx = (k % cols) * NX,
            cy = Math.floor(k / cols) * NY
          let to = (s * per + k) * NX * NY
          for (let y = 0; y < NY; y++) {
            let from = ((cy + y) * cv.width + cx) * 4
            for (let x = 0; x < NX; x++, from += 4) out[to++] = d[from]
          }
        }
        cv.width = cv.height = 0
      }),
    )
    return out
  })

/** A gzipped volume of public/mri, by name and expected size. */
export const loadPacked = (name: string, size: number) =>
  once(name, async () => {
    const res = await fetch(`${base}${name}.bin.gz`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    let d = new Uint8Array(await res.arrayBuffer())
    // Some hosts already undo the gzip on the way.
    if (d[0] === 0x1f && d[1] === 0x8b) d = new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    if (d.length !== size) throw new Error(`unexpected size ${d.length}`)
    return d
  })
export const loadLabels = () => loadPacked('labels', NX * NY * NZ)

/** Picture axes of each plane, as a scanner shows it: patient's right on the left, front (or top) up; sagittal with the face to the left. */
export const PLANES = {
  axial: { axis: 2, w: NX, h: NY },
  coronal: { axis: 1, w: NX, h: NZ },
  sagittal: { axis: 0, w: NY, h: NZ },
} as const
export type PlaneId = keyof typeof PLANES

export const clampMni = (p: V3): V3 => p.map((v, i) => Math.max(O[i], Math.min(O[i] + (MRI_VOLUME.size[i] - 1) * H, v))) as V3
const vox = (v: number, i: number) => Math.max(0, Math.min(MRI_VOLUME.size[i] - 1, Math.round((v - O[i]) / H)))

/** MNI → picture (pixels of the plane, y down) and back. */
export function toPicture(id: PlaneId, p: V3): P2 {
  const at = (i: number) => (p[i] - O[i]) / H + 0.5
  if (id === 'axial') return [NX - at(0), NY - at(1)]
  if (id === 'coronal') return [NX - at(0), NZ - at(2)]
  return [NY - at(1), NZ - at(2)]
}
export function fromPicture(id: PlaneId, [u, v]: P2, keepAt: V3): V3 {
  const mm = (n: number, i: number) => O[i] + (n - 0.5) * H
  if (id === 'axial') return clampMni([mm(NX - u, 0), mm(NY - v, 1), keepAt[2]])
  if (id === 'coronal') return clampMni([mm(NX - u, 0), keepAt[1], mm(NZ - v, 2)])
  return clampMni([keepAt[0], mm(NY - u, 1), mm(NZ - v, 2)])
}

/** Walks a plane's pixels: start index in the volume and the steps to the right and down. */
function walk(id: PlaneId, p: V3) {
  const X = 1,
    Y = NX,
    Z = NX * NY
  if (id === 'axial') return { start: vox(p[2], 2) * Z + (NY - 1) * Y + (NX - 1), du: -X, dv: -Y }
  if (id === 'coronal') return { start: vox(p[1], 1) * Y + (NZ - 1) * Z + (NX - 1), du: -X, dv: -Z }
  return { start: vox(p[0], 0) + (NZ - 1) * Z + (NY - 1) * Y, du: -Y, dv: -Z }
}

export function drawPlane(cv: HTMLCanvasElement, scan: Uint8Array, id: PlaneId, p: V3) {
  const { w, h } = PLANES[id]
  const g = cv.getContext('2d')!
  const img = g.createImageData(w, h)
  const px = new Uint32Array(img.data.buffer)
  const { start, du, dv } = walk(id, p)
  for (let j = 0, n = 0; j < h; j++) for (let i = 0, at = start + j * dv; i < w; i++, at += du) px[n++] = 0xff000000 | (scan[at] * 0x010101)
  g.putImageData(img, 0, 0)
}

export const labelAt = (labels: Uint8Array, p: V3) => labels[(vox(p[2], 2) * NY + vox(p[1], 1)) * NX + vox(p[0], 0)]

export interface MriRegion {
  /** Where the border comes from: drawn on this scan, an atlas in the same space, or the model of another head. */
  from: 'exact' | 'mni' | 'rough'
  centre: V3
  ml: number | null
  outline: (id: PlaneId, p: V3) => P2[][]
  /** The point of the area nearest to p; only where the area is drawn on this scan. */
  nearest?: (p: V3) => V3
}

/** The parts chosen in the atlas as an area of the scan. */
export function regionOf(parts: string[], labels: Uint8Array): MriRegion | null {
  const found = parts.map(labelsOf)
  if (parts.length && found.every((f) => f)) {
    // Bit 1: the left half (x < 0); bit 2: the right half.
    const sides = new Uint8Array(256)
    for (const f of found) for (const l of f!.labels) sides[l] |= f!.side < 0 ? 1 : f!.side > 0 ? 2 : 3
    const mid = Math.round(-O[0] / H)
    const inside = (at: number, x: number) => (sides[labels[at]] & (x < mid ? 1 : 2)) > 0
    // One side of a pair is enough to aim at; the larger half wins.
    const sum = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]
    for (let z = 0, at = 0; z < NZ; z++)
      for (let y = 0; y < NY; y++)
        for (let x = 0; x < NX; x++, at++)
          if (sides[labels[at]] && inside(at, x)) {
            const s = sum[x < mid ? 0 : 1]
            s[0]++
            s[1] += x
            s[2] += y
            s[3] += z
          }
    const n = sum[0][0] + sum[1][0]
    if (n) {
      const both = found.every((f) => f!.side === 0)
      const s = both ? sum[0].map((v, i) => v + sum[1][i]) : sum[0][0] >= sum[1][0] ? sum[0] : sum[1]
      const c = [s[1] / s[0], s[2] / s[0], s[3] / s[0]]
      const wantLeft = both ? null : s === sum[0]
      // The mean of a curved structure can lie outside it: take the voxel of it nearest to the mean.
      let best = Infinity,
        q = [0, 0, 0]
      for (let z = 0, at = 0; z < NZ; z++)
        for (let y = 0; y < NY; y++)
          for (let x = 0; x < NX; x++, at++)
            if (sides[labels[at]] && inside(at, x) && (wantLeft === null || x < mid === wantLeft)) {
              const d = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2
              if (d < best) {
                best = d
                q = [x, y, z]
              }
            }
      return {
        from: 'exact',
        centre: q.map((v, i) => O[i] + v * H) as V3,
        ml: (n * H ** 3) / 1000,
        nearest: (p) => {
          const v = p.map((a, i) => (a - O[i]) / H)
          let best = Infinity,
            q = [0, 0, 0]
          for (let z = 0, at = 0; z < NZ; z++)
            for (let y = 0; y < NY; y++)
              for (let x = 0; x < NX; x++, at++)
                if (sides[labels[at]] && inside(at, x)) {
                  const d = (x - v[0]) ** 2 + (y - v[1]) ** 2 + (z - v[2]) ** 2
                  if (d < best) {
                    best = d
                    q = [x, y, z]
                  }
                }
          return q.map((a, i) => O[i] + a * H) as V3
        },
        outline: (id, p) => {
          const { w, h } = PLANES[id]
          const { start, du, dv } = walk(id, p)
          const m = new Uint8Array(w * h)
          const fixed = vox(p[0], 0)
          let any = false
          for (let j = 0, k = 0; j < h; j++)
            for (let i = 0, at = start + j * dv; i < w; i++, k++, at += du) if (sides[labels[at]] && inside(at, id === 'sagittal' ? fixed : NX - 1 - i)) any = !!(m[k] = 1)
          return any ? chainLoops(marching(m, w, h, 0, 0, 1), 0.25).map((l) => smoothLoop(l, 2)) : []
        },
      }
    }
  }
  const scene = activeScene()
  const meshes = parts.map((id) => ({ id, g: scene?.partMesh(id)?.geometry as T.BufferGeometry | undefined })).filter((m): m is { id: string; g: T.BufferGeometry } => !!m.g)
  if (!meshes.length) return null
  const first = meshes[0].g
  first.computeBoundingBox()
  const mid = first.boundingBox!.getCenter(new T.Vector3())
  // Aim at a point of the surface, so that all three planes cut the structure.
  const pos = first.getAttribute('position')
  const v = new T.Vector3(),
    near = new T.Vector3()
  let best = Infinity
  for (let i = 0; i < pos.count; i++) {
    const d = v.fromBufferAttribute(pos, i).distanceToSquared(mid)
    if (d < best) {
      best = d
      near.copy(v)
    }
  }
  const box = new T.Box3()
  return {
    from: parts.every((id) => !id.startsWith('g-')) ? 'mni' : 'rough',
    centre: clampMni([-near.x, near.z, near.y]),
    ml: null,
    outline: (id, p) => {
      const a = PLANES[id].axis
      const n = new T.Vector3(...mniToScene([a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0]))
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(n, new T.Vector3(...mniToScene(p)).addScalar(0.0137)) // never exactly through a vertex
      return meshes.flatMap(({ g }) => {
        if (!g.boundingBox) g.computeBoundingBox()
        if (!plane.intersectsBox(box.copy(g.boundingBox!))) return []
        const seg = sliceSegments(g, plane)
        const flat: number[] = []
        for (let i = 0; i < seg.length; i += 3) flat.push(...toPicture(id, [-seg[i], seg[i + 2], seg[i + 1]]))
        return chainLoops(flat, 1e-3)
      })
    },
  }
}
