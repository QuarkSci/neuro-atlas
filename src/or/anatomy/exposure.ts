/**
 * The exposure model of the operation (RL-D1): which part of every layer is open, as 2D shapes in millimetres on a tangent
 * frame at the operative site. Pure data and geometry (no three.js): the scene reads it through `operativeField.ts`.
 *
 * Frame: `u` anterior, `v` superior (lateral sites) or toward the midline (vertex sites). Points are projected radially from
 * the head centre onto the tangent plane at the bone, so every layer shares the same window and cuts stay square to the surface.
 */
import type { L10n } from './layers'

export type P2 = [number, number]

export type Shape = { kind: 'poly'; pts: P2[]; grow?: number } | { kind: 'circle'; c: P2; r: number } | { kind: 'path'; pts: P2[]; r: number }

// ── Geometry ─────────────────────────────────────────────────────────

export function segDist(u: number, v: number, a: P2, b: P2) {
  const du = b[0] - a[0],
    dv = b[1] - a[1]
  const l2 = du * du + dv * dv
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / l2)) : 0
  return Math.hypot(u - a[0] - du * t, v - a[1] - dv * t)
}

export function inPoly(u: number, v: number, p: P2[]) {
  let inside = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i],
      b = p[j]
    if (a[1] > v !== b[1] > v && u < ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

/** Signed distance to a shape, mm: negative inside. */
export function shapeSdf(s: Shape, u: number, v: number): number {
  if (s.kind === 'circle') return Math.hypot(u - s.c[0], v - s.c[1]) - s.r
  let d = Infinity
  const p = s.pts
  if (s.kind === 'path') {
    if (p.length === 1) return Math.hypot(u - p[0][0], v - p[0][1]) - s.r
    for (let i = 0; i + 1 < p.length; i++) d = Math.min(d, segDist(u, v, p[i], p[i + 1]))
    return d - s.r
  }
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) d = Math.min(d, segDist(u, v, p[j], p[i]))
  return (inPoly(u, v, p) ? -d : d) - (s.grow ?? 0)
}

export const unionSdf = (list: Shape[], u: number, v: number) => {
  let d = Infinity
  for (const s of list) d = Math.min(d, shapeSdf(s, u, v))
  return d
}

export function bounds(list: Shape[]): { u0: number; u1: number; v0: number; v1: number } | null {
  let u0 = Infinity,
    u1 = -Infinity,
    v0 = Infinity,
    v1 = -Infinity
  for (const s of list) {
    const g = s.kind === 'poly' ? (s.grow ?? 0) : s.r
    for (const [u, v] of s.kind === 'circle' ? [s.c] : s.pts) {
      u0 = Math.min(u0, u - g)
      u1 = Math.max(u1, u + g)
      v0 = Math.min(v0, v - g)
      v1 = Math.max(v1, v + g)
    }
  }
  return u1 >= u0 ? { u0, u1, v0, v1 } : null
}

export function polyArea(p: P2[]) {
  let a = 0
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]
  return Math.abs(a) / 2
}

export const pathLength = (p: P2[]) => p.slice(1).reduce((x, q, i) => x + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0)

/** The first `t` (0..1) of a polyline by length. */
export function partialPath(p: P2[], t: number): P2[] {
  if (t >= 1) return p
  let left = Math.max(0, t) * pathLength(p)
  const out: P2[] = [p[0]]
  for (let i = 0; i + 1 < p.length; i++) {
    const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1])
    if (l >= left) {
      const k = l > 0 ? left / l : 0
      out.push([p[i][0] + (p[i + 1][0] - p[i][0]) * k, p[i][1] + (p[i + 1][1] - p[i][1]) * k])
      return out
    }
    left -= l
    out.push(p[i + 1])
  }
  return out
}

