import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { BrainScene } from '@/scene/BrainScene'
import type { OperatingRoom } from '../room'
import { skinMaterial } from '../head/skin'
import { patchWetTissueMaterial } from './wetTissue'
import { EVD_PARAMS } from '../evd/params'
import { findKocher } from '../evd/kocher'
import { sceneWorld } from '../evd/world'
import { mniToScene } from '../types'
import {
  BONE_KERF_MM,
  PROCEDURES,
  inPoly,
  openings,
  partialPath,
  pathLength,
  progressAt,
  shapeSdf,
  smoothPath,
  unionSdf,
  zeroProgress,
  type FlapSpec,
  type Openings,
  type PlanNumbers,
  type P2,
  type Procedure,
  type ProcedureId,
  type Progress,
  type Shape,
  type StepId,
} from './exposure'
import { FIELD_HALF, FieldFrame, FieldGrid } from './fieldGrid'
import { drapeSheet, type DrapeSheet } from './drapeSheet'
import { HEAD_TURN } from '../head/neck'
import { FieldMask } from './fieldMask'
import { HEAD_FRACTIONS } from './headFractions'
import type { LayerStack } from './layerStack'
import * as TX from './textures'

type Geo = T.BufferGeometry & { boundsTree?: MeshBVH }

/** Fold angles at full progress, radians, and the roll length of the fold. */
const SKIN_FOLD = (172 * Math.PI) / 180
const MUSCLE_FOLD = (150 * Math.PI) / 180
const PERI_FOLD = (170 * Math.PI) / 180
const DURA_FOLD = (135 * Math.PI) / 180
/** The large leaves of a craniotomy lie flat on the rim of dura that was left. */
const LEAF_FOLD = (172 * Math.PI) / 180
/** Crown of the curved bone flap above the cloth it lies on, mm. */
const BONE_CROWN_MM = 13
const CRUCIATE_FOLD = (105 * Math.PI) / 180
const BONE_LIFT_MM = 70

/**
 * The head mesh gives way to the field's own shaved skin inside the drape window; under the sheet it is not drawn at all, so no hair,
 * ear or lash can come through the cloth.
 */
const SCALP_RULES: Parameters<FieldMask['patch']>[1] = [{ ch: 'drape', keep: 'outside', cover: true }]
const WOUND = 0x8c2a22
const FILM = new T.Color(0xdba173)

/** Temporalis on the trauma patch (its origin along the inferior temporal line, its fan toward the coronoid), mm. */
const TEMPORALIS: P2[] = smoothPath(
  [
    [-30, -62],
    [-46, -44],
    [-58, -22],
    [-58, 4],
    [-46, 24],
    [-22, 34],
    [6, 33],
    [30, 26],
    [48, 14],
    [52, -8],
    [34, -34],
    [4, -58],
  ],
  8,
  true,
)
const TEMPORALIS_APEX: P2 = [8, -78]

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const norm = (a: number, b: number): P2 => {
  const l = Math.hypot(a, b) || 1
  return [a / l, b / l]
}

// ── Sheets (regular grids over the patch) ────────────────────────────

interface Sheet {
  uv: number[]
  off: number[]
  index: number[]
}

/** A grid over a box; `skip(u, v)` drops cells by their centre. */
function boxSheet(b: { u0: number; u1: number; v0: number; v1: number }, step: number, skip?: (u: number, v: number) => boolean): Sheet {
  const nu = Math.max(2, Math.ceil((b.u1 - b.u0) / step) + 1),
    nv = Math.max(2, Math.ceil((b.v1 - b.v0) / step) + 1)
  const uv: number[] = []
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) uv.push(b.u0 + ((b.u1 - b.u0) * i) / (nu - 1), b.v0 + ((b.v1 - b.v0) * j) / (nv - 1))
  const index: number[] = []
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i
      const cu = (uv[a * 2] + uv[(a + nu + 1) * 2]) / 2,
        cv = (uv[a * 2 + 1] + uv[(a + nu + 1) * 2 + 1]) / 2
      if (skip?.(cu, cv)) continue
      index.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu)
    }
  return { uv, off: new Array(uv.length / 2).fill(0), index }
}

function nearestOnPoly(poly: P2[], u: number, v: number): P2 {
  let best: P2 = poly[0],
    bd = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j],
      b = poly[i]
    const du = b[0] - a[0],
      dv = b[1] - a[1]
    const l2 = du * du + dv * dv
    const t = l2 > 0 ? clamp01(((u - a[0]) * du + (v - a[1]) * dv) / l2) : 0
    const p: P2 = [a[0] + du * t, a[1] + dv * t]
    const d = Math.hypot(u - p[0], v - p[1])
    if (d < bd) {
      bd = d
      best = p
    }
  }
  return best
}

/** A grid clipped to a polygon: vertices outside snap to the outline, so the edge is exact (no discard needed). */
function polySheet(poly: P2[], step: number): Sheet {
  let u0 = Infinity,
    u1 = -Infinity,
    v0 = Infinity,
    v1 = -Infinity
  for (const [u, v] of poly) {
    u0 = Math.min(u0, u)
    u1 = Math.max(u1, u)
    v0 = Math.min(v0, v)
    v1 = Math.max(v1, v)
  }
  const s = boxSheet({ u0: u0 - step, u1: u1 + step, v0: v0 - step, v1: v1 + step }, step)
  const n = s.uv.length / 2
  const inside = new Array<boolean>(n)
  for (let i = 0; i < n; i++) {
    const u = s.uv[i * 2],
      v = s.uv[i * 2 + 1]
    inside[i] = inPoly(u, v, poly)
    if (!inside[i]) {
      const p = nearestOnPoly(poly, u, v)
      s.uv[i * 2] = p[0]
      s.uv[i * 2 + 1] = p[1]
    }
  }
  const keep: number[] = []
  for (let k = 0; k < s.index.length; k += 3) {
    const [a, b, c] = [s.index[k], s.index[k + 1], s.index[k + 2]]
    if (inside[a] || inside[b] || inside[c]) keep.push(a, b, c)
  }
  s.index = keep
  return s
}

/** The same with its rows parallel to the hinge, so that the roll of the fold is smooth instead of stepped. */
function alignedSheet(poly: P2[], step: number, h: { a: P2; t: P2; nin: P2 }): Sheet {
  const s = polySheet(
    poly.map(([u, v]) => [(u - h.a[0]) * h.t[0] + (v - h.a[1]) * h.t[1], (u - h.a[0]) * h.nin[0] + (v - h.a[1]) * h.nin[1]] as P2),
    step,
  )
  for (let i = 0; i < s.uv.length; i += 2) {
    const x = s.uv[i],
      y = s.uv[i + 1]
    s.uv[i] = h.a[0] + x * h.t[0] + y * h.nin[0]
    s.uv[i + 1] = h.a[1] + x * h.t[1] + y * h.nin[1]
  }
  return s
}

/** Resample a closed outline to ≤ `step` mm spacing. */
function resample(p: P2[], step: number, closed = true): P2[] {
  const out: P2[] = []
  const m = closed ? p.length : p.length - 1
  for (let i = 0; i < m; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length]
    const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k])
  }
  if (!closed) out.push(p[p.length - 1])
  return out
}

/** The outline(s) of one shape. Each polyline is closed unless flagged. */
function outlines(s: Shape): { pts: P2[]; closed: boolean }[] {
  if (s.kind === 'circle')
    return [{ pts: Array.from({ length: 56 }, (_, i) => [s.c[0] + s.r * Math.cos((i / 56) * Math.PI * 2), s.c[1] + s.r * Math.sin((i / 56) * Math.PI * 2)] as P2), closed: true }]
  if (s.kind === 'poly') return [{ pts: s.pts, closed: true }]
  // A dilated path: both sides and the round ends, as one closed outline.
  const p = resample(s.pts, 1.2, false)
  if (p.length < 2) return outlines({ kind: 'circle', c: p[0], r: s.r })
  const left: P2[] = [],
    right: P2[] = []
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[Math.min(p.length - 1, i + 1)]
    const t = norm(b[0] - a[0], b[1] - a[1])
    left.push([p[i][0] - t[1] * s.r, p[i][1] + t[0] * s.r])
    right.push([p[i][0] + t[1] * s.r, p[i][1] - t[0] * s.r])
  }
  const cap = (c: P2, from: P2, sign: number): P2[] => {
    const a0 = Math.atan2(from[1] - c[1], from[0] - c[0])
    return Array.from({ length: 11 }, (_, i) => [c[0] + s.r * Math.cos(a0 + (sign * Math.PI * (i + 1)) / 12), c[1] + s.r * Math.sin(a0 + (sign * Math.PI * (i + 1)) / 12)] as P2)
  }
  const n = p.length - 1
  return [{ pts: [...left, ...cap(p[n], left[n], -1), ...right.reverse(), ...cap(p[0], right[right.length - 1], -1)], closed: true }]
}

// ── Folding ──────────────────────────────────────────────────────────

interface Bend {
  a: P2
  t: P2
  nin: P2
  L: number
  theta: number
  rest: number
  lift: number
  ref: (u: number, v: number) => number
  land: (u: number, v: number) => number
  /** How far behind the hinge the folded flap reaches, mm, and the cached bed heights along the hinge. */
  reach: number
  bed?: Map<number, number>
  /** Share of its thickness a thick flap keeps in the roll (folded tissue is squeezed there). */
  squeeze?: number
  /** Lies on the ground itself instead of on a stiff bed (thin dura). */
  follow?: boolean
}

/** Highest ground a folded flap covers behind its base at hinge coordinate `al` (cached per mm: it is asked for every vertex). */
function bedAlong(B: Bend, al: number) {
  const bed = (B.bed ??= new Map())
  const at = (k: number) => {
    let r = bed.get(k)
    if (r === undefined) {
      r = 0
      for (let s = 0; s <= B.reach; s += 6) r = Math.max(r, B.land(B.a[0] + B.t[0] * k * 3 - B.nin[0] * s, B.a[1] + B.t[1] * k * 3 - B.nin[1] * s))
      bed.set(k, r)
    }
    return r
  }
  const k = Math.floor(al / 3),
    x = al / 3 - k
  // A stiff bed: averaged over ±2 stations, so the flap does not print every bump.
  let a = 0,
    b = 0
  for (let d = -2; d <= 2; d++) ((a += at(k + d) / 5), (b += at(k + 1 + d) / 5))
  return a * (1 - x) + b * x
}

/** Cylindrical bend about a hinge: the part past the roll lies back over the hinge and settles to `rest` mm above its landing. */
function bendPoint(B: Bend, u: number, v: number, off0: number): [number, number, number] {
  let off = off0
  const du = u - B.a[0],
    dv = v - B.a[1]
  const s = du * B.nin[0] + dv * B.nin[1],
    al = du * B.t[0] + dv * B.t[1]
  if (B.theta < 1e-3) return [u, v, B.ref(u, v) + off]
  const rho = B.L / B.theta
  if (B.squeeze && s > 0) {
    const rise = Math.min(1, s / 3),
      back = clamp01((s - B.L - 4) / 34)
    off *= 1 - (1 - B.squeeze) * rise * (1 - back * back * (3 - 2 * back)) * Math.min(1, B.theta / 1.2)
  }
  let phi: number, ms: number, mh: number
  if (s <= 0) {
    phi = 0
    ms = s
    mh = 0
  } else if (s <= B.L) {
    phi = s / rho
    ms = rho * Math.sin(phi)
    mh = rho * (1 - Math.cos(phi))
  } else {
    phi = B.theta
    const roll = rho * (1 - Math.cos(B.theta))
    ms = rho * Math.sin(B.theta) + (s - B.L) * Math.cos(B.theta)
    mh = B.rest + (roll - B.rest) * Math.exp(-(s - B.L) / 7)
  }
  const ss = ms - off * Math.sin(phi)
  const hh = mh + off * Math.cos(phi)
  const nu = B.a[0] + B.t[0] * al + B.nin[0] * ss,
    nv = B.a[1] + B.t[1] * al + B.nin[1] * ss
  const w = clamp01(-ss / (2 * rho + 1))
  // Past the base the flap rests on a smooth bed taken along the hinge: following the face and ear underneath would crumple it.
  return [nu, nv, w > 0 ? (1 - w) * B.ref(nu, nv) + w * ((B.follow ? B.land(nu, nv) : bedAlong(B, al)) + B.lift) + hh : B.ref(nu, nv) + hh]
}

