import * as T from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import type { BrainScene } from '@/scene/BrainScene'
import type { OperatingRoom } from '../room'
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
  planNumbers,
  polyArea,
  progressAt,
  shapeSdf,
  unionSdf,
  zeroProgress,
  type FlapSpec,
  type Openings,
  type P2,
  type Procedure,
  type ProcedureId,
  type Progress,
  type Shape,
  type StepId,
} from './exposure'
import { FIELD_HALF, FieldFrame, FieldGrid } from './fieldGrid'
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
const CRUCIATE_FOLD = (105 * Math.PI) / 180
const BONE_LIFT_MM = 70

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
}

/** Cylindrical bend about a hinge: the part past the roll lies back over the hinge and settles to `rest` mm above its landing. */
function bendPoint(B: Bend, u: number, v: number, off: number): [number, number, number] {
  const du = u - B.a[0],
    dv = v - B.a[1]
  const s = du * B.nin[0] + dv * B.nin[1],
    al = du * B.t[0] + dv * B.t[1]
  if (B.theta < 1e-3) return [u, v, B.ref(u, v) + off]
  const rho = B.L / B.theta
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
  const fu = B.a[0] + B.t[0] * al,
    fv = B.a[1] + B.t[1] * al
  return [nu, nv, (1 - w) * B.ref(nu, nv) + w * (B.land(fu, fv) + B.lift) + hh]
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
  offBottom: number[]
  wallPts: { uv: P2; f: number }[][]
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
  private vesselCut: { geo: T.BufferGeometry; full: T.BufferAttribute; proc: Procedure } | null = null
  readonly group = new T.Group()
  readonly mask = new FieldMask()
  proc: Procedure | null = null
  progress: Progress = zeroProgress()
  step: StepId = 'mark'
  frame: FieldFrame | null = null
  grid: FieldGrid | null = null
  drapeOn = true
  /** The teaching view: the field stays out of the way and the global layer buttons act as before. */
  study = false
  onChange: (() => void) | null = null

  private d: Deps
  private built = new T.Group()
  private mats: Record<string, T.MeshPhysicalMaterial> = {}
  private textures: T.Texture[] = []
  private flaps: Record<'skin' | 'muscle' | 'peri' | string, FlapMesh> = {}
  private dynamic = new Map<string, { key: string; objs: T.Object3D[] }>()
  private boneFlap: T.Group | null = null
  private floors: T.Mesh[] = []
  private lines: Record<string, T.Mesh> = {}
  private drape: T.Mesh | null = null
  private duraSheet: T.Mesh | null = null
  private arachSheet: T.Mesh | null = null
  private periSheet: T.Mesh | null = null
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
    const blood = new T.Color(0x7a1812)
    void blood
    mk('skin', { map: this.tex(TX.stubbleTexture(), 4), roughness: 0.55, sheen: 0.4, sheenColor: new T.Color(0xffd8c8) })
    mk('skinCut', { color: 0xd8a392, roughness: 0.6 })
    mk('fat', { map: this.tex(TX.fatTexture(), 6), roughness: 0.55 })
    mk('galea', { map: this.tex(TX.fibreTexture('#e2cabf', '#fff2ea', '#b98f84', 91), 6), roughness: 0.3 })
    mk('peri', { map: this.tex(TX.fibreTexture('#dcc3b5', '#f8e9df', '#b79385', 92), 5), roughness: 0.35 })
    mk('muscle', { map: this.tex(TX.muscleTexture(), 5), roughness: 0.42 })
    mk('bone', { map: this.tex(TX.boneTexture(), 5), roughness: 0.62 })
    mk('diploe', { map: this.tex(TX.diploeTexture(), 5), roughness: 0.8 })
    mk('arach', { color: 0xe9eef2, roughness: 0.1, transparent: true, opacity: 0.34, depthWrite: false })
    mk('drape', { map: this.tex(TX.drapeTexture(), 3), roughness: 0.92, side: T.FrontSide })
    mk('clip', { color: 0x9fd0e8, roughness: 0.3, side: T.FrontSide })
    mk('steel', { color: 0xc8cdd2, roughness: 0.3, metalness: 0.7, side: T.FrontSide })
  }

  /** The cut that works on the existing meshes of the room and the atlas (restored when the field is disposed). */
  private patchExisting() {
    const { room, stack, skullMeshes } = this.d
    const bloodSkin = new T.Color(0x8c2a22)
    this.mask.patch(room.scalpMesh.material, [{ ch: 'skin', keep: 'outside', rim: true }], 'world', bloodSkin)
    const asList = (m: T.Material | T.Material[]) => (Array.isArray(m) ? m : [m])
    // Each atlas part carries a back-face "cap" child (the section view): it is cut together with its parent.
    const withCaps = (mesh: T.Object3D) => [mesh, ...mesh.children].flatMap((o) => ((o as T.Mesh).isMesh ? asList((o as T.Mesh).material) : []))
    // Inside the skin window the field draws the bone itself (`field-bone`), so the atlas skull steps aside there as well.
    for (const mesh of skullMeshes)
      for (const m of withCaps(mesh))
        this.mask.patch(
          m,
          [
            { ch: 'bone', keep: 'outside' },
            { ch: 'skin', keep: 'outside' },
          ],
          'world',
        )
    // The superficial temporal artery (named "middle temporal" in BodyParts3D) runs in the scalp: it goes with the flap.
    this.d.scene.scene.traverse((o) => {
      const m = o as T.Mesh
      if (m.isMesh && /middle-temporal-artery/.test(m.name)) for (const x of withCaps(m)) this.mask.patch(x, [{ ch: 'skin', keep: 'outside' }], 'world')
    })
    if (stack) for (const l of stack.layers) if (l.kind !== 'csf') this.mask.patch(l.mesh.material as T.Material, [{ ch: 'footprint', keep: 'outside' }], 'world')
    this.d.scene.scene.traverse((o) => {
      const m = o as T.Mesh
      if (m.isMesh && /dura-mater/.test(m.name || (m.userData?.id as string) || ''))
        for (const x of withCaps(m)) this.mask.patch(x, [{ ch: 'footprint', keep: 'outside' }], 'world')
    })
  }

  /** The scalp's material can be replaced (a new head): cut whatever it is now. */
  private repatchScalp() {
    this.mask.patch(this.d.room.scalpMesh.material, [{ ch: 'skin', keep: 'outside', rim: true }], 'world', new T.Color(0x8c2a22))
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
    const proc = PROCEDURES[id]
    this.dispose(false)
    const { room } = this.d
    const site = this.siteOf(proc, at)
    this.frame = new FieldFrame(room.scalp.centre, site, proc.vAxis)
    this.grid = new FieldGrid(this.frame, (dir) => room.scalp.surfaceAt(dir), this.d.skullGeos, this.d.cortexGeos)
    this.proc = proc
    this.sss = undefined
    this.mask.setFrame(this.frame)
    this.mask.setOn(!this.study)
    this.repatchScalp()
    this.build()
    this.setStep(proc.steps[0], 1)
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
    this.onChange?.()
  }

  // ── Geometry ───────────────────────────────────────────────────────

  private rScalp = (u: number, v: number) => this.grid!.scalp(u, v)
  private rOuter = (u: number, v: number) => this.grid!.outer(u, v)
  private rInner = (u: number, v: number) => this.grid!.inner(u, v)
  private rDura = (u: number, v: number) => Math.max(this.grid!.inner(u, v) - 0.06, this.grid!.cortex(u, v) + 0.7)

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
      const m = o as T.Mesh
      m.geometry?.dispose?.()
    }
    for (const t of this.dynamic.values()) for (const o of t.objs) (o as T.Mesh).geometry?.dispose?.()
    this.dynamic.clear()
    this.flaps = {}
    this.floors = []
    this.lines = {}
    this.boneFlap = null
    this.drape = this.duraSheet = this.arachSheet = this.periSheet = null
  }

  private build() {
    const proc = this.proc!,
      g = this.grid!
    this.disposeBuilt()
    const planes = this.d.scene.sectionPlanes
    void planes
    const P = this.frame!
    const t = (u: number, v: number) => g.scalp(u, v) - g.outer(u, v)

    // The drape: the whole scalp's shape, a hair above it, open over the field.
    {
      const src = this.d.room.scalpMesh.geometry
      const pos = src.getAttribute('position'),
        nor = src.getAttribute('normal')
      const dp = new Float32Array(pos.count * 3),
        du = new Float32Array(pos.count * 2)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + nor.getX(i) * 1.1,
          y = pos.getY(i) + nor.getY(i) * 1.1,
          z = pos.getZ(i) + nor.getZ(i) * 1.1
        dp.set([x, y, z], i * 3)
        du.set([x / 40, z / 40], i * 2)
      }
      const dg = new T.BufferGeometry()
      dg.setAttribute('position', new T.BufferAttribute(dp, 3))
      dg.setAttribute('normal', nor.clone())
      dg.setAttribute('uv', new T.BufferAttribute(du, 2))
      if (src.getIndex()) dg.setIndex(src.getIndex()!.clone())
      const m = this.mats.drape.clone()
      this.mask.patch(m, [{ ch: 'drape', keep: 'outside', rim: true }], 'world', new T.Color(0x1c4c5e))
      this.drape = this.mesh(dg, m, 0, 'field-drape')
      this.built.add(this.drape)
    }

    // Pericranium: one sheet over the soft-tissue window (not under the temporalis), at the outer table; cut by its own hole.
    {
      const b = this.bbox(proc.incision, 5)
      const mus = proc.muscle?.pts
      const s = boxSheet(b, 1.2, mus ? (u, v) => inPoly(u, v, mus) : undefined)
      const m = this.patched('periFixed', this.mats.peri, [{ ch: 'periost', keep: 'outside', rim: true }], new T.Color(0x8a3a30))
      this.periSheet = this.mesh(
        this.geoFrom(s, (u, v) => [u, v, this.rOuter(u, v) + 0.55]),
        m,
        0,
        'field-pericranium',
      )
      this.built.add(this.periSheet)
    }

    // The outer table itself, in the colour and grain of living bone, over the whole soft-tissue window; cut by the bone openings.
    {
      const s = boxSheet(this.bbox(proc.incision, proc.type === 'linear' ? proc.halfWidth + 2 : 3), 1)
      const m = this.patched('boneFixed', this.mats.bone, [{ ch: 'bone', keep: 'outside', rim: true }], new T.Color(0xa85a48))
      this.built.add(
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
      const fb = proc.bone
        ? this.bbox(proc.bone, 7)
        : this.bbox(
            proc.burrs.map((c) => [c[0] - proc.burrR - 5, c[1] - proc.burrR - 5] as P2).concat(proc.burrs.map((c) => [c[0] + proc.burrR + 5, c[1] + proc.burrR + 5] as P2)),
            0,
          )
      const dTex = this.tex(TX.duraTexture(this.arteryRoots()))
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
      const s = boxSheet(fb, 1.2)
      this.duraSheet = this.mesh(
        this.geoFrom(s, (u, v) => [u, v, this.rDura(u, v)]),
        fixed,
        1,
        'field-dura',
      )
      this.built.add(this.duraSheet)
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
      this.built.add(this.arachSheet)
    }

    // Flaps.
    const skinSpec: FlapSpec | null = proc.type === 'flap' ? { pts: proc.incision, hinge: [proc.incision[proc.incision.length - 1], proc.incision[0]] } : null
    const F = HEAD_FRACTIONS
    if (skinSpec)
      this.flaps.skin = this.makeFlap(
        skinSpec,
        1.3,
        { ref: this.rScalp, land: this.rScalp, L: 11, rest: 2.5, lift: 0.5 },
        (u, v) => -Math.max(3, Math.min(6.5, F.galea[1] * t(u, v))),
        { top: this.mats.skin, bottom: this.mats.galea, wall: [this.mats.skinCut, this.mats.fat, this.mats.galea] },
        [F.skin[1] / F.galea[1], F.fat[1] / F.galea[1], 1],
        8,
      )
    if (proc.muscle) {
      const top = (u: number, v: number) => Math.max(g.outer(u, v) + 2.8, Math.min(g.scalp(u, v) - F.galea[1] * t(u, v), g.outer(u, v) + 5))
      this.flaps.muscle = this.makeFlap(
        proc.muscle,
        1.3,
        { ref: top, land: this.rScalp, L: 12, rest: 3, lift: 8 },
        (u, v) => -(top(u, v) - this.rOuter(u, v) - 1.1),
        { top: this.mats.muscle, bottom: this.mats.muscle, wall: [this.mats.muscle] },
        [1],
        9,
      )
    }
    // Pericranium flap: thin, lifted on the same base as the skin (a periosteal elevator), or off a linear wound.
    if (skinSpec) {
      const shrunk = this.shrink(proc.incision, 3.5)
      const spec: FlapSpec = { pts: shrunk, hinge: [shrunk[shrunk.length - 1], shrunk[0]] }
      this.flaps.peri = this.makeFlap(
        spec,
        1.4,
        { ref: (u, v) => this.rOuter(u, v) + 0.55, land: this.rScalp, L: 10, rest: 3.4, lift: 5 },
        () => -0.35,
        { top: this.mats.peri, bottom: this.mats.peri, wall: [] },
        [],
        7,
      )
    }
    proc.dura.forEach((spec, i) => {
      const cr = proc.dura.length > 1
      this.flaps[`dura${i}`] = this.makeFlap(
        spec,
        0.9,
        { ref: this.rDura, land: this.rOuter, L: cr ? 1.2 : 4, rest: 1.2, lift: cr ? 0.4 : 0.8 },
        () => -0.55,
        { top: this.mats.dura, bottom: this.mats.dura, wall: [] },
        [],
        2,
        true,
      )
    })

    // Bone flap and the floors of the burr holes.
    if (proc.bone) {
      const bf = new T.Group()
      const poly = this.shrink(proc.bone, BONE_KERF_MM / 2)
      const s = polySheet(poly, 1.3)
      const outer = this.mesh(
        this.geoFrom(s, (u, v) => [u, v, this.rOuter(u, v)]),
        this.mats.bone,
        0,
        'field-boneflap-outer',
      )
      const inner = this.mesh(
        this.geoFrom(s, (u, v) => [u, v, this.rInner(u, v)]),
        this.mats.bone,
        0,
        'field-boneflap-inner',
      )
      bf.add(outer, inner)
      this.boneFlap = bf
      this.built.add(bf)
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
      this.built.add(floor)
    }

    // Lines on the skin and the dura: the planned incision (ink) and the cut itself.
    this.lines.mark = this.ribbon(proc.incision, 0.45, (u, v) => this.rScalp(u, v) + 0.2, 0x5b2c83, 'field-mark')
    this.lines.cut = this.ribbon(proc.incision, 0.55, (u, v) => this.rScalp(u, v) + 0.25, 0x6e1511, 'field-cut')
    this.lines.dura = this.ribbon([], 0.4, (u, v) => this.rDura(u, v) + 0.08, 0x7a1a15, 'field-dura-cut')
    this.built.add(this.lines.mark, this.lines.cut, this.lines.dura)
    void P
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

  /** The middle meningeal artery: from the anteroinferior corner of the window, up and back, with the frontal and parietal branches. */
  private arteryRoots() {
    const proc = this.proc!
    if (proc.id === 'kocher') return [{ u: -4, v: -14, ang: 1.2, width: 0.5, len: 30 }]
    const c = proc.bone ? proc.bone.reduce((x, q) => [x[0] + q[0] / proc.bone!.length, x[1] + q[1] / proc.bone!.length], [0, 0]) : [0, 0]
    return [
      { u: c[0] + 16, v: c[1] - 20, ang: 2.2, width: 1.5, len: 46 },
      { u: c[0] + 4, v: c[1] - 24, ang: 1.6, width: 1.2, len: 44 },
      { u: c[0] - 14, v: c[1] - 20, ang: 1.15, width: 1.1, len: 40 },
    ]
  }

  private ribbon(pts: P2[], half: number, r: (u: number, v: number) => number, color: number, name: string) {
    const m = this.mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color, side: T.DoubleSide, clippingPlanes: this.d.scene.sectionPlanes }), 3, name)
    this.setRibbon(m, pts, half, r)
    return m
  }
  private setRibbon(m: T.Mesh, pts: P2[], half: number, r: (u: number, v: number) => number) {
    const p = pts.length > 1 ? resample(pts, 1, false) : pts
    const pos: number[] = []
    const idx: number[] = []
    const P = new T.Vector3()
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
      if (i > 0) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2)
    }
    m.geometry.dispose()
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    m.geometry = g
    m.visible = p.length > 1
  }

  /**
   * A folding flap: top and underside sheets over the polygon plus a wall around the free edge in layer bands (`wallBands` are the
   * cumulative depth fractions of each wall material). `bottomOff(u, v)` is the flap's thickness at a point.
   */
  private makeFlap(
    spec: FlapSpec,
    step: number,
    b: Pick<Bend, 'ref' | 'land' | 'L' | 'rest' | 'lift'>,
    bottomOff: (u: number, v: number) => number,
    mats: { top: T.Material; bottom: T.Material; wall: T.Material[] },
    wallBands: number[],
    order: number,
    patchRim = false,
  ): FlapMesh {
    void patchRim
    const h = hingeOf(spec)
    const sheet = polySheet(spec.pts, step)
    const n = sheet.uv.length / 2
    const offBottom = Array.from({ length: n }, (_, i) => bottomOff(sheet.uv[i * 2], sheet.uv[i * 2 + 1]))
    const top = this.mesh(
      this.geoFrom(sheet, () => [0, 0, 0]),
      mats.top,
      order,
      'field-flap-top',
    )
    const bottom = this.mesh(
      this.geoFrom(sheet, () => [0, 0, 0]),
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
      const f0 = k ? bands[k - 1] : 0
      const pts: { uv: P2; f: number }[] = []
      for (const p of edge) {
        pts.push({ uv: p, f: f0 }, { uv: p, f: f1 })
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
        uv.set([arc / 40, f0], i * 2 * 2)
        uv.set([arc / 40, f1], i * 2 * 2 + 2)
      }
      g.setAttribute('uv', new T.BufferAttribute(uv, 2))
      g.setIndex(idx)
      const w = this.mesh(g, mats.wall[k] ?? mats.wall[0], order, 'field-flap-wall')
      walls.push(w)
    })
    const fm: FlapMesh = { spec, top, bottom, wall: walls, sheet, offBottom, wallPts, angle: -1, bend: { a: h.a, t: h.t, nin: h.nin, theta: 0, ...b } }
    this.built.add(top, bottom, ...walls)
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
    upd(f.bottom, f.sheet, f.offBottom)
    f.wall.forEach((w, k) => {
      const pts = f.wallPts[k]
      const pos = w.geometry.getAttribute('position') as T.BufferAttribute
      pts.forEach((q, i) => {
        const full = this.flapThickness(f, q.uv)
        const [u, v, r] = bendPoint(f.bend, q.uv[0], q.uv[1], full * q.f)
        this.frame!.point(u, v, r, P)
        pos.setXYZ(i, P.x, P.y, P.z)
      })
      pos.needsUpdate = true
      w.geometry.computeVertexNormals()
    })
    f.top.visible = f.bottom.visible = true
  }

  private flapThickness(f: FlapMesh, uv: P2) {
    // The bottom offset at an outline point (the sheet's own vertices are on the outline: use the nearest value).
    const s = f.sheet
    let best = Infinity,
      val = 0
    for (let i = 0; i < s.uv.length / 2; i++) {
      const d = Math.hypot(s.uv[i * 2] - uv[0], s.uv[i * 2 + 1] - uv[1])
      if (d < best) {
        best = d
        val = f.offBottom[i]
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
    if (cut && shapes && cut.geo === geo && cut.proc === this.proc) return
    if (cut) {
      cut.geo.setIndex(cut.full)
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
      if (uv && unionSdf(shapes, uv[0], uv[1]) < 0 && q.distanceTo(this.frame.c) < this.rDura(uv[0], uv[1]) - 0.25) under[i] = 1
    }
    const keep = new Uint32Array(src.length)
    let n = 0
    for (let t = 0; t < src.length; t += 3)
      if (under[src[t]] && under[src[t + 1]] && under[src[t + 2]]) {
        keep[n++] = src[t]
        keep[n++] = src[t + 1]
        keep[n++] = src[t + 2]
      }
    this.vesselCut = { geo, full, proc: this.proc }
    geo.setIndex(new T.BufferAttribute(keep.slice(0, n), 1))
  }

  private apply() {
    const proc = this.proc
    if (!proc || !this.grid) return
    const p = this.progress
    const o = openings(proc, p, this.drapeOn)
    this.lastOpen = o
    this.repatchScalp()
    for (const ch of ['skin', 'periost', 'muscle', 'bone', 'dura', 'arach', 'drape', 'footprint'] as const) this.mask.set(ch, o[ch])
    this.mask.setOn(!this.study)
    this.group.visible = !this.study
    this.cutVessels(this.study ? null : o.footprint)

    // Flaps.
    const skin = this.flaps.skin
    if (skin) {
      const th = SKIN_FOLD * p.flap
      this.bendFlap(skin, th)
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
      this.bendFlap(f, (proc.dura.length > 1 ? CRUCIATE_FOLD : DURA_FOLD) * p.duraflap)
      f.top.visible = f.bottom.visible = p.duraflap > 0
    })
    // The skin flap is lifted bodily with its fat and galea: its inner side shows the galea, the edge the three layers.

    // Lines.
    this.lines.mark.visible = p.mark > 0 && p.flap === 0
    this.setRibbon(this.lines.mark, partialPath(proc.incision, p.mark), 0.45, (u, v) => this.rScalp(u, v) + 0.2)
    this.lines.mark.visible = p.mark > 0 && p.incision === 0 && p.flap === 0
    this.setRibbon(this.lines.cut, partialPath(proc.incision, p.incision), 0.55, (u, v) => this.rScalp(u, v) + 0.25)
    this.lines.cut.visible = p.incision > 0 && p.flap === 0
    const free = this.duraCutPath()
    this.setRibbon(this.lines.dura, partialPath(free, p.duracut), 0.4, (u, v) => this.rDura(u, v) + 0.08)
    this.lines.dura.visible = p.duracut > 0 && p.duraflap === 0 && p.boneoff >= (proc.bone ? 1 : 0)

    // Bone: the flap lifts away (and is gone once it is off); burr floors sink with the drill.
    if (this.boneFlap) {
      this.boneFlap.visible = p.boneoff > 0 && p.boneoff < 1
      this.boneFlap.position.copy(this.frame!.n).multiplyScalar(BONE_LIFT_MM * p.boneoff)
    }
    this.floors.forEach((f, i) => {
      f.visible = p.burr > 0 && p.burr < 1
      const s = f.userData.base as Sheet
      void i
      const depth = p.burr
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
    if (this.drape) this.drape.visible = this.drapeOn
    this.d.scene.redraw()
    this.onChange?.()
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
    const F = HEAD_FRACTIONS
    // Skin and soft tissue: a wall around the skin window (not on its base), in the four layers down to the pericranium.
    const skinKey = JSON.stringify([o.skin, p.periost])
    this.dyn('skin', skinKey, () => {
      const objs: T.Mesh[] = []
      if (!o.skin.length) return objs
      const hinge = proc.type === 'flap' ? ([proc.incision[proc.incision.length - 1], proc.incision[0]] as [P2, P2]) : null
      const lines = o.skin.flatMap((s) => outlines(s)).map((l) => this.filterBoundary(l.pts, o.skin, hinge))
      const bands: [number, number, T.Material][] = [
        [0, F.skin[1], this.mats.skinCut],
        [F.skin[1], F.fat[1], this.mats.fat],
        [F.fat[1], F.galea[1], this.mats.galea],
        [F.galea[1], 1, this.mats.peri],
      ]
      for (const [f0, f1, mat] of bands)
        for (const l of lines)
          objs.push(
            ...this.wallStrips(
              l,
              (u, v) => this.rScalp(u, v),
              (u, v) => this.rOuter(u, v) + 0.55,
              f0,
              f1,
              mat,
              0.6,
            ),
          )
      return objs
    })
    // Bone.
    const burrDepth = p.burr
    const boneKey = JSON.stringify([o.bone, burrDepth])
    this.dyn('bone', boneKey, () => {
      const objs: T.Mesh[] = []
      if (!o.bone.length) return objs
      const depth = (s: Shape) => (s.kind === 'circle' ? burrDepth : 1)
      const bands: [number, number, T.Material][] = [
        [0, 0.2, this.mats.bone],
        [0.2, 0.8, this.mats.diploe],
        [0.8, 1, this.mats.bone],
      ]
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
      else out.push(run)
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
    const list = (Array.isArray(runs[0]?.[0]) ? runs : [runs]) as P2[][]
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

  // ── Camera and numbers ─────────────────────────────────────────────

  pose(preset: 'surgeon' | 'microscope'): PoseOut | null {
    const f = this.frame,
      g = this.grid
    if (!f || !g || !this.proc) return null
    const site = f.point(0, 0, g.scalp(0, 0))
    const wide = this.proc.id !== 'kocher'
    if (preset === 'microscope') return { pos: site.clone().addScaledVector(f.n, 430), target: site, fov: wide ? 21 : 8 }
    const s = this.proc.vAxis === 'superior' ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, -1)
    s.addScaledVector(f.n, -s.dot(f.n)).normalize()
    return { pos: site.clone().addScaledVector(f.n.clone().add(s.multiplyScalar(0.55)).normalize(), 460), target: site, fov: wide ? 28 : 16 }
  }

  report(): FieldReport | null {
    const proc = this.proc,
      g = this.grid,
      f = this.frame
    if (!proc || !g || !f) return null
    const plan = planNumbers(proc)
    const p = this.progress
    const o = this.lastOpen ?? openings(proc, p, this.drapeOn)
    const c: P2 = proc.bone ? proc.bone.reduce((x, q) => [x[0] + q[0] / proc.bone!.length, x[1] + q[1] / proc.bone!.length], [0, 0] as P2) : proc.burrs[0]
    const skinOpen = proc.type === 'flap' ? polyArea(proc.incision) * (p.flap > 0 ? 1 : 0) : 2 * pathLength(proc.incision) * proc.halfWidth * p.flap
    const boneWindow = p.boneoff > 0 || (!proc.bone && p.burr > 0) ? plan.boneAreaMm2 : 0
    const duraWindow = p.duraflap > 0 ? plan.duraAreaMm2 : 0
    let gyri: { id: string; mm2: number }[] = []
    if (duraWindow > 0 && this.d.areasWhere) {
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
      sssMm: this.sinusDistance(o),
      gyri,
    }
  }

  /** Nearest approach of the bone window outline to the superior sagittal sinus (atlas mesh), mm. */
  private sinusDistance(o: Openings): number | null {
    if (this.sss !== undefined) return this.sss
    const proc = this.proc!,
      f = this.frame!,
      g = this.grid!
    const sinus = this.d.scene.toolTargets().find((t) => t.id === 'g-superior-sagittal-sinus' && t.geometry.boundsTree)
    void o
    if (!sinus) return (this.sss = null)
    const ring = proc.bone ?? outlines({ kind: 'circle', c: proc.burrs[0], r: proc.burrR })[0].pts
    let best = Infinity
    const P = new T.Vector3()
    const hit = { point: new T.Vector3(), distance: 0, faceIndex: 0 }
    for (const q of resample(ring, 3)) {
      f.point(q[0], q[1], g.inner(q[0], q[1]), P)
      const h = (sinus.geometry as Geo).boundsTree!.closestPointToPoint(P, hit)
      if (h) best = Math.min(best, h.distance)
    }
    return (this.sss = isFinite(best) ? best : null)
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