/** Catmull-Rom through the control points: the surgeon's curve, `n` samples per span. */
export function smoothPath(p: P2[], n = 8, closed = false): P2[] {
  const out: P2[] = []
  const m = p.length
  const at = (i: number) => (closed ? p[(i + m) % m] : p[Math.max(0, Math.min(m - 1, i))])
  const spans = closed ? m : m - 1
  for (let i = 0; i < spans; i++)
    for (let k = 0; k < n; k++) {
      const t = k / n,
        a = at(i - 1),
        b = at(i),
        c = at(i + 1),
        d = at(i + 2)
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)
      out.push([f(0), f(1)])
    }
  if (!closed) out.push(p[m - 1])
  return out
}

const circlePoly = (c: P2, ru: number, rv: number, a0 = 0, a1 = Math.PI * 2, n = 40): P2[] =>
  Array.from({ length: n + (a1 - a0 < Math.PI * 2 ? 1 : 0) }, (_, i) => [c[0] + ru * Math.cos(a0 + ((a1 - a0) * i) / n), c[1] + rv * Math.sin(a0 + ((a1 - a0) * i) / n)] as P2)

// ── Procedures ───────────────────────────────────────────────────────

export type ProcedureId = 'kocher' | 'frontal' | 'pterional' | 'trauma'
/** The opening steps of every procedure, then the steps only the trauma craniotomy has (`src/or/craniotomy`): preparation and closure. */
const OPENING_STEPS = ['mark', 'incision', 'flap', 'periost', 'muscle', 'burr', 'saw', 'boneoff', 'duracut', 'duraflap', 'arach'] as const
const TRAUMA_STEPS = ['drape', 'anaes', 'clips', 'main', 'duraclose', 'boneback', 'plates', 'skinclose'] as const
export type StepId = (typeof OPENING_STEPS)[number] | (typeof TRAUMA_STEPS)[number]

/** A flap of any layer: its outline (closed) and the base it folds about (the part of the outline left uncut). */
export interface FlapSpec {
  pts: P2[]
  hinge: [P2, P2]
}

export interface Procedure {
  id: ProcedureId
  name: L10n
  /** Which tangent is `v`: superior for lateral sites, toward the midline for sites near the vertex. */
  vAxis: 'superior' | 'medial'
  /** Right-sided site, MNI mm (the Kocher point comes from the skull). */
  siteMni: [number, number, number]
  type: 'linear' | 'flap'
  incision: P2[]
  /** Linear incisions: half width of the retracted wound, mm. */
  halfWidth: number
  muscle?: FlapSpec
  burrs: P2[]
  burrR: number
  /** Craniotomy outline; null = the burr hole is the whole bone opening. */
  bone: P2[] | null
  dura: FlapSpec[]
  arach: P2[]
  steps: StepId[]
  /** One thick flap: skin, galea, pericranium and temporalis are raised together (the trauma flap). */
  myo?: boolean
  /** A drape window that does not follow the incision (the incision is drawn by the surgeon inside it). */
  window?: P2[]
  /** Depth of each burr hole, 0..1 of the bone (default: all follow the step's progress). */
  burrDepth?: number[]
  /** Craniotome kerfs already cut (default: the bone outline, by the step's progress). */
  kerfs?: P2[][]
  /** Dural cuts already made (default: the outlines of the dural flaps). */
  duraCuts?: P2[][]
}

const LINEAR_STEPS: StepId[] = ['mark', 'incision', 'flap', 'periost', 'burr', 'duracut', 'duraflap', 'arach']

/** Cruciate dural opening in a burr hole: four leaves, each hinged on its outer edge. */
function cruciate(c: P2, r: number): FlapSpec[] {
  return [0, 1, 2, 3].map((i) => {
    const a0 = Math.PI / 4 + (i * Math.PI) / 2,
      a1 = a0 + Math.PI / 2
    const arc = circlePoly(c, r, r, a0, a1, 12)
    // The hinge is the tangent at the middle of the arc, so that the whole quarter folds up and out to the rim of the burr hole.
    const am = (a0 + a1) / 2,
      mid: P2 = [c[0] + r * Math.cos(am), c[1] + r * Math.sin(am)],
      t: P2 = [-Math.sin(am) * r * 0.7, Math.cos(am) * r * 0.7]
    return {
      pts: [c, ...arc],
      hinge: [
        [mid[0] - t[0], mid[1] - t[1]],
        [mid[0] + t[0], mid[1] + t[1]],
      ],
    }
  })
}