function hingeOf(f: FlapSpec): { a: P2; t: P2; nin: P2 } {
  const [h0, h1] = f.hinge
  const t = norm(h1[0] - h0[0], h1[1] - h0[1])
  let nin: P2 = [-t[1], t[0]]
  const c = f.pts.reduce((x, q) => [x[0] + q[0] / f.pts.length, x[1] + q[1] / f.pts.length], [0, 0])
  if ((c[0] - h0[0]) * nin[0] + (c[1] - h0[1]) * nin[1] < 0) nin = [-nin[0], -nin[1]]
  return { a: h0, t, nin }
}

/** Distance of a point to the hinge segment (the part of an outline that stays attached). */
const hingeDist = (f: FlapSpec, u: number, v: number) => {
  const [a, b] = f.hinge
  const du = b[0] - a[0],
    dv = b[1] - a[1]
  const t = clamp01(((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1))
  return Math.hypot(u - a[0] - du * t, v - a[1] - dv * t)
}

interface FlapMesh {
  spec: FlapSpec
  top: T.Mesh
  bottom: T.Mesh
  wall: T.Mesh[]
  sheet: Sheet
  /** The sheet of the deep side (smaller when the edge is bevelled). */
  deep: Sheet
  offBottom: number[]
  wallPts: { uv: P2; f: number }[][]
  /** Flap thickness at each wall point (nearest sheet vertex, found once). */
  wallFull: number[][]
  bend: Bend
  angle: number
}

export interface FieldReport {
  procedure: ProcedureId
  step: StepId
  stepIndex: number
  steps: StepId[]
  progress: Progress
  incisionMm: number
  baseMm: number | null
  heightMm: number | null
  /** Flap height / base width (a long narrow flap on a thin base risks its blood supply). */
  ratio: number | null
  /** Soft-tissue and bone thickness and the bone → cortex gap at the centre of the window, mm. */
  softMm: number
  boneMm: number
  gapMm: number
  skinOpenMm2: number
  boneWindowMm2: number
  duraWindowMm2: number
  /** Nearest approach of the bone window to the superior sagittal sinus, mm (null: not loaded). */
  sssMm: number | null
  /** Cortical area under the dural window by gyrus (atlas ids), mm², largest first. */
  gyri: { id: string; mm2: number }[]
}

export interface PoseOut {
  pos: T.Vector3
  target: T.Vector3
  fov: number
}

interface Deps {
  scene: BrainScene
  room: OperatingRoom
  stack: LayerStack | null
  skullMeshes: T.Mesh[]
  /** The realistic vessel tree on screen, once it has loaded. */
  realVessels?: () => T.Mesh | null
  realMeshes?: () => T.Mesh[]
  skullGeos: Geo[]
  cortexGeos: Geo[]
  /** Optional: per-gyrus area under a window (the real pial surface). */
  areasWhere?: (test: (p: T.Vector3) => boolean) => Record<string, number>
}

/**
 * The operative field (RL-D1): the layered, local opening of the head the way a real operation does it. One procedure at a time
 * (Kocher burr hole, frontal or pterional craniotomy); each step moves its own part of the exposure (`exposure.ts`) and nothing
 * else. Everything outside the openings stays whole: the scalp, the skull and the membranes of the atlas are cut only by the mask
 * (`fieldMask.ts`) inside the windows, and the field's own sheets (pericranium, temporalis, dura, arachnoid) and folding flaps
 * (skin, muscle, pericranium, dura, bone) fill the windows with the real layer order. The cortex is never drawn separately: it is
 * simply uncovered when the dura flap folds back.
 */
export class OperativeField {
  private vesselCut: { geo: T.BufferGeometry; full: T.BufferAttribute; pos: ArrayLike<number> | null; proc: Procedure; key: string } | null = null
  readonly group = new T.Group()
  readonly mask = new FieldMask()
  proc: Procedure | null = null
  progress: Progress = zeroProgress()
  step: StepId = 'mark'
  frame: FieldFrame | null = null
  grid: FieldGrid | null = null
  drapeOn = true
  /** How far the head is turned for the trauma craniotomy, degrees; the next `plan` uses it. */
  turn = HEAD_TURN
  /** The teaching view: the field stays out of the way and the global layer buttons act as before. */
  study = false
  onChange: (() => void) | null = null
  /** A procedure was laid out (its id) or cleared (null). */
  onPlan: ((id: ProcedureId | null) => void) | null = null
  /** A scenario's own objects (clips, plates, sutures…) follow the state here, before the frame is drawn. */
  onApply: ((f: OperativeField) => void) | null = null

  private d: Deps
  private built = new T.Group()
  private mats: Record<string, T.MeshPhysicalMaterial> = {}
  private textures: T.Texture[] = []
  private flaps: Record<'skin' | 'muscle' | 'peri' | string, FlapMesh> = {}
  private dynamic = new Map<string, { key: string; objs: T.Object3D[] }>()
  private boneFlap: T.Group | null = null
  private pins: 'standard' | 'lateral' = 'standard'
  private bonePivot = new T.Vector3()
  private floors: T.Mesh[] = []
  private lines: Record<string, T.Mesh> = {}
  private parts: Partial<Record<'soft' | 'bone' | 'dura', T.Group>> = {}
  /** Where the builders put their meshes (a part's group, or the static base). */
  private into: T.Group = this.built
  private drape: T.Mesh | null = null
  private underside: T.CanvasTexture | null = null
  private cloth: DrapeSheet | null = null
  private duraSheet: T.Mesh | null = null
  private arachSheet: T.Mesh | null = null
  private filmSheet: T.Mesh | null = null
  private filmMap: T.Texture | null = null
  private boneShade: T.Mesh | null = null
  private restAt: { p: T.Vector3; n: T.Vector3 } | null = null
  private periSheet: T.Mesh | null = null
  /** Middle meningeal artery on the patch (triangles, u v per vertex). */
  arteries: number[] = []
  private gyriCache: { dura: FlapSpec[]; gyri: { id: string; mm2: number }[] } | null = null
  private numbers: { key: unknown[]; n: PlanNumbers } | null = null
  private sss: number | null | undefined
  private lastOpen: Openings | null = null

  constructor(d: Deps) {
    this.d = d
    this.group.name = 'operative-field'
    this.group.add(this.built)
    this.makeMaterials()
    this.patchExisting()
  }

  get active() {
    return !!this.proc
  }
  get stepIndex() {
    return this.proc ? this.proc.steps.indexOf(this.step) : -1
  }
  /** The skull layer is needed in the scene once the skin is opened. */
  get skullNeeded() {
    return this.active && !this.study && this.progress.flap > 0
  }

  // ── Materials and patching ─────────────────────────────────────────

  private tex<TT extends T.Texture>(t: TT, repeat = 1): TT {
    t.repeat.set(repeat, repeat)
    this.textures.push(t)
    return t
  }

  private makeMaterials() {
    const planes = this.d.scene.sectionPlanes
    const mk = (id: string, p: T.MeshPhysicalMaterialParameters) => {
      this.mats[id] = new T.MeshPhysicalMaterial({ metalness: 0, clearcoat: 0, side: T.DoubleSide, clippingPlanes: planes, ...p })
    }
    // The same skin shader as the patient's head (pores, mottling, light under the surface), shaved: the field's sheets carry no hair mask.
    const skin = skinMaterial().material
    skin.side = T.DoubleSide
    skin.clippingPlanes = planes
    this.mats.skin = skin
    // Wet tissue: low roughness, and the colour map doubles as a fine relief so the lamp breaks up on it.
    const wet = (id: string, map: T.Texture, roughness: number, bumpScale: number, extra: T.MeshPhysicalMaterialParameters = {}) =>
      mk(id, { map, bumpMap: map, bumpScale, roughness, ...extra })
    mk('skinCut', { color: 0xdcae9d, roughness: 0.5 })
    wet('fat', this.tex(TX.fatTexture(), 6), 0.42, 1.2)
    wet('galea', this.tex(TX.fibreTexture('#d8a898', '#f3d9cb', '#a8685d', 91), 5), 0.28, 0.5)
    wet('peri', this.tex(TX.fibreTexture('#d9b3a4', '#f4e0d3', '#b07c6e', 92), 5), 0.33, 0.4)
    wet('muscle', this.tex(TX.muscleTexture(), 5), 0.36, 1.2)
    wet('bone', this.tex(TX.boneTexture(), 5), 0.5, 0.25)
    wet('diploe', this.tex(TX.diploeTexture(), 5), 0.7, 1)
    mk('arach', { color: 0xe9eef2, roughness: 0.1, transparent: true, opacity: 0.13, depthWrite: false })
    mk('drape', { map: this.tex(TX.drapeTexture(), 3), roughness: 0.92 })
    mk('clip', { color: 0x9fd0e8, roughness: 0.3, side: T.FrontSide })
    mk('steel', { color: 0xc8cdd2, roughness: 0.3, metalness: 0.7, side: T.FrontSide })
  }

  /** The cut that works on the existing meshes of the room and the atlas (restored when the field is disposed). */
  private patchExisting() {
    const { room, stack, skullMeshes } = this.d
    this.mask.patch(room.scalpMesh.material, SCALP_RULES, 'world')
    const asList = (m: T.Material | T.Material[]) => (Array.isArray(m) ? m : [m])
    // Each atlas part carries a back-face "cap" child (the section view): it is cut together with its parent.
    const withCaps = (mesh: T.Object3D) => [mesh, ...mesh.children].flatMap((o) => ((o as T.Mesh).isMesh ? asList((o as T.Mesh).material) : []))
    // Inside the skin window the field draws the bone itself (`field-bone`), so the atlas skull steps aside there as well; under the drape
    // it is not needed at all.
    for (const mesh of skullMeshes)
      for (const m of withCaps(mesh))
        this.mask.patch(
          m,
          [
            { ch: 'bone', keep: 'outside', cover: true },
            { ch: 'skin', keep: 'outside' },
          ],
          'world',
        )
    // The superficial temporal artery (named "middle temporal" in BodyParts3D) runs in the scalp: it goes with the flap.
    this.d.scene.scene.traverse((o) => {
      const m = o as T.Mesh
      if (m.isMesh && /middle-temporal-artery/.test(m.name)) for (const x of withCaps(m)) this.mask.patch(x, [{ ch: 'skin', keep: 'outside', cover: true }], 'world')
    })
    const DEEP = { ch: 'dura', keep: 'near' } as const
    if (stack) for (const l of stack.layers) this.mask.patch(l.mesh.material as T.Material, l.kind !== 'csf' ? [{ ch: 'footprint', keep: 'outside' }, DEEP] : [DEEP], 'world')
    this.d.scene.scene.traverse((o) => {
      const m = o as T.Mesh
      if (m.isMesh && /dura-mater/.test(m.name || (m.userData?.id as string) || ''))
        for (const x of withCaps(m)) this.mask.patch(x, [{ ch: 'footprint', keep: 'outside' }, DEEP], 'world')
    })
    // Everything else of the atlas: covered by the drape, the bone and the dura until the dura opens, and then only near that opening.
    for (const t of this.d.scene.toolTargets()) {
      const m = this.d.scene.partMesh(t.id)
      if (m) for (const x of withCaps(m)) this.mask.patch(x, [DEEP], 'world')
    }
  }

  /** The realistic brain surface and vessels load after the room: they follow the same rule once they are there. */
  private patchReal() {
    for (const m of this.d.realMeshes?.() ?? []) this.mask.patch(m.material as T.Material, [{ ch: 'dura', keep: 'near' }], 'world')
  }

  /** The scalp's material can be replaced (a new head): cut whatever it is now. */
  private repatchScalp() {
    this.mask.patch(this.d.room.scalpMesh.material, SCALP_RULES, 'world')
  }

  // ── Planning ───────────────────────────────────────────────────────

  /** Site of a procedure on the bone, scene mm: the Kocher point from the skull, the others from their MNI centre. */
  private siteOf(proc: Procedure, at?: T.Vector3): T.Vector3 {
    const { scene, room } = this.d
    const c = room.scalp.centre
    let dir: T.Vector3
    if (at) dir = at.clone().sub(c).normalize()
    else if (proc.id === 'kocher') {
      const k = findKocher(sceneWorld(scene), EVD_PARAMS, 'right')
      const m = mniToScene(k ? k.entry : proc.siteMni)
      dir = new T.Vector3(...m).sub(c).normalize()
    } else dir = new T.Vector3(...mniToScene(proc.siteMni)).sub(c).normalize()
    const ray = new T.Ray(c, dir)
    let best = 0
    for (const g of this.d.skullGeos) for (const h of g.boundsTree!.raycast(ray, T.DoubleSide, 0, 300)) best = Math.max(best, h.distance)
    if (best === 0) return room.scalp.surfaceAt(dir)
    // The outer table of the vault: the farthest hit within 12 mm of the scalp.
    const rs = room.scalp.surfaceAt(dir).distanceTo(c)
    let outer = 0
    for (const g of this.d.skullGeos) for (const h of g.boundsTree!.raycast(ray, T.DoubleSide, 0, rs)) if (rs - h.distance < 14) outer = Math.max(outer, h.distance)
    return c.clone().addScaledVector(dir, outer || best)
  }

  /** Plan a procedure at its site (or at a given scalp point) and show the first step. Returns false when the skull is not there. */
  plan(id: ProcedureId, at?: T.Vector3): boolean {
    // A copy: a scenario replaces the planned shapes by the ones the surgeon makes.
    const proc = { ...PROCEDURES[id] }
    this.dispose(false)
    const { room } = this.d
    room.setTurn(id === 'trauma' ? this.turn : 0)
    const site = this.siteOf(proc, at)
    this.frame = new FieldFrame(room.scalp.centre, site, proc.vAxis)
    this.grid = new FieldGrid(this.frame, (dir) => room.scalp.surfaceAt(dir), this.d.skullGeos, this.d.cortexGeos)
    this.proc = proc
    this.sss = undefined
    this.mask.setFrame(this.frame)
    this.mask.setOn(!this.study)
    this.repatchScalp()
    this.build()
    this.pins = id === 'pterional' || id === 'trauma' ? 'lateral' : 'standard'
    this.setStep(proc.steps[0], 1)
    this.onPlan?.(id)
    return true
  }

  /** Every step before `step` is done, `step` is at progress `p`. */
  setStep(step: StepId, p = 1) {
    const proc = this.proc
    if (!proc || !proc.steps.includes(step)) return
    this.step = step
    this.progress = progressAt(proc, step, p)
    this.apply()
  }
  /** Move to the next / previous step (a finished step stays finished). */
  next() {
    const k = this.stepIndex
    if (this.proc && k >= 0 && k < this.proc.steps.length - 1) this.setStep(this.proc.steps[k + 1], 0)
  }
  prev() {
    const k = this.stepIndex
    if (this.proc && k > 0) this.setStep(this.proc.steps[k - 1], 1)
  }
  setProgress(p: number) {
    if (this.proc) this.setStep(this.step, p)
  }
  setDrape(on: boolean) {
    this.drapeOn = on
    this.apply()
  }
  setStudy(on: boolean) {
    this.study = on
    this.cutVessels(on ? null : (this.lastOpen?.footprint ?? null))
    this.mask.setOn(!on && this.active)
    this.group.visible = !on
    this.d.scene.redraw()
    this.onChange?.()
  }

  close() {
    this.dispose(false)
    this.d.room.setTurn(0)
    this.onChange?.()
  }

  // ── Geometry ───────────────────────────────────────────────────────

  private rScalp = (u: number, v: number) => this.grid!.scalp(u, v)
  private rOuter = (u: number, v: number) => this.grid!.outer(u, v)
  private rInner = (u: number, v: number) => this.grid!.inner(u, v)
  private rDura = (u: number, v: number) => Math.max(this.grid!.inner(u, v) - 0.06, this.grid!.cortex(u, v) + 0.7)

  /** Ground of a large dural leaf: the rim of dura inside the bone window, then up over the bone's edge. */
  private leafBed = (u: number, v: number) => {
    const d = this.rDura(u, v)
    const ring = this.proc?.bone
    if (!ring) return d
    const k = clamp01((unionSdf([{ kind: 'poly', pts: ring }], u, v) + 2.5) / 2.5)
    return d + (this.rOuter(u, v) - d) * k * k * (3 - 2 * k)
  }

  /** Where a folded flap comes to rest: on the skin of the window, then on the cloth. */
  private bed = (u: number, v: number) => Math.max(this.grid!.scalp(u, v), this.cloth?.radius(u, v) ?? 0)

  /**
   * Depths under the skin surface of the soft layers, mm: skin, fat and galea keep their real thickness (AG-21 proportions of at most
   * 8.5 mm of scalp); whatever is deeper than that is temporalis. `floor` is the pericranium.
   */
  depths(u: number, v: number) {
    const F = HEAD_FRACTIONS
    const floor = Math.max(2, this.rScalp(u, v) - this.rOuter(u, v) - 0.55)
    const m = Math.min(floor, 8.5)
    return { skin: F.skin[1] * m, fat: F.fat[1] * m, galea: F.galea[1] * m, floor }
  }

  private geoFrom(s: Sheet, place: (u: number, v: number, off: number) => [number, number, number]) {
    const n = s.uv.length / 2
    const pos = new Float32Array(n * 3),
      uv = new Float32Array(n * 2)
    const P = new T.Vector3()
    for (let i = 0; i < n; i++) {
      const [u, v, r] = place(s.uv[i * 2], s.uv[i * 2 + 1], s.off[i])
      this.frame!.point(u, v, r, P)
      pos.set([P.x, P.y, P.z], i * 3)
      uv.set([(s.uv[i * 2] + FIELD_HALF) / (2 * FIELD_HALF), (s.uv[i * 2 + 1] + FIELD_HALF) / (2 * FIELD_HALF)], i * 2)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    const a = new T.BufferAttribute(uv, 2)
    g.setAttribute('uv', a)
    g.setAttribute('aUv', a)
    // Shaved skin for the head's shader: no hair, brow, lips or beard; a little oil and redness; no baked occlusion.
    const mA = new Uint8Array(n * 4),
      mB = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) ((mA[i * 4 + 3] = 70), (mB[i * 4] = 40), (mB[i * 4 + 3] = 255))
    g.setAttribute('maskA', new T.BufferAttribute(mA, 4, true))
    g.setAttribute('maskB', new T.BufferAttribute(mB, 4, true))
    g.setIndex(s.index)
    g.computeVertexNormals()
    return g
  }

  private mesh(g: T.BufferGeometry, mat: T.Material, order = 0, name = '') {
    const m = new T.Mesh(g, mat)
    m.raycast = () => {}
    m.frustumCulled = false
    m.renderOrder = order
    m.name = name
    return m
  }

  private patched(id: string, m: T.MeshPhysicalMaterial, rules: Parameters<FieldMask['patch']>[1], rim: T.Color | null = null) {
    const c = m.clone()
    c.clippingPlanes = this.d.scene.sectionPlanes
    // A clone keeps the maps; the patch is per material instance.
    this.mask.patch(c, rules, 'attr', rim)
    this.mats[id] = c
    return c
  }

  private disposeBuilt() {
    for (const o of [...this.built.children]) {
      o.removeFromParent()
      o.traverse((x) => (x as T.Mesh).geometry?.dispose?.())
    }
    this.parts = {}
    this.into = this.built
    for (const t of this.dynamic.values()) for (const o of t.objs) (o as T.Mesh).geometry?.dispose?.()
    this.dynamic.clear()
    this.flaps = {}
    this.floors = []
    this.lines = {}
    this.boneFlap = null
    this.cloth = null
    this.filmSheet = this.boneShade = null
    this.restAt = null
    this.drape = this.duraSheet = this.arachSheet = this.periSheet = null
  }

  private build() {
    this.disposeBuilt()
    this.buildBase()
    this.rebuild('soft', 'bone', 'dura')
  }

  /**
   * Rebuild the parts that depend on the plan's shapes: the soft flaps, the bone flap and burr floors, the dural leaves. A scenario calls
   * it after the surgeon has drawn a new incision, kerf or dural cut (`patch` goes into the procedure first).
   */
  rebuild(...what: ('soft' | 'bone' | 'dura')[]) {
    for (const k of what) {
      const g = (this.parts[k] ??= new T.Group())
      if (!g.parent) this.built.add(g)
      for (const o of [...g.children]) {
        o.removeFromParent()
        o.traverse((x) => (x as T.Mesh).geometry?.dispose?.())
      }
      this.into = g
      if (k === 'soft') this.buildSoft()
      else if (k === 'bone') ((this.sss = undefined), this.buildBone())
      else this.buildDura()
    }
    this.into = this.built
  }

  /** The outline every sheet of the field must cover: the drape window's generator (a fixed window, or the incision itself). */
  private get extent(): P2[] {
    return this.proc!.window ?? this.proc!.incision
  }

  /** What does not change during the operation: the prepped skin, the cloth, the bone under the window, dura and arachnoid. */
  private buildBase() {
    const proc = this.proc!
    const P = this.frame!
    this.into = this.built

    // Shaved, washed skin over the whole drape window: cut by the wound, blood-stained at its margin.
    {
      const b = this.bbox(this.extent, proc.type === 'linear' ? 26 : 16)
      const c = this.mats.skin.clone() as T.MeshPhysicalMaterial
      c.onBeforeCompile = this.mats.skin.onBeforeCompile
      c.customProgramCacheKey = this.mats.skin.customProgramCacheKey
      c.clippingPlanes = this.d.scene.sectionPlanes
      this.mask.patch(
        c,
        [
          { ch: 'drape', keep: 'inside' },
          { ch: 'skin', keep: 'outside', rim: true },
        ],
        'attr',
        new T.Color(WOUND),
      )
      this.mats.skinFixed = c
      this.into.add(
        this.mesh(
          this.geoFrom(boxSheet(b, 1.5), (u, v) => [u, v, this.rScalp(u, v)]),
          c,
          0,
          'field-skin',
        ),
      )
    }

    // The adhesive iodine film: a thin glossy sheet of its own over the prepped skin, its wrinkles in the relief.
    {
      const wrinkles = (this.filmMap ??= this.tex(TX.filmTexture(), 2))
      const base = new T.MeshPhysicalMaterial({
        color: 0xc77a2e,
        transparent: true,
        opacity: 0,
        roughness: 0.16,
        metalness: 0,
        clearcoat: 0,
        bumpMap: wrinkles,
        bumpScale: 2.2,
        depthWrite: false,
      })
      const c = this.patched('film', base, [
        { ch: 'drape', keep: 'inside' },
        { ch: 'skin', keep: 'outside' },
      ])
      base.dispose()
      const film = this.mesh(
        this.geoFrom(boxSheet(this.bbox(this.extent, 12), 1.5), (u, v) => [u, v, this.rScalp(u, v) + 0.18]),
        c,
        1,
        'field-film',
      )
      film.visible = false
      this.filmSheet = film
      this.into.add(film)
    }

    // The drape: cloth over the whole head and everything around it, open over the field.
    {
      const b = this.bbox(this.extent, 0)
      this.cloth = drapeSheet(
        P,
        openings(proc, zeroProgress()).drape,
        [(b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2],
        (dir) => this.d.room.scalp.surfaceAt(dir),
        (p) => this.d.room.overBody(p, 7),
      )
      this.drape = this.mesh(this.cloth.geometry, this.mats.drape, 0, 'field-drape')
      this.into.add(this.drape)
    }

    // The outer table itself, in the colour and grain of living bone, over the whole soft-tissue window; cut by the bone openings.
    {
      const s = boxSheet(this.bbox(this.extent, proc.type === 'linear' ? proc.halfWidth + 2 : 3), 1)
      const m = this.patched('boneFixed', this.mats.bone, [{ ch: 'bone', keep: 'outside', rim: true }], new T.Color(0xa85a48))
      this.into.add(
        this.mesh(
          this.geoFrom(s, (u, v) => [u, v, this.rOuter(u, v) + 0.15]),
          m,
          0,
          'field-bone',
        ),
      )
    }

    // Dura and arachnoid: local, high resolution, under the bone window; the global ones are cut away in the footprint.
    {
      const fb = proc.window
        ? this.bbox(proc.window, 2)
        : proc.bone
          ? this.bbox(proc.bone, 7)
          : this.bbox(
              proc.burrs.map((c) => [c[0] - proc.burrR - 5, c[1] - proc.burrR - 5] as P2).concat(proc.burrs.map((c) => [c[0] + proc.burrR + 5, c[1] + proc.burrR + 5] as P2)),
              0,
            )
      this.arteries = this.arteryTriangles()
      const dTex = this.tex(TX.duraTexture(this.arteries))
      dTex.repeat.set(1, 1)
      const duraMat = new T.MeshPhysicalMaterial({
        map: dTex,
        roughness: 0.4,
        metalness: 0,
        clearcoat: 0,
        sheen: 0.3,
        sheenColor: new T.Color(0xf0e8e0),
        side: T.DoubleSide,
        clippingPlanes: this.d.scene.sectionPlanes,
      })
      this.mats.dura = duraMat
      const fixed = this.patched(
        'duraFixed',
        duraMat,
        [
          { ch: 'footprint', keep: 'inside' },
          { ch: 'dura', keep: 'outside', rim: true },
        ],
        new T.Color(0xb9877d),
      )
      // After the clone (a clone drops shader hooks). The leaves fold, so their relief follows the patch coordinates.
      patchWetTissueMaterial(fixed, 'dura', { pulseAmp: 0, wetRoughness: 0.16 })
      patchWetTissueMaterial(duraMat, 'dura', { pulseAmp: 0, wetRoughness: 0.16, restFromUvMm: 2 * FIELD_HALF })
      const s = boxSheet(fb, 1.2)
      this.duraSheet = this.mesh(
        this.geoFrom(s, (u, v) => [u, v, this.rDura(u, v)]),
        fixed,
        1,
        'field-dura',
      )
      this.into.add(this.duraSheet)
      const am = this.patched('arachFixed', this.mats.arach, [
        { ch: 'footprint', keep: 'inside' },
        { ch: 'arach', keep: 'outside' },
      ])
      this.arachSheet = this.mesh(
        this.geoFrom(boxSheet(fb, 1.6), (u, v) => [u, v, this.rDura(u, v) - 0.7]),
        am,
        6,
        'field-arachnoid',
      )
      this.into.add(this.arachSheet)
    }
  }

  private buildSoft() {
    const proc = this.proc!,
      g = this.grid!
    const t = (u: number, v: number) => g.scalp(u, v) - g.outer(u, v)
    // Pericranium: one sheet over the soft-tissue window (not under the temporalis), at the outer table; cut by its own hole.
    {
      const b = this.bbox(proc.incision, proc.type === 'linear' ? proc.halfWidth + 2 : 5)
      const mus = proc.muscle?.pts
      const s = boxSheet(b, 1.2, mus ? (u, v) => inPoly(u, v, mus) : undefined)
      const m = this.patched('periFixed', this.mats.peri, [{ ch: 'periost', keep: 'outside', rim: true }], new T.Color(0x8a3a30))
      this.periSheet = this.mesh(
        this.geoFrom(s, (u, v) => [u, v, this.rOuter(u, v) + 0.55]),
        m,
        0,
        'field-pericranium',
      )
      this.into.add(this.periSheet)
    }

    // Flaps.
    const skinSpec: FlapSpec | null = proc.type === 'flap' ? { pts: proc.incision, hinge: [proc.incision[proc.incision.length - 1], proc.incision[0]] } : null
    const F = HEAD_FRACTIONS
    if (skinSpec && proc.myo) {
      const d = (u: number, v: number) => this.depths(u, v)
      const full = (u: number, v: number) => d(u, v).floor - 0.3
      this.underside ??= this.tex(TX.undersideTexture(TEMPORALIS, TEMPORALIS_APEX))
      if (!this.mats.underside) {
        this.mats.underside = new T.MeshPhysicalMaterial({
          map: this.underside,
          bumpMap: this.underside,
          bumpScale: 1.2,
          roughness: 0.32,
          metalness: 0,
          clearcoat: 0,
          side: T.DoubleSide,
          clippingPlanes: this.d.scene.sectionPlanes,
        })
        patchWetTissueMaterial(this.mats.underside, 'fascia', { restFromUvMm: 2 * FIELD_HALF })
      }
      this.flaps.skin = this.makeFlap(
        skinSpec,
        1.8,
        { ref: this.rScalp, land: this.bed, L: 7, rest: 2, lift: 1, squeeze: 0.28 },
        (u, v) => -full(u, v),
        { top: this.mats.skin, bottom: this.mats.underside, wall: [this.mats.skinCut, this.mats.fat, this.mats.galea, this.mats.muscle] },
        [(u, v) => d(u, v).skin / full(u, v), (u, v) => d(u, v).fat / full(u, v), (u, v) => Math.min(1, d(u, v).galea / full(u, v)), () => 1],
        8,
        9,
      )
    } else if (skinSpec)
      this.flaps.skin = this.makeFlap(
        skinSpec,
        1.3,
        { ref: this.rScalp, land: this.bed, L: 11, rest: 2.5, lift: 0.6 },
        (u, v) => -Math.max(3, Math.min(6.5, F.galea[1] * t(u, v))),
        { top: this.mats.skin, bottom: this.mats.galea, wall: [this.mats.skinCut, this.mats.fat, this.mats.galea] },
        [() => F.skin[1] / F.galea[1], () => F.fat[1] / F.galea[1], () => 1],
        8,
      )
    if (proc.muscle) {
      const top = (u: number, v: number) => Math.max(g.outer(u, v) + 2.8, Math.min(g.scalp(u, v) - F.galea[1] * t(u, v), g.outer(u, v) + 5))
      this.flaps.muscle = this.makeFlap(
        proc.muscle,
        1.3,
        { ref: top, land: this.bed, L: 12, rest: 3, lift: 8 },
        (u, v) => -(top(u, v) - this.rOuter(u, v) - 1.1),
        { top: this.mats.muscle, bottom: this.mats.muscle, wall: [this.mats.muscle] },
        [() => 1],
        9,
      )
    }
    // Pericranium flap: thin, lifted on the same base as the skin (a periosteal elevator), or off a linear wound.
    if (skinSpec && !proc.myo) {
      const shrunk = this.shrink(proc.incision, 3.5)
      const spec: FlapSpec = { pts: shrunk, hinge: [shrunk[shrunk.length - 1], shrunk[0]] }
      this.flaps.peri = this.makeFlap(
        spec,
        1.4,
        { ref: (u, v) => this.rOuter(u, v) + 0.55, land: this.bed, L: 10, rest: 3.4, lift: 5 },
        () => -0.35,
        { top: this.mats.peri, bottom: this.mats.peri, wall: [] },
        [],
        7,
      )
    }
    // Lines on the skin and the dura: the planned incision (ink) and the cut itself.
    this.lines.mark = this.ribbon(proc.incision, 0.45, (u, v) => this.rScalp(u, v) + 0.2, 0x5b2c83, 'field-mark')
    this.lines.cut = this.ribbon(proc.incision, 0.55, (u, v) => this.rScalp(u, v) + 0.25, 0x6e1511, 'field-cut')
    this.lines.dura = this.ribbon([], 0.4, (u, v) => this.rDura(u, v) + 0.08, 0x7a1a15, 'field-dura-cut')
    this.into.add(this.lines.mark, this.lines.cut, this.lines.dura)
  }

  private buildBone() {
    const proc = this.proc!
    this.floors = []
    this.boneFlap = null
    // Bone flap and the floors of the burr holes.
    if (proc.bone) {
      const bf = new T.Group()
      const poly = this.shrink(proc.bone, BONE_KERF_MM / 2)
      const s = polySheet(poly, 1.3)
      // The burr holes notch the flap's edge.
      const m = this.patched('boneFlap', this.mats.bone, [{ ch: 'burrs', keep: 'outside', rim: true }], new T.Color(0xa85a48))
      bf.add(
        this.mesh(
          this.geoFrom(s, (u, v) => [u, v, this.rOuter(u, v)]),
          m,
          0,
          'field-boneflap-outer',
        ),
        this.mesh(
          this.geoFrom(s, (u, v) => [u, v, this.rInner(u, v)]),
          m,
          0,
          'field-boneflap-inner',
        ),
      )
      const holes: Shape[] = proc.burrs.map((c) => ({ kind: 'circle', c, r: proc.burrR }))
      const rim = [
        ...(holes.length ? this.filterBoundary(poly, holes, null) : [[...poly, poly[0]]]),
        ...holes.flatMap((h) => {
          const runs: P2[][] = [[]]
          for (const q of resample([...outlines(h)[0].pts, outlines(h)[0].pts[0]], 1, false))
            if (inPoly(q[0], q[1], poly)) runs[runs.length - 1].push(q)
            else if (runs[runs.length - 1].length) runs.push([])
          return runs.filter((x) => x.length > 1)
        }),
      ]
      for (const [f0, f1, mat] of this.boneBands()) bf.add(...this.wallStrips(rim, this.rOuter, this.rInner, f0, f1, mat, 0.5))
      this.boneFlap = bf
      this.into.add(bf)
      const c = proc.bone.reduce((x, q) => [x[0] + q[0] / proc.bone!.length, x[1] + q[1] / proc.bone!.length] as P2, [0, 0] as P2)
      this.bonePivot.copy(this.frame!.point(c[0], c[1], this.rOuter(c[0], c[1])))
    }
    for (const c of proc.burrs) {
      const poly = outlines({ kind: 'circle', c, r: proc.burrR })[0].pts
      const s = polySheet(poly, 1)
      const floor = this.mesh(
        this.geoFrom(s, (u, v) => [u, v, this.rOuter(u, v)]),
        this.mats.diploe,
        0,
        'field-burr-floor',
      )
      floor.userData.base = s
      this.floors.push(floor)
      this.into.add(floor)
    }
  }

  private buildDura() {
    const proc = this.proc!
    proc.dura.forEach((spec, i) => {
      // The little leaves of a burr hole, or the large ones of a craniotomy.
      const cr = proc.dura.length > 1 && !proc.myo
      this.flaps[`dura${i}`] = this.makeFlap(
        spec,
        0.9,
        proc.myo
          ? { ref: this.rDura, land: this.leafBed, follow: true, L: 3.2, rest: 0.8, lift: 0.35 }
          : { ref: this.rDura, land: this.rOuter, L: cr ? 0.4 : 1.8, rest: 1.2, lift: cr ? 0.4 : 0.8 },
        () => -0.55,
        { top: this.mats.dura, bottom: this.mats.dura, wall: [] },
        [],
        2,
      )
    })
  }

  private bbox(pts: P2[], pad: number) {
    return {
      u0: Math.min(...pts.map((p) => p[0])) - pad,
      u1: Math.max(...pts.map((p) => p[0])) + pad,
      v0: Math.min(...pts.map((p) => p[1])) - pad,
      v1: Math.max(...pts.map((p) => p[1])) + pad,
    }
  }

  /** A polygon inset by `d` mm (move every vertex toward the centroid-normal; good enough for convex-ish outlines). */
  private shrink(p: P2[], d: number): P2[] {
    const out: P2[] = []
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length],
        b = p[(i + 1) % p.length]
      const t = norm(b[0] - a[0], b[1] - a[1])
      // The inward normal follows the polygon's winding.
      const sign = this.windingSign(p)
      out.push([p[i][0] + t[1] * d * sign, p[i][1] - t[0] * d * sign])
    }
    return out
  }
  private windingSign(p: P2[]) {
    let a = 0
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]
    return a > 0 ? 1 : -1
  }

  /** The middle meningeal artery branches of the atlas as triangles on the patch (u, v per vertex): painted on the dura, tested by the cut. */
  private arteryTriangles(): number[] {
    const out: number[] = []
    const P = new T.Vector3()
    for (const t of this.d.scene.toolTargets()) {
      if (!/branch-of-(left|right)-middle-meningeal-artery/.test(t.id) || /orbital/.test(t.id)) continue
      const pos = t.geometry.getAttribute('position'),
        idx = t.geometry.getIndex()
      const uv: (P2 | null)[] = []
      for (let i = 0; i < pos.count; i++) {
        P.fromBufferAttribute(pos, i)
        // Only on this side of the head (the frame is gnomonic: far points run off the patch).
        const k = P.clone().sub(this.frame!.c).normalize().dot(this.frame!.n)
        uv.push(k > 0.5 ? this.frame!.uv(P) : null)
      }
      const n = idx ? idx.count : pos.count
      for (let i = 0; i < n; i += 3) {
        const q = [0, 1, 2].map((k) => uv[idx ? idx.getX(i + k) : i + k])
        if (q.every((x) => x && Math.abs(x[0]) < FIELD_HALF && Math.abs(x[1]) < FIELD_HALF)) out.push(...q.flatMap((x) => x as P2))
      }
    }
    return out
  }

  private ribbon(pts: P2[], half: number, r: (u: number, v: number) => number, color: number, name: string) {
    const m = this.mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color, side: T.DoubleSide, clippingPlanes: this.d.scene.sectionPlanes }), 3, name)
    this.setRibbon(m, pts, half, r)
    return m
  }
  private setRibbon(m: T.Mesh, lines: P2[] | P2[][], half: number, r: (u: number, v: number) => number) {
    const list = (Array.isArray(lines[0]?.[0]) ? lines : [lines]) as P2[][]
    const pos: number[] = []
    const idx: number[] = []
    const P = new T.Vector3()
    for (const pts of list) {
      const p = pts.length > 1 ? resample(pts, 1, false) : []
      const o = pos.length / 3
      for (let i = 0; i < p.length; i++) {
        const a = p[Math.max(0, i - 1)],
          b = p[Math.min(p.length - 1, i + 1)]
        const t = norm(b[0] - a[0], b[1] - a[1])
        for (const s of [-1, 1]) {
          const u = p[i][0] - t[1] * half * s,
            v = p[i][1] + t[0] * half * s
          this.frame!.point(u, v, r(u, v), P)
          pos.push(P.x, P.y, P.z)
        }
        if (i > 0) idx.push(o + i * 2 - 2, o + i * 2 - 1, o + i * 2, o + i * 2 - 1, o + i * 2 + 1, o + i * 2)
      }
    }
    m.geometry.dispose()
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    m.geometry = g
    m.visible = idx.length > 0
  }

  /**
   * A folding flap: top and underside sheets over the polygon plus a wall around the free edge in layer bands (`wallBands` are the
   * cumulative depth of each wall material as a fraction of the flap's thickness). `bottomOff(u, v)` is the flap's thickness at a point.
   */
  private makeFlap(
    spec: FlapSpec,
    step: number,
    b: Pick<Bend, 'ref' | 'land' | 'L' | 'rest' | 'lift' | 'follow' | 'squeeze'>,
    bottomOff: (u: number, v: number) => number,
    mats: { top: T.Material; bottom: T.Material; wall: T.Material[] },
    wallBands: ((u: number, v: number) => number)[],
    order: number,
    bevel = 0,
  ): FlapMesh {
    const h = hingeOf(spec)
    const sheet = alignedSheet(spec.pts, step, h)
    // An oblique cut: the deep side ends `bevel` mm before the skin does, so fat and galea show at the edge of the turned flap.
    const inset = (q: P2, f: number): P2 => {
      if (!bevel) return q
      const d = hingeDist(spec, q[0], q[1])
      const k = bevel * f * clamp01(d / 14)
      const e = 1.5
      const depth = (x: number, y: number) => {
        const p = nearestOnPoly(spec.pts, x, y)
        return (inPoly(x, y, spec.pts) ? 1 : -1) * Math.hypot(p[0] - x, p[1] - y)
      }
      const g = norm(depth(q[0] + e, q[1]) - depth(q[0] - e, q[1]), depth(q[0], q[1] + e) - depth(q[0], q[1] - e))
      return [q[0] + g[0] * k, q[1] + g[1] * k]
    }
    const deep = bevel
      ? alignedSheet(
          resample(spec.pts, 1.2).map((q) => inset(q, 1)),
          step,
          h,
        )
      : sheet
    const n = deep.uv.length / 2
    const offBottom = Array.from({ length: n }, (_, i) => bottomOff(deep.uv[i * 2], deep.uv[i * 2 + 1]))
    const top = this.mesh(
      this.geoFrom(sheet, () => [0, 0, 0]),
      mats.top,
      order,
      'field-flap-top',
    )
    const bottom = this.mesh(
      this.geoFrom(deep, () => [0, 0, 0]),
      mats.bottom,
      order,
      'field-flap-bottom',
    )
    // The free edge as a strip per band.
    const edge = resample(spec.pts, 1.2).filter((p) => hingeDist(spec, p[0], p[1]) > 0.9)
    const wallPts: { uv: P2; f: number }[][] = []
    const walls: T.Mesh[] = []
    const bands = wallBands.length ? wallBands : []
    bands.forEach((f1, k) => {
      const f0 = k ? bands[k - 1] : () => 0
      const pts: { uv: P2; f: number }[] = []
      for (const p of edge) {
        const [a, b] = [f0(p[0], p[1]), f1(p[0], p[1])]
        pts.push({ uv: inset(p, a), f: a }, { uv: inset(p, b), f: b })
      }
      wallPts.push(pts)
      const idx: number[] = []
      for (let i = 0; i + 1 < edge.length; i++) {
        if (Math.hypot(edge[i + 1][0] - edge[i][0], edge[i + 1][1] - edge[i][1]) > 3) continue
        idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(pts.length * 3), 3))
      const uv = new Float32Array(pts.length * 2)
      let arc = 0
      for (let i = 0; i < edge.length; i++) {
        if (i) arc += Math.hypot(edge[i][0] - edge[i - 1][0], edge[i][1] - edge[i - 1][1])
        uv.set([arc / 40, pts[i * 2].f * 0.15], i * 2 * 2)
        uv.set([arc / 40, pts[i * 2 + 1].f * 0.15], i * 2 * 2 + 2)
      }
      g.setAttribute('uv', new T.BufferAttribute(uv, 2))
      g.setIndex(idx)
      const w = this.mesh(g, mats.wall[k] ?? mats.wall[0], order, 'field-flap-wall')
      walls.push(w)
    })
    const wallFull = wallPts.map((pts, k) => (k ? [] : pts.map((q, i) => (i % 2 ? 0 : OperativeField.thicknessAt(deep, offBottom, q.uv)))))
    // Both points of a pair, and every band, share the thickness of their outline point.
    const base = (wallFull[0] ?? []).map((_, i, a) => a[i - (i % 2)])
    const fm: FlapMesh = {
      spec,
      top,
      bottom,
      wall: walls,
      sheet,
      deep,
      offBottom,
      wallPts,
      wallFull: wallPts.map(() => base),
      angle: -1,
      bend: { a: h.a, t: h.t, nin: h.nin, theta: 0, reach: Math.min(FIELD_HALF, Math.max(...spec.pts.map((q) => (q[0] - h.a[0]) * h.nin[0] + (q[1] - h.a[1]) * h.nin[1]))), ...b },
    }
    this.into.add(top, bottom, ...walls)
    this.bendFlap(fm, 0, true)
    return fm
  }

  private bendFlap(f: FlapMesh, theta: number, force = false) {
    if (!force && Math.abs(f.angle - theta) < 1e-4) return
    f.angle = theta
    f.bend.theta = theta
    const P = new T.Vector3()
    const upd = (mesh: T.Mesh, sheet: Sheet, off: number[] | null) => {
      const pos = mesh.geometry.getAttribute('position') as T.BufferAttribute
      const n = sheet.uv.length / 2
      for (let i = 0; i < n; i++) {
        const [u, v, r] = bendPoint(f.bend, sheet.uv[i * 2], sheet.uv[i * 2 + 1], off ? off[i] : 0)
        this.frame!.point(u, v, r, P)
        pos.setXYZ(i, P.x, P.y, P.z)
      }
      pos.needsUpdate = true
      mesh.geometry.computeVertexNormals()
    }
    upd(f.top, f.sheet, null)
    upd(f.bottom, f.deep, f.offBottom)
    f.wall.forEach((w, k) => {
      const pts = f.wallPts[k]
      const pos = w.geometry.getAttribute('position') as T.BufferAttribute
      pts.forEach((q, i) => {
        const [u, v, r] = bendPoint(f.bend, q.uv[0], q.uv[1], f.wallFull[k][i] * q.f)
        this.frame!.point(u, v, r, P)
        pos.setXYZ(i, P.x, P.y, P.z)
      })
      pos.needsUpdate = true
      w.geometry.computeVertexNormals()
    })
    f.top.visible = f.bottom.visible = true
  }

  private static thicknessAt(s: Sheet, off: number[], uv: P2) {
    let best = Infinity,
      val = 0
    for (let i = 0; i < off.length; i++) {
      const d = (s.uv[i * 2] - uv[0]) ** 2 + (s.uv[i * 2 + 1] - uv[1]) ** 2
      if (d < best) {
        best = d
        val = off[i]
      }
    }
    return val
  }

  // ── Applying the state ─────────────────────────────────────────────

  /**
   * The realistic vessel tree holds scalp, cortical and deep arteries in one mesh, and some of it stands proud of the dura, the bone or
   * even the drape. During an operation only what lies under the dura inside the bone window can be seen, so the index is cut down to
   * that (and given back in the study view and when the field closes).
   */
  private cutVessels(shapes: Shape[] | null) {
    const mesh = this.d.realVessels?.()
    const geo = mesh?.geometry
    const cut = this.vesselCut
    const open = this.lastOpen?.dura ?? []
    const key = JSON.stringify(open)
    if (cut && shapes && cut.geo === geo && cut.proc === this.proc && cut.key === key) return
    if (cut) {
      cut.geo.setIndex(cut.full)
      if (cut.pos) {
        const at = cut.geo.getAttribute('position') as T.BufferAttribute
        ;(at.array as Float32Array).set(cut.pos)
        at.needsUpdate = true
      }
      this.vesselCut = null
    }
    if (!geo?.index || !shapes || !this.proc || !this.frame || !this.grid) return
    const full = geo.index
    const src = full.array
    const pos = geo.getAttribute('position')
    const under = new Uint8Array(pos.count)
    const q = new T.Vector3()
    for (let i = 0; i < pos.count; i++) {
      const uv = this.frame.uv(q.fromBufferAttribute(pos, i))
      if (!uv || unionSdf(shapes, uv[0], uv[1]) >= 0) continue
      const proud = q.distanceTo(this.frame.c) - this.rDura(uv[0], uv[1])
      // Where the dura is open, cortical vessels may bulge above the level it had.
      if (proud < -0.25 || (proud < 2.5 && open.length && unionSdf(open, uv[0], uv[1]) < -0.8)) under[i] = 1
    }
    // The middle meningeal artery is in the dura (painted there): it leaves the brain with it. The new meshes name such vessels; in the old one
    // they are told by where they run.
    const dural = geo.userData.dural as [number, number][] | undefined
    for (const [from, to] of dural ?? []) under.fill(0, from, to)
    const near = new Set<number>()
    const cell = (u: number, v: number) => Math.round(u + FIELD_HALF) * 1000 + Math.round(v + FIELD_HALF)
    for (let k = 0; k < this.arteries.length; k += 2)
      for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) near.add(cell(this.arteries[k] + du, this.arteries[k + 1] + dv))
    for (let i = 0; i < pos.count && !dural; i++) {
      if (!under[i]) continue
      const uv = this.frame.uv(q.fromBufferAttribute(pos, i))!
      if (near.has(cell(uv[0], uv[1])) && q.distanceTo(this.frame.c) > this.rDura(uv[0], uv[1]) - 2.2) under[i] = 0
    }
    const keep = new Uint32Array(src.length)
    let n = 0
    for (let t = 0; t < src.length; t += 3)
      if (under[src[t]] && under[src[t + 1]] && under[src[t + 2]]) {
        keep[n++] = src[t]
        keep[n++] = src[t + 1]
        keep[n++] = src[t + 2]
      }
    // The old snapped tree is half sunk in the pial surface and reads as broken threads: where the cortex is open it is raised.
    const raise = (geo.userData.raise as number | undefined) ?? 0
    let was: Float32Array | null = null
    if (open.length && raise) {
      const at = pos as T.BufferAttribute
      was = Float32Array.from(at.array as Float32Array)
      for (let i = 0; i < pos.count; i++) {
        if (!under[i]) continue
        q.fromBufferAttribute(pos, i)
        const d = q.clone().sub(this.frame.c).normalize()
        q.addScaledVector(d, raise)
        pos.setXYZ(i, q.x, q.y, q.z)
      }
      at.needsUpdate = true
    }
    this.vesselCut = { geo, full, pos: was, proc: this.proc, key }
    geo.setIndex(new T.BufferAttribute(keep.slice(0, n), 1))
  }

  private apply() {
    const proc = this.proc
    if (!proc || !this.grid) return
    const p = this.progress
    const o = openings(proc, p)
    this.lastOpen = o
    this.repatchScalp()
    this.patchReal()
    for (const ch of ['skin', 'periost', 'bone', 'burrs', 'dura', 'arach', 'drape', 'footprint'] as const) this.mask.set(ch, o[ch])
    this.mask.setOn(!this.study)
    this.group.visible = !this.study
    this.cutVessels(this.study ? null : o.footprint)

    // Flaps.
    const skin = this.flaps.skin
    if (skin) {
      const th = SKIN_FOLD * p.flap
      // The folded temporalis lies between the scalp flap and the cloth.
      const lift = this.flaps.muscle ? 0.6 + 12 * p.muscle : skin.bend.lift
      const moved = lift !== skin.bend.lift
      skin.bend.lift = lift
      this.bendFlap(skin, th, moved)
      skin.top.visible = skin.bottom.visible = p.flap > 0
      skin.wall.forEach((w) => (w.visible = p.flap > 0))
    }
    const peri = this.flaps.peri
    if (peri) {
      this.bendFlap(peri, PERI_FOLD * p.periost)
      peri.top.visible = peri.bottom.visible = p.periost > 0
    }
    const mu = this.flaps.muscle
    if (mu) {
      this.bendFlap(mu, MUSCLE_FOLD * p.muscle)
      mu.top.visible = mu.bottom.visible = p.flap > 0
      mu.wall.forEach((w) => (w.visible = p.flap > 0))
    }
    proc.dura.forEach((_, i) => {
      const f = this.flaps[`dura${i}`]
      this.bendFlap(f, (proc.myo ? LEAF_FOLD : proc.dura.length > 1 ? CRUCIATE_FOLD : DURA_FOLD) * p.duraflap)
      f.top.visible = f.bottom.visible = p.duraflap > 0
    })
    // The skin flap is lifted bodily with its fat and galea: its inner side shows the galea, the edge the three layers.

    // Lines.
    this.lines.mark.visible = p.mark > 0 && p.flap === 0
    this.setRibbon(this.lines.mark, partialPath(proc.incision, p.mark), 0.45, (u, v) => this.rScalp(u, v) + 0.2)
    this.lines.mark.visible = p.mark > 0 && p.incision === 0 && p.flap === 0
    this.setRibbon(this.lines.cut, partialPath(proc.incision, p.incision), 0.55, (u, v) => this.rScalp(u, v) + 0.25)
    this.lines.cut.visible = p.incision > 0 && p.flap === 0 && !proc.myo
    if (proc.myo) this.lines.mark.visible = false
    const cuts = proc.duraCuts ?? [this.duraCutPath()]
    const total = cuts.reduce((x, c) => x + pathLength(c), 0)
    let left = p.duracut * total
    const drawn = cuts.map((c) => {
      const l = pathLength(c)
      const part = left <= 0 ? [] : partialPath(c, Math.min(1, left / l))
      left -= l
      return part
    })
    this.setRibbon(this.lines.dura, drawn, 0.4, (u, v) => this.rDura(u, v) + 0.08)
    this.lines.dura.visible = p.duracut > 0 && p.duraflap === 0 && p.boneoff >= (proc.bone ? 1 : 0)

    // Bone: the flap lifts away (and is gone once it is off); burr floors sink with the drill.
    if (this.boneFlap) {
      this.boneFlap.visible = p.boneoff > 0 && (p.boneoff < 1 || !!proc.myo)
      if (proc.myo) this.poseBone(p.boneoff)
      else this.boneFlap.position.copy(this.frame!.n).multiplyScalar(BONE_LIFT_MM * p.boneoff)
    }
    this.floors.forEach((f, i) => {
      const depth = this.holeDepth(i)
      f.visible = p.burr > 0 && depth > 0 && depth < 1
      if (!f.visible || f.userData.depth === depth) return
      f.userData.depth = depth
      const s = f.userData.base as Sheet
      const geo = f.geometry
      const pos = geo.getAttribute('position') as T.BufferAttribute
      const P = new T.Vector3()
      for (let k = 0; k < s.uv.length / 2; k++) {
        const u = s.uv[k * 2],
          v = s.uv[k * 2 + 1]
        this.frame!.point(u, v, this.rOuter(u, v) - depth * (this.rOuter(u, v) - this.rInner(u, v)), P)
        pos.setXYZ(k, P.x, P.y, P.z)
      }
      pos.needsUpdate = true
      geo.computeVertexNormals()
    })

    this.wounds(o)
    const draped = this.drapeOn && (!proc.steps.includes('drape') || p.drape > 0)
    if (this.drape) this.drape.visible = draped
    // The head clamp is under the sheets.
    this.d.room.setPins(draped ? null : this.pins)
    this.mask.uniforms.uCover.value = draped ? 1 : 0
    this.showNeck()
    this.onApply?.(this)
    this.d.scene.redraw()
    this.onChange?.()
  }

  /** The bone flap comes up out of its bed and is laid, concave side down, on the sterile sheet beside the head. */
  private poseBone(t: number) {
    const f = this.frame!,
      g = this.boneFlap!
    const n = this.bonePivot.clone().sub(f.c).normalize()
    const rest = this.boneRest()
    const k = t * t * (3 - 2 * t)
    const q = new T.Quaternion().slerp(new T.Quaternion().setFromUnitVectors(n, rest.n), clamp01((k - 0.15) / 0.85))
    const pos = this.bonePivot
      .clone()
      .lerp(rest.p.clone().addScaledVector(rest.n, BONE_CROWN_MM), clamp01((k - 0.1) / 0.9))
      .addScaledVector(n, 55 * Math.sin(Math.PI * Math.min(1, k * 1.02)))
    g.quaternion.copy(q)
    g.position.copy(pos).sub(this.bonePivot.clone().applyQuaternion(q))
    if (!this.boneShade) {
      // Contact shadow: darkest under the rim, gone a hand's breadth away.
      const ring = new T.RingGeometry(0, 62, 48, 10)
      const rp = ring.getAttribute('position')
      const col = new Float32Array(rp.count * 4)
      for (let i = 0; i < rp.count; i++) {
        const a = 1 - clamp01((Math.hypot(rp.getX(i), rp.getY(i)) - 34) / 28)
        col.set([0.005, 0.03, 0.035, 0.7 * a * a * (3 - 2 * a)], i * 4)
      }
      ring.setAttribute('color', new T.BufferAttribute(col, 4))
      this.boneShade = new T.Mesh(ring, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }))
      this.boneShade.name = 'field-bone-shadow'
      this.boneShade.raycast = () => {}
      this.boneShade.renderOrder = 1
      this.boneShade.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), rest.n)
      this.boneShade.position.copy(rest.p).addScaledVector(rest.n, 0.6)
      this.into.add(this.boneShade)
    }
    this.boneShade.visible = t > 0.96
  }

  /**
   * Where the bone flap waits: a flat spot of the sheet outside the wound and inside the surgeon's view. Plumb lines are dropped on the cloth
   * over a grid of places round the head, and the most level one that is clear of the field wins.
   */
  private boneRest() {
    if (this.restAt) return this.restAt
    const { room } = this.d
    const up = room.up
    const view = this.pose('surgeon')!
    const look = view.target.clone().sub(view.pos).normalize()
    const right = look.clone().cross(up).normalize()
    const top = right.clone().cross(look)
    const site = this.frame!.point(0, 0, this.rScalp(0, 0))
    // The turned-back scalp and its hooks stand on the hinge's side of the wound: the bone goes elsewhere, in plain sight.
    const inc = this.proc!.incision
    const hinge = this.frame!.point((inc[0][0] + inc[inc.length - 1][0]) / 2, (inc[0][1] + inc[inc.length - 1][1]) / 2, this.rScalp(0, 0)).sub(view.target)
    const fold = new T.Vector2(hinge.dot(right), hinge.dot(top)).normalize()
    const hc = room.toRoom(room.scalp.centre)
    const cloth = this.cloth ? new MeshBVH(this.cloth.geometry) : null
    const ray = new T.Ray(new T.Vector3(), up.clone().negate())
    const drop = (x: number, z: number) => {
      ray.origin.copy(room.toScene(new T.Vector3(x, 500, z)))
      return cloth?.raycastFirst(ray, T.DoubleSide)?.point ?? null
    }
    let best: { p: T.Vector3; n: T.Vector3; cost: number } | null = null
    for (let x = -300; x <= 300; x += 30)
      for (let z = -200; z <= 330; z += 30) {
        const c = room.toScene(new T.Vector3(hc.x + x, hc.y, hc.z + z))
        const s = c.clone().sub(view.pos)
        // In the picture (tangents of the angles off its middle), not at its very edge and not under the panel on the left.
        const at = (v: T.Vector3) => [v.dot(right) / v.dot(look), v.dot(top) / v.dot(look)]
        if (Math.abs(at(s)[0]) > 0.6 || Math.abs(at(s)[1]) > 0.5) continue
        const p = drop(hc.x + x, hc.z + z)
        if (!p) continue
        const [a, b] = at(p.clone().sub(view.pos))
        const far = p.distanceTo(site)
        if (far < 165) continue
        const R = 42
        const q = [drop(hc.x + x - R, hc.z + z), drop(hc.x + x + R, hc.z + z), drop(hc.x + x, hc.z + z - R), drop(hc.x + x, hc.z + z + R)]
        if (q.some((k) => !k)) continue
        const n = q[1]!.clone().sub(q[0]!).cross(q[3]!.clone().sub(q[2]!)).normalize()
        if (n.dot(up) < 0) n.negate()
        const bump = Math.max(...q.map((k) => Math.abs(k!.clone().sub(p).dot(n))))
        const cost =
          220 * Math.acos(Math.min(1, n.dot(up))) +
          2 * bump +
          500 * Math.max(0, a - 0.29, -0.08 - a) +
          500 * Math.max(0, Math.abs(b) - 0.17) +
          0.12 * far +
          70 * Math.max(0, new T.Vector2(a, b).normalize().dot(fold))
        if (!best || cost < best.cost) best = { p, n, cost }
      }
    if (best) {
      // Down until the rim touches: the crown's height is only a first guess for a curved piece of bone on a soft bed.
      const turn = new T.Quaternion().setFromUnitVectors(this.bonePivot.clone().sub(this.frame!.c).normalize(), best.n)
      const q = new T.Vector3()
      let sink = -1e9
      this.boneFlap?.traverse((o) => {
        const pos = (o as T.Mesh).geometry?.getAttribute('position')
        if (!pos) return
        for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 300))) {
          q.fromBufferAttribute(pos as T.BufferAttribute, i)
            .sub(this.bonePivot)
            .applyQuaternion(turn)
            .add(best!.p)
            .addScaledVector(best!.n, BONE_CROWN_MM)
          const r = room.toRoom(q)
          const c = drop(r.x, r.z)
          if (c) sink = Math.max(sink, c.sub(q).dot(up))
        }
      })
      if (sink > -200) best.p.addScaledVector(up, sink - 1.5)
    }
    return (this.restAt = best ?? { p: site.clone().addScaledVector(up, -120), n: up.clone() })
  }

  /** The skin of a turned head hides the neck of the atlas, which stays straight; without skin the vessels are shown whole. */
  showNeck() {
    const { room } = this.d
    // The realistic vessels come later than the room and may not be under the mask yet.
    if (room.headTurn) this.patchReal()
    this.mask.uniforms.uNeck.value = room.headTurn && room.skinMode === 'on' ? 1 : 0
  }
  get room() {
    return this.d.room
  }

  /** How far a burr hole has gone through the bone, 0..1. */
  private holeDepth(i: number) {
    return clamp01(this.proc!.burrDepth?.[i] ?? this.progress.burr)
  }

  private duraCutPath(): P2[] {
    const out: P2[] = []
    for (const f of this.proc!.dura) {
      const k = f.pts.findIndex((q) => Math.hypot(q[0] - f.hinge[1][0], q[1] - f.hinge[1][1]) < 1e-6)
      const ring = k >= 0 ? [...f.pts.slice(k), ...f.pts.slice(0, k)] : f.pts
      out.push(...ring, ring[0])
    }
    return out
  }

  /** Walls of every open window, rebuilt when the window changes: skin and soft layers, bone (outer table / diploe / inner table). */
  private wounds(o: Openings) {
    const p = this.progress
    const proc = this.proc!
    // Skin and soft tissue: a wall around the skin window (not on its base), in the four layers down to the pericranium.
    const skinKey = JSON.stringify([o.skin, p.periost])
    this.dyn('skin', skinKey, () => {
      const objs: T.Mesh[] = []
      if (!o.skin.length) return objs
      const hinge = proc.type === 'flap' ? ([proc.incision[proc.incision.length - 1], proc.incision[0]] as [P2, P2]) : null
      const lines = o.skin.flatMap((s) => outlines(s)).map((l) => this.filterBoundary(l.pts, o.skin, hinge))
      type D = ReturnType<OperativeField['depths']>
      const bands: [(d: D) => number, (d: D) => number, T.Material][] = [
        [() => 0, (d) => d.skin, this.mats.skinCut],
        [(d) => d.skin, (d) => d.fat, this.mats.fat],
        [(d) => d.fat, (d) => d.galea, this.mats.galea],
      ]
      const at = (f: (d: D) => number) => (u: number, v: number) => this.rScalp(u, v) - f(this.depths(u, v))
      for (const l of lines) {
        for (const [a, b, mat] of bands) objs.push(...this.wallStrips(l, at(a), at(b), 0, 1, mat, 0.6))
        // The deepest band: temporalis where the soft tissue is thick, a thin pericranium elsewhere.
        for (const thick of [true, false])
          for (const run of l) {
            const runs: P2[][] = [[]]
            for (const q of run) {
              const d = this.depths(q[0], q[1])
              if (d.floor - d.galea > 1.6 === thick) runs[runs.length - 1].push(q)
              else if (runs[runs.length - 1].length) (runs[runs.length - 1].push(q), runs.push([]))
            }
            objs.push(
              ...this.wallStrips(
                runs.filter((x) => x.length > 1),
                at((d) => d.galea),
                at((d) => d.floor),
                0,
                1,
                thick ? this.mats.muscle : this.mats.peri,
                0.6,
              ),
            )
          }
      }
      return objs
    })
    // Bone.
    const boneKey = JSON.stringify([o.bone, p.burr, proc.burrDepth])
    this.dyn('bone', boneKey, () => {
      const objs: T.Mesh[] = []
      if (!o.bone.length) return objs
      const depth = (s: Shape) => (s.kind === 'circle' ? this.holeDepth(proc.burrs.indexOf(s.c)) : 1)
      const bands = this.boneBands()
      for (const s of o.bone) {
        const dp = depth(s)
        for (const l of outlines(s)) {
          const pts = this.filterBoundary(l.pts, o.bone, null)
          for (const [f0, f1, mat] of bands) {
            const a = Math.min(f0, dp),
              b = Math.min(f1, dp)
            if (b - a < 1e-3) continue
            objs.push(
              ...this.wallStrips(
                pts,
                (u, v) => this.rOuter(u, v),
                (u, v) => this.rInner(u, v),
                a,
                b,
                mat,
                0.5,
              ),
            )
          }
        }
      }
      return objs
    })
  }

  /** Outer table, diploe, inner table as fractions of the bone's thickness. */
  private boneBands(): [number, number, T.Material][] {
    return [
      [0, 0.22, this.mats.bone],
      [0.22, 0.78, this.mats.diploe],
      [0.78, 1, this.mats.bone],
    ]
  }

  private dyn(id: string, key: string, make: () => T.Mesh[]) {
    const cur = this.dynamic.get(id)
    if (cur?.key === key) return
    if (cur) for (const o of cur.objs) (o.removeFromParent(), (o as T.Mesh).geometry.dispose())
    const objs = make()
    for (const o of objs) this.built.add(o)
    this.dynamic.set(id, { key, objs })
  }

  /** The runs of an outline that lie on the edge of the union (the rest is inside another shape) and away from the base of a flap. */
  private filterBoundary(pts: P2[], shapes: Shape[], hinge: [P2, P2] | null): P2[][] {
    const out: P2[][] = []
    let run: P2[] = []
    const ok = (q: P2) => {
      if (unionSdf(shapes, q[0], q[1]) < -0.35) return false
      if (hinge) {
        const [a, b] = hinge
        const du = b[0] - a[0],
          dv = b[1] - a[1]
        const t = clamp01(((q[0] - a[0]) * du + (q[1] - a[1]) * dv) / (du * du + dv * dv || 1))
        if (Math.hypot(q[0] - a[0] - du * t, q[1] - a[1] - dv * t) < 0.9) return false
      }
      return true
    }
    const rs = resample(pts, 1.1)
    for (const q of rs) {
      if (ok(q)) run.push(q)
      else if (run.length) (out.push(run), (run = []))
    }
    if (run.length) {
      // Join the last run to the first one when the outline is a loop.
      if (out.length && ok(rs[0])) out[0] = [...run, ...out[0]]
      else {
        // An unbroken loop: close it, or a slit of daylight stays in the wall.
        if (run.length === rs.length) run.push(rs[0])
        out.push(run)
      }
    }
    return out as unknown as P2[][]
  }

  /** Strips for a wall: from fraction f0 to f1 of the way from `top` to `bottom`, along each run. */
  private wallStrips(
    runs: P2[][] | P2[],
    top: (u: number, v: number) => number,
    bottom: (u: number, v: number) => number,
    f0: number,
    f1: number,
    mat: T.Material,
    uvScale: number,
  ): T.Mesh[] {
    const out: T.Mesh[] = []
    const list = (Array.isArray(runs[0]?.[0]) ? runs : runs.length ? [runs] : []) as P2[][]
    const P = new T.Vector3()
    for (const run of list) {
      if (run.length < 2) continue
      const pos: number[] = [],
        uv: number[] = [],
        idx: number[] = []
      let arc = 0
      run.forEach((q, i) => {
        if (i) arc += Math.hypot(q[0] - run[i - 1][0], q[1] - run[i - 1][1])
        const rt = top(q[0], q[1]),
          rb = bottom(q[0], q[1])
        for (const f of [f0, f1]) {
          this.frame!.point(q[0], q[1], rt + (rb - rt) * f, P)
          pos.push(P.x, P.y, P.z)
          uv.push(arc * uvScale * 0.1, f * (rt - rb) * -uvScale * 0.1)
        }
        if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2)
      })
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.setIndex(idx)
      g.computeVertexNormals()
      out.push(this.mesh(g, mat, 1, 'field-wall'))
    }
    return out
  }

  // ── For scenarios: pointing, measuring, following the flap ─────────

  /** The skin, the outer table or the dura as a radius over the patch. */
  surface(which: 'scalp' | 'bone' | 'dura') {
    return which === 'scalp' ? this.rScalp : which === 'bone' ? this.rOuter : this.rDura
  }

  /** Where a ray first meets one of the field's surfaces: patch coordinates and the scene point (null off the patch). Analytic, no raycast. */
  pick(ray: T.Ray, which: 'scalp' | 'bone' | 'dura'): { uv: P2; point: T.Vector3 } | null {
    const f = this.frame
    if (!f) return null
    const r = this.surface(which)
    const p = new T.Vector3()
    const sphere = ray.intersectSphere(new T.Sphere(f.c, 125), new T.Vector3())
    if (!sphere) return null
    const below = (t: number) => {
      ray.at(t, p)
      const uv = f.uv(p)
      return !!uv && p.distanceTo(f.c) < r(uv[0], uv[1])
    }
    const t0 = sphere.distanceTo(ray.origin)
    for (let t = t0; t < t0 + 130; t += 2.5) {
      if (!below(t)) continue
      let lo = t - 2.5,
        hi = t
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2
        if (below(m)) hi = m
        else lo = m
      }
      ray.at(hi, p)
      const uv = f.uv(p)!
      return Math.abs(uv[0]) < FIELD_HALF - 1 && Math.abs(uv[1]) < FIELD_HALF - 1 ? { uv, point: p } : null
    }
    return null
  }

  /** Length of a patch path on a real surface, mm (patch millimetres are stretched away from the centre: never quote them). */
  arcMm(pts: P2[], which: 'scalp' | 'bone' | 'dura') {
    if (pts.length < 2) return 0
    const r = this.surface(which)
    const a = new T.Vector3(),
      b = new T.Vector3()
    let sum = 0
    resample(pts, 1.5, false).forEach((q, i) => {
      this.frame!.point(q[0], q[1], r(q[0], q[1]), b)
      if (i) sum += a.distanceTo(b)
      a.copy(b)
    })
    return sum
  }

  /** Area of a patch polygon on a real surface, mm². */
  areaMm2(poly: P2[], which: 'scalp' | 'bone' | 'dura') {
    if (poly.length < 3) return 0
    const r = this.surface(which)
    const s = polySheet(poly, 2.5)
    const at = (i: number) => this.frame!.point(s.uv[i * 2], s.uv[i * 2 + 1], r(s.uv[i * 2], s.uv[i * 2 + 1]))
    let sum = 0
    for (let k = 0; k < s.index.length; k += 3) {
      const a = at(s.index[k])
      sum +=
        at(s.index[k + 1])
          .sub(a)
          .cross(at(s.index[k + 2]).sub(a))
          .length() / 2
    }
    return sum
  }

  /** A point of the scalp flap (`off` mm under its skin surface, negative = deeper) wherever the flap is now. */
  flapPoint(u: number, v: number, off: number, out = new T.Vector3()) {
    const f = this.flaps.skin
    if (!f || this.progress.flap === 0) return this.frame!.point(u, v, this.rScalp(u, v) + off, out)
    const [a, b, r] = bendPoint(f.bend, u, v, off)
    return this.frame!.point(a, b, r, out)
  }

  /** A point of dural leaf `i` wherever it is folded now. */
  leafPoint(i: number, u: number, v: number): T.Vector3 | null {
    const f = this.flaps[`dura${i}`]
    if (!f) return null
    const [a, b, r] = bendPoint(f.bend, u, v, 0)
    return this.frame!.point(a, b, r)
  }
  /** Radius of the cloth (or of the skin inside its window) in a direction from the head centre. */
  clothRadius(dir: T.Vector3) {
    return this.cloth?.radiusAt(dir) ?? 0
  }
  /** Shared tissue and steel materials, for a scenario's props. */
  material(id: 'steel' | 'skin' | 'bone' | 'dura') {
    return this.mats[id]
  }
  /** Iodine-tinted adhesive film (or wet iodine) over the prepped skin, 0..1. */
  setFilm(k: number) {
    for (const id of ['skin', 'skinFixed']) {
      const m = this.mats[id]
      if (!m) continue
      m.color.set(0xc99c87).lerp(FILM, k * 0.2)
    }
    if (this.filmSheet) {
      this.filmSheet.visible = k > 0
      ;(this.filmSheet.material as T.Material).opacity = 0.24 * k
    }
  }

  // ── Camera and numbers ─────────────────────────────────────────────

  pose(preset: 'surgeon' | 'microscope'): PoseOut | null {
    const f = this.frame,
      g = this.grid
    if (!f || !g || !this.proc) return null
    const site = f.point(0, 0, g.scalp(0, 0))
    const wide = this.proc.id !== 'kocher'
    if (this.proc.myo) {
      // The whole question mark, the folded flap and the bone on the cloth beside it.
      const up = f.v.clone().multiplyScalar(preset === 'surgeon' ? 0.3 : 0.05)
      const dist = preset === 'surgeon' ? 560 : 470
      const at = f.point(-2, 8, g.scalp(0, 0))
      return { pos: at.clone().addScaledVector(f.n.clone().add(up).normalize(), dist), target: at, fov: preset === 'surgeon' ? 27 : 21 }
    }
    if (preset === 'microscope') return { pos: site.clone().addScaledVector(f.n, 430), target: site, fov: wide ? 21 : 8 }
    const s = this.proc.vAxis === 'superior' ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, -1)
    s.addScaledVector(f.n, -s.dot(f.n)).normalize()
    return { pos: site.clone().addScaledVector(f.n.clone().add(s.multiplyScalar(0.55)).normalize(), 460), target: site, fov: wide ? 28 : 16 }
  }

  /** The plan's numbers on the real surfaces (patch millimetres are not head millimetres). Cached until a shape changes. */
  planNumbers(): PlanNumbers {
    const proc = this.proc!
    const key = [proc.incision, proc.bone, proc.burrs, proc.dura]
    if (this.numbers && this.numbers.key.every((k, i) => k === key[i])) return this.numbers.n
    const n: PlanNumbers = {
      incisionMm: this.arcMm(proc.incision, 'scalp'),
      baseMm: null,
      heightMm: null,
      skinAreaMm2: 0,
      boneAreaMm2: proc.bone ? this.areaMm2(proc.bone, 'bone') : proc.burrs.length * Math.PI * proc.burrR ** 2,
      duraAreaMm2: proc.dura.reduce((x, f) => x + this.areaMm2(f.pts, 'dura'), 0),
    }
    if (proc.type === 'flap') {
      const a = proc.incision[proc.incision.length - 1],
        b = proc.incision[0]
      const t = norm(b[0] - a[0], b[1] - a[1])
      const base: P2[] = [a, b]
      n.baseMm = this.arcMm(base, 'scalp')
      // Height: the farthest point of the flap from its base, along the skin.
      let best = 0,
        far: P2[] = base
      for (const q of proc.incision) {
        const s = (q[0] - a[0]) * t[0] + (q[1] - a[1]) * t[1]
        const foot: P2 = [a[0] + t[0] * s, a[1] + t[1] * s]
        const d = Math.hypot(q[0] - foot[0], q[1] - foot[1])
        if (d > best) ((best = d), (far = [foot, q]))
      }
      n.heightMm = this.arcMm(far, 'scalp')
      n.skinAreaMm2 = this.areaMm2(proc.incision, 'scalp')
    } else n.skinAreaMm2 = n.incisionMm * 2 * proc.halfWidth + Math.PI * proc.halfWidth ** 2
    this.numbers = { key, n }
    return n
  }

  report(): FieldReport | null {
    const proc = this.proc,
      g = this.grid,
      f = this.frame
    if (!proc || !g || !f) return null
    const plan = this.planNumbers()
    const p = this.progress
    const c: P2 = proc.bone ? proc.bone.reduce((x, q) => [x[0] + q[0] / proc.bone!.length, x[1] + q[1] / proc.bone!.length], [0, 0] as P2) : proc.burrs[0]
    const skinOpen = plan.skinAreaMm2 * (proc.type === 'flap' ? (p.flap > 0 ? 1 : 0) : p.flap)
    const boneWindow = p.boneoff > 0 || (!proc.bone && p.burr > 0) ? plan.boneAreaMm2 : 0
    const duraWindow = p.duraflap > 0 ? plan.duraAreaMm2 : 0
    let gyri: { id: string; mm2: number }[] = []
    if (duraWindow > 0 && this.gyriCache?.dura === proc.dura) gyri = this.gyriCache.gyri
    else if (duraWindow > 0 && this.d.areasWhere) {
      const flaps = proc.dura.map((fl) => fl.pts)
      const areas = this.d.areasWhere((q) => {
        const uv = f.uv(q)
        // Only the surface under the window: not the insula and sulcal walls deeper in the same cone.
        return !!uv && q.distanceTo(f.c) > this.grid!.cortex(uv[0], uv[1]) - 3 && flaps.some((pl) => inPoly(uv[0], uv[1], pl))
      })
      gyri = Object.entries(areas)
        .map(([id, mm2]) => ({ id, mm2 }))
        .sort((a, b) => b.mm2 - a.mm2)
        .slice(0, 6)
      if (gyri.length) this.gyriCache = { dura: proc.dura, gyri }
    }
    return {
      procedure: proc.id,
      step: this.step,
      stepIndex: this.stepIndex,
      steps: proc.steps,
      progress: p,
      incisionMm: plan.incisionMm * p.incision,
      baseMm: plan.baseMm,
      heightMm: plan.heightMm,
      ratio: plan.baseMm && plan.heightMm ? plan.heightMm / plan.baseMm : null,
      softMm: g.scalp(c[0], c[1]) - g.outer(c[0], c[1]),
      boneMm: g.outer(c[0], c[1]) - g.inner(c[0], c[1]),
      gapMm: g.inner(c[0], c[1]) - g.cortex(c[0], c[1]),
      skinOpenMm2: skinOpen,
      boneWindowMm2: boneWindow,
      duraWindowMm2: duraWindow,
      sssMm: this.sinusDistance(),
      gyri,
    }
  }

  /** Nearest approach of the bone window outline to the superior sagittal sinus (atlas mesh), mm. */
  private sinusDistance(): number | null {
    if (this.sss !== undefined) return this.sss
    const proc = this.proc!
    const ring = proc.bone ?? outlines({ kind: 'circle', c: proc.burrs[0], r: proc.burrR })[0].pts
    return (this.sss = this.sinusMm(ring))
  }

  /** Nearest approach of any patch path (on the inner table) to the superior sagittal sinus of the atlas, mm; null when it is not loaded. */
  sinusMm(ring: P2[]): number | null {
    const f = this.frame!,
      g = this.grid!
    const sinus = this.d.scene.toolTargets().find((t) => t.id === 'g-superior-sagittal-sinus' && t.geometry.boundsTree)
    if (!sinus) return null
    let best = Infinity
    const P = new T.Vector3()
    const hit = { point: new T.Vector3(), distance: 0, faceIndex: 0 }
    for (const q of resample(ring, 3)) {
      f.point(q[0], q[1], g.inner(q[0], q[1]), P)
      const h = (sinus.geometry as Geo).boundsTree!.closestPointToPoint(P, hit)
      if (h) best = Math.min(best, h.distance)
    }
    return isFinite(best) ? best : null
  }

  /** The dura window outline(s) projected at the pia radius, scene mm (the audit projects them on screen). */
  duraWindow3d(): T.Vector3[][] {
    const f = this.frame!
    return this.proc!.dura.map((fl) => fl.pts.map(([u, v]) => f.point(u, v, this.rDura(u, v) - 1.2)))
  }

  /** CPU test of one layer's opening at a point (scene mm): true where that layer is cut away. */
  isOpen(channel: keyof Openings, p: T.Vector3): boolean {
    if (!this.lastOpen || !this.frame) return false
    const uv = this.frame.uv(p)
    return !!uv && unionSdf(this.lastOpen[channel], uv[0], uv[1]) < 0
  }

  dispose(final = true) {
    this.onPlan?.(null)
    this.d.room.setPins('standard')
    this.disposeBuilt()
    this.cutVessels(null)
    this.proc = null
    this.frame = this.grid = null
    this.progress = zeroProgress()
    this.lastOpen = null
    this.mask.setOn(false)
    if (final) {
      this.mask.dispose()
      for (const t of this.textures) t.dispose()
      for (const m of Object.values(this.mats)) m.dispose()
      this.group.removeFromParent()
    }
    void shapeSdf
    this.d.scene.redraw()
  }
}