/**
 * Four dural leaves from two crossing cuts (the cruciate opening of a craniotomy): each leaf lies between two neighbouring arms and folds
 * about the line joining their ends. Null when the cuts do not cross.
 */
export function cruciateFromCuts(a: P2[], b: P2[], bone: P2[] | null = null): { x: P2; leaves: FlapSpec[] } | null {
  const hit = pathCrossing(a, b)
  if (!hit) return null
  const { p: x, i, j } = hit
  const arms: P2[][] = [a.slice(0, i + 1).reverse(), a.slice(i + 1), b.slice(0, j + 1).reverse(), b.slice(j + 1)].map((q) => [x, ...q])
  if (arms.some((q) => pathLength(q) < 3)) return null
  const ang = (q: P2[]) => Math.atan2(q[q.length - 1][1] - x[1], q[q.length - 1][0] - x[0])
  arms.sort((p, q) => ang(p) - ang(q))
  return {
    x,
    leaves: arms.map((p, k) => {
      const q = arms[(k + 1) % 4]
      const pe = p[p.length - 1],
        qe = q[q.length - 1]
      // Pulled on by its stay suture a leaf opens along a curve, not along the chord: the base bows toward the bone, short of its edge.
      const l = Math.hypot(qe[0] - pe[0], qe[1] - pe[1]) || 1
      const t: P2 = [(qe[0] - pe[0]) / l, (qe[1] - pe[1]) / l]
      const m: P2 = [(pe[0] + qe[0]) / 2, (pe[1] + qe[1]) / 2]
      let o: P2 = [-t[1], t[0]]
      if ((m[0] - x[0]) * o[0] + (m[1] - x[1]) * o[1] < 0) o = [-o[0], -o[1]]
      let h = Math.min(0.24 * l, 14)
      const arc = (k: number): P2[] =>
        Array.from({ length: 11 }, (_, i) => {
          const s = (i + 1) / 12
          const y = k * 4 * s * (1 - s)
          return [pe[0] + t[0] * l * s + o[0] * y, pe[1] + t[1] * l * s + o[1] * y]
        })
      const ring = bone && [...bone, bone[0]]
      const clear = (q: P2) => {
        if (!ring) return true
        if (!inPoly(q[0], q[1], bone!)) return false
        for (let i = 0; i + 1 < ring.length; i++) if (segDist(q[0], q[1], ring[i], ring[i + 1]) < 6) return false
        return true
      }
      while (h > 0.5 && !arc(h).every(clear)) h -= 0.5
      if (h <= 0.5) h = 0
      const base = h ? arc(h).reverse() : []
      const shift = (q: P2): P2 => [q[0] + o[0] * h, q[1] + o[1] * h]
      return { pts: [...p, ...(h ? base.slice().reverse() : []), ...q.slice(1).reverse()], hinge: [shift(pe), shift(qe)] }
    }),
  }
}

/** First crossing of two polylines: the point and the segment index in each. */
export function pathCrossing(a: P2[], b: P2[]): { p: P2; i: number; j: number } | null {
  for (let i = 0; i + 1 < a.length; i++)
    for (let j = 0; j + 1 < b.length; j++) {
      const [p, p2, q, q2] = [a[i], a[i + 1], b[j], b[j + 1]]
      const rx = p2[0] - p[0],
        ry = p2[1] - p[1],
        sx = q2[0] - q[0],
        sy = q2[1] - q[1]
      const d = rx * sy - ry * sx
      if (Math.abs(d) < 1e-9) continue
      const t = ((q[0] - p[0]) * sy - (q[1] - p[1]) * sx) / d,
        w = ((q[0] - p[0]) * ry - (q[1] - p[1]) * rx) / d
      if (t >= 0 && t <= 1 && w >= 0 && w <= 1) return { p: [p[0] + rx * t, p[1] + ry * t], i, j }
    }
  return null
}

const FRONTAL_INCISION = smoothPath(
  [
    [-31, -30],
    [-35, -8],
    [-33, 16],
    [-19, 32],
    [0, 37],
    [20, 32],
    [33, 16],
    [35, -8],
    [31, -30],
  ],
  8,
)
const PTERIONAL_INCISION = smoothPath(
  [
    [6, -58],
    [-13, -34],
    [-31, -17],
    [-43, 7],
    [-40, 32],
    [-19, 49],
    [9, 52],
    [34, 42],
    [58, 23],
  ],
  8,
)
const FRONTAL_BONE = smoothPath(
  [
    [-22, -15],
    [-23, 8],
    [-17, 21],
    [2, 24],
    [20, 19],
    [24, 2],
    [20, -15],
    [0, -19],
  ],
  6,
  true,
)
const PTERIONAL_BONE = smoothPath(
  [
    [-22, -6],
    [-18, 17],
    [-3, 26],
    [16, 22],
    [25, 7],
    [22, -9],
    [4, -14],
    [-12, -13],
  ],
  6,
  true,
)

/** A C-shaped dural flap `inset` mm inside the craniotomy, hinged on the straight base. */
function cFlap(base: [P2, P2], arc: P2[]): FlapSpec[] {
  const curve = smoothPath([base[0], ...arc, base[1]], 6)
  return [{ pts: curve, hinge: [base[1], base[0]] }]
}

/**
 * Frontotemporal trauma flap, patch mm (u anterior, v superior), placed on the head's own landmarks: the reversed question mark starts about
 * a centimetre in front of the tragus, above the zygoma and behind the superficial temporal artery, passes over the ear, sweeps back over the
 * parietal boss and forward to the hairline.
 */
export const TRAUMA_INCISION = smoothPath(
  [
    [-34, -66],
    [-35, -50],
    [-46, -33],
    [-66, -18],
    [-78, 4],
    [-78, 30],
    [-62, 54],
    [-34, 68],
    [0, 73],
    [34, 68],
    [58, 56],
    [70, 40],
  ],
  8,
)
export const TRAUMA_BURRS: P2[] = [
  [-2, -11],
  [-40, -24],
  [-63, 20],
  [-24, 58],
  [34, 54],
]
const TRAUMA_BONE = smoothPath(
  [
    [-2, -11],
    [-18, -26],
    [-40, -24],
    [-58, -6],
    [-63, 20],
    [-52, 46],
    [-24, 58],
    [8, 60],
    [34, 54],
    [44, 36],
    [19, 11],
  ],
  6,
  true,
)
export const TRAUMA_DURA_CUTS: [P2[], P2[]] = [
  smoothPath(
    [
      [-53, 14],
      [-12, 17],
      [32, 32],
    ],
    12,
  ),
  smoothPath(
    [
      [-9, 50],
      [-12, 17],
      [-21, -18],
    ],
    12,
  ),
]

export const PROCEDURES: Record<ProcedureId, Procedure> = {
  kocher: {
    id: 'kocher',
    name: { uz: 'Kocher teshigi (EVD)', en: 'Kocher burr hole (EVD)' },
    vAxis: 'medial',
    siteMni: [25, 40, 55],
    type: 'linear',
    incision: [
      [-18, 0],
      [18, 0],
    ],
    halfWidth: 12,
    burrs: [[0, 0]],
    burrR: 7,
    bone: null,
    dura: cruciate([0, 0], 5.6),
    arach: circlePoly([0, 0], 2.2, 3.2),
    steps: LINEAR_STEPS,
  },
  frontal: {
    id: 'frontal',
    name: { uz: 'Peshona kraniotomiyasi', en: 'Frontal craniotomy' },
    vAxis: 'medial',
    siteMni: [34, 34, 52],
    type: 'flap',
    incision: FRONTAL_INCISION,
    halfWidth: 0,
    burrs: [
      [-17, 19],
      [-20, -13],
    ],
    burrR: 5.5,
    bone: FRONTAL_BONE,
    // Based medially, toward the superior sagittal sinus (+v).
    dura: cFlap(
      [
        [-16, 17],
        [16, 17],
      ],
      [
        [-18, 2],
        [-15, -11],
        [0, -14],
        [15, -11],
        [18, 2],
      ],
    ),
    arach: circlePoly([0, -1], 4, 10),
    steps: ['mark', 'incision', 'flap', 'periost', 'burr', 'saw', 'boneoff', 'duracut', 'duraflap', 'arach'],
  },
  pterional: {
    id: 'pterional',
    name: { uz: 'Pterional kraniotomiya', en: 'Pterional craniotomy' },
    vAxis: 'superior',
    siteMni: [54, 14, 20],
    type: 'flap',
    incision: PTERIONAL_INCISION,
    halfWidth: 0,
    muscle: {
      pts: smoothPath(
        [
          [-9, -34],
          [-27, -14],
          [-34, 9],
          [-26, 29],
          [-4, 33],
          [20, 29],
          [33, 13],
          [30, -10],
          [17, -19],
          [3, -34],
        ],
        5,
        true,
      ),
      hinge: [
        [3, -34],
        [30, -13],
      ],
    },
    burrs: [
      [21, 9],
      [-17, -5],
      [-12, 17],
    ],
    burrR: 5.5,
    bone: PTERIONAL_BONE,
    // Based anteroinferiorly, on the sphenoid ridge.
    dura: cFlap(
      [
        [-6, -9],
        [20, 2],
      ],
      [
        [-15, 0],
        [-13, 13],
        [-1, 20],
        [13, 17],
        [19, 10],
      ],
    ),
    arach: [
      [-8, 5],
      [-1, 9],
      [8, 12],
      [9, 9],
      [0, 5],
      [-7, 2],
    ],
    steps: ['mark', 'incision', 'flap', 'periost', 'muscle', 'burr', 'saw', 'boneoff', 'duracut', 'duraflap', 'arach'],
  },
  trauma: {
    id: 'trauma',
    name: { uz: 'Travma kraniotomiyasi', en: 'Trauma craniotomy' },
    vAxis: 'superior',
    siteMni: [66, -4, 14],
    type: 'flap',
    incision: TRAUMA_INCISION,
    window: TRAUMA_INCISION,
    myo: true,
    halfWidth: 0,
    burrs: TRAUMA_BURRS,
    burrR: 6,
    bone: TRAUMA_BONE,
    dura: cruciateFromCuts(...TRAUMA_DURA_CUTS, TRAUMA_BONE)!.leaves,
    duraCuts: TRAUMA_DURA_CUTS,
    arach: [],
    steps: ['drape', 'anaes', 'incision', 'clips', 'flap', 'burr', 'saw', 'boneoff', 'duracut', 'duraflap', 'main', 'duraclose', 'boneback', 'plates', 'skinclose'],
  },
}

// ── State ────────────────────────────────────────────────────────────

export type Progress = Record<StepId, number>

const ALL_STEPS: StepId[] = [...OPENING_STEPS, ...TRAUMA_STEPS]
export const zeroProgress = () => Object.fromEntries(ALL_STEPS.map((s) => [s, 0])) as Progress

/** Every step before `step` complete, `step` at `p`, later ones untouched. */
export function progressAt(proc: Procedure, step: StepId, p = 1): Progress {
  const out = zeroProgress()
  const k = proc.steps.indexOf(step)
  proc.steps.forEach((s, i) => (out[s] = i < k ? 1 : i === k ? Math.max(0, Math.min(1, p)) : 0))
  // Closing runs the opening backwards, layer by layer.
  if (proc.myo) {
    out.duraflap *= 1 - out.duraclose
    out.boneoff *= 1 - out.boneback
    out.flap *= 1 - out.skinclose
  }
  return out
}

/** Half width of the open incision before the flap is turned, patch mm: the wound gapes, more once the clips hold its edges. */
export const gapeMm = (p: Progress) => (p.incision > 0 ? (1.3 + 2.1 * p.clips) * (1 - p.skinclose) : 0)

export const BONE_KERF_MM = 1.2

/** The shapes open in each layer for a given progress. */
export interface Openings {
  skin: Shape[]
  periost: Shape[]
  bone: Shape[]
  /** The burr holes alone (they notch the bone flap). */
  burrs: Shape[]
  dura: Shape[]
  arach: Shape[]
  /** Not progress-dependent: the drape window (the drape itself is a mesh that can be hidden), and where the local membranes replace the global ones. */
  drape: Shape[]
  footprint: Shape[]
}

export function openings(proc: Procedure, p: Progress): Openings {
  const flapPoly: Shape = { kind: 'poly', pts: proc.incision }
  const linear = proc.type === 'linear'
  const boneShapes: Shape[] = []
  if (p.burr > 0) proc.burrs.forEach((c, i) => (proc.burrDepth ? proc.burrDepth[i] > 0 : true) && boneShapes.push({ kind: 'circle', c, r: proc.burrR }))
  if (proc.bone) {
    if (proc.kerfs) for (const k of p.saw > 0 ? proc.kerfs : []) boneShapes.push({ kind: 'path', pts: k, r: BONE_KERF_MM / 2 })
    else if (p.saw > 0) boneShapes.push({ kind: 'path', pts: partialPath([...proc.bone, proc.bone[0]], p.saw), r: BONE_KERF_MM / 2 })
    if (p.boneoff > 0) boneShapes.push({ kind: 'poly', pts: proc.bone })
  }
  const arachScale = p.arach
  const ac = proc.arach.reduce((a, q) => [a[0] + q[0] / proc.arach.length, a[1] + q[1] / proc.arach.length] as P2, [0, 0] as P2)
  const boneFoot: Shape[] = proc.bone ? [{ kind: 'poly', pts: proc.bone, grow: 5 }] : proc.burrs.map((c) => ({ kind: 'circle', c, r: proc.burrR + 4 }))
  const gape = proc.myo ? gapeMm(p) : 0
  const cut: Shape[] = gape > 0.05 ? [{ kind: 'path', pts: partialPath(proc.incision, p.incision), r: gape }] : []
  return {
    skin: proc.myo ? [...(p.flap > 0 ? [flapPoly] : []), ...cut] : p.flap > 0 ? (linear ? [{ kind: 'path', pts: proc.incision, r: proc.halfWidth * p.flap }] : [flapPoly]) : [],
    periost: proc.myo
      ? p.flap > 0
        ? [{ kind: 'poly', pts: proc.incision, grow: -2.5 }]
        : []
      : p.periost > 0
        ? linear
          ? [{ kind: 'path', pts: proc.incision, r: (proc.halfWidth - 2.5) * p.periost }]
          : [{ kind: 'poly', pts: proc.incision, grow: -3.5 }]
        : [],
    burrs: p.burr > 0 ? proc.burrs.map((c) => ({ kind: 'circle', c, r: proc.burrR }) as Shape) : [],
    bone: boneShapes,
    dura: p.duraflap > 0 ? proc.dura.map((f) => ({ kind: 'poly', pts: f.pts }) as Shape) : [],
    arach: arachScale > 0 ? [{ kind: 'poly', pts: proc.arach.map((q) => [ac[0] + (q[0] - ac[0]) * arachScale, ac[1] + (q[1] - ac[1]) * arachScale] as P2) }] : [],
    drape: linear ? [{ kind: 'path', pts: proc.incision, r: 24 }] : [{ kind: 'poly', pts: proc.window ?? proc.incision, grow: 13 }],
    footprint: boneFoot,
  }
}

// ── Planning numbers ─────────────────────────────────────────────────

/** Measured on the real surfaces (`OperativeField.planNumbers`). */
export interface PlanNumbers {
  incisionMm: number
  /** Flap base width and height (farthest point of the flap from its base), mm; null for linear incisions. */
  baseMm: number | null
  heightMm: number | null
  skinAreaMm2: number
  boneAreaMm2: number
  duraAreaMm2: number
}
