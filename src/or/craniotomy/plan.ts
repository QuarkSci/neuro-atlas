import { PROCEDURES, inPoly, pathCrossing, pathLength, segDist, type P2, type Procedure, type StepId } from '../anatomy/exposure'
import type { OperativeField } from '../anatomy/operativeField'
import type { L10n } from '../types'

/**
 * The trauma craniotomy as data: the superficial temporal artery on the patch, the limits the simulator judges by, and the checks that turn
 * the surgeon's own lines into measurements and consequences. Patch coordinates are the field's (u anterior, v superior); every millimetre
 * that is shown to the learner is measured on the real surfaces (`OperativeField.arcMm`, `areaMm2`, `sinusMm`).
 */

/**
 * Superficial temporal artery (patch mm). The atlas has no such vessel, so its course is drawn from published anatomy on the head's landmarks:
 * about 16.7 mm in front of the tragus and 2.7 mm wide at the zygomatic arch, bifurcating above the arch in 74 % (Pinar & Govsa 2006,
 * doi:10.1007/s00276-006-0094-z). Approximate: a real patient's artery is marked with a Doppler probe.
 */
export const STA: { id: 'trunk' | 'frontal' | 'parietal'; pts: P2[]; r: number }[] = [
  {
    id: 'trunk',
    r: 1.35,
    pts: [
      [-30, -86],
      [-26, -72],
      [-24, -58],
      [-20, -46],
      [-18, -38],
    ],
  },
  {
    id: 'frontal',
    r: 0.95,
    pts: [
      [-18, -38],
      [-8, -28],
      [2, -14],
      [14, -2],
      [26, 6],
      [38, 18],
      [52, 28],
      [66, 34],
    ],
  },
  {
    id: 'parietal',
    r: 0.9,
    pts: [
      [-18, -38],
      [-22, -20],
      [-20, 0],
      [-26, 22],
      [-25, 44],
      [-30, 72],
    ],
  },
]

/** Design limits of the simulator (teaching values, not guidelines, unless a source is named). */
export const LIMITS = {
  /** Flap height ÷ base width above which the flap's blood supply is flagged. Approximate teaching value. */
  ratio: 1.2,
  baseMm: 70,
  /** Incision closer than this to the arterial trunk / frontal branch. */
  staMm: 4,
  /** Bone edge to the superior sagittal sinus, mm (approximate: lacunae and bridging veins lie beside it). */
  sinusMm: 20,
  /** Neighbouring burr holes farther apart than this make the dura hard to strip between them (approximate). */
  holeGapMm: 85,
  /** Craniotome footplate faster than this, mm/s, for `sawRunMm`: it does not ride on the dura any more (design value). */
  sawMmS: 120,
  sawRunMm: 12,
  /** Dural cut closer than this to the bone edge leaves no cuff to sew (approximate). */
  duraCuffMm: 4,
  /** Bone window smaller than this share of the planned one. */
  boneShare: 0.6,
  duraShare: 0.3,
  /** A burr without a clutch held this long after the inner table gives way, s. */
  plungeS: 0.25,
} as const

/** Real drilling numbers of the sim: seconds for a perforator to cross the bone (design value). */
export const DRILL_S = 1.7

export type FaultId =
  'sta' | 'staParietal' | 'staNear' | 'narrow' | 'ratio' | 'midline' | 'plunge' | 'tilt' | 'gap' | 'sawFast' | 'sinus' | 'smallBone' | 'duraEdge' | 'mma' | 'smallDura'

export interface Fault {
  id: FaultId
  step: StepId
  /** `error` costs the patient something; `warn` makes the next step harder; `note` is expected and handled. */
  level: 'error' | 'warn' | 'note'
  value?: number
  /** Where it happened (patch mm), for the mark in the field. */
  at?: P2
}

export const FAULT_TEXT: Record<FaultId, { what: L10n; then: L10n }> = {
  sta: {
    what: { uz: 'Yuza chakka arteriyasi kesildi', en: 'Superficial temporal artery cut' },
    then: {
      uz: 'Qon ketadi; loskutning asosiy qon ta’minoti yo‘qoladi: ishemiya va yara ochilishi xavfi.',
      en: 'Bleeding; the flap loses its main supply: risk of ischaemia and wound breakdown.',
    },
  },
  staParietal: {
    what: { uz: 'Arteriyaning parietal tarmog‘i kesma yo‘lida', en: 'Parietal branch lies in the incision' },
    then: {
      uz: 'Bu kesmada kutiladi: tarmoq bog‘lanadi, asosiy tana va peshona tarmog‘i saqlanadi.',
      en: 'Expected with this incision: it is tied; the trunk and frontal branch are kept.',
    },
  },
  staNear: {
    what: { uz: 'Kesma arteriyaga juda yaqin', en: 'Incision very close to the artery' },
    then: { uz: 'Koagulyatsiya yoki klips arteriyani siqib qo‘yishi mumkin.', en: 'Coagulation or a clip may close the artery.' },
  },
  narrow: {
    what: { uz: 'Loskut asosi tor', en: 'Narrow flap base' },
    then: { uz: 'Loskut uchiga qon kam boradi: chetida nekroz xavfi.', en: 'Little blood reaches the tip: risk of edge necrosis.' },
  },
  ratio: {
    what: { uz: 'Loskut asosiga nisbatan uzun', en: 'Flap too long for its base' },
    then: { uz: 'Balandlik:asos nisbati katta: uchi ishemiyaga uchraydi.', en: 'High height-to-base ratio: the tip becomes ischaemic.' },
  },
  midline: {
    what: { uz: 'Kesma o‘rta chiziqqa yaqin', en: 'Incision close to the midline' },
    then: { uz: 'Ostida sagittal sinus: keyingi qadamlarda suyakni sinusdan uzoqroq kesing.', en: 'The sagittal sinus lies beneath: keep the bone cuts away from it.' },
  },
  plunge: {
    what: { uz: 'Burg‘u ichkariga o‘tib ketdi', en: 'The burr plunged' },
    then: {
      uz: 'Dura yirtildi, ostidagi po‘stloq lat yeyishi mumkin: teshik kengaytirilib, dura tikiladi.',
      en: 'Dural tear and possible cortical contusion: widen the hole and repair the dura.',
    },
  },
  tilt: {
    what: { uz: 'Perforator qiya tutildi', en: 'Perforator held at an angle' },
    then: {
      uz: 'Avtomatik to‘xtash ishonchsiz bo‘ladi, teshik bir tomonda oldin ochiladi: dura yirtilishi mumkin.',
      en: 'The clutch becomes unreliable and one side opens first: the dura may be torn.',
    },
  },
  gap: {
    what: { uz: 'Teshiklar orasi katta', en: 'Burr holes far apart' },
    then: { uz: 'Durani suyakdan ajratish qiyin: kraniotom uni yirtishi mumkin.', en: 'The dura is hard to strip between them: the craniotome may tear it.' },
  },
  sawFast: {
    what: { uz: 'Kraniotom juda tez yurdi', en: 'Craniotome pushed too fast' },
    then: { uz: 'Himoya oyoqchasi durani yirtdi: yirtiq topilib tikiladi, aks holda likvor oqadi.', en: 'The footplate tore the dura: find and repair it, or CSF will leak.' },
  },
  sinus: {
    what: { uz: 'Suyak kesmasi sagittal sinusga yaqin', en: 'Bone cut close to the sagittal sinus' },
    then: { uz: 'Sinus yoki ko‘prik venalar yirtilsa: kuchli venoz qon ketish va havo emboliyasi.', en: 'A torn sinus or bridging vein: brisk venous bleeding and air embolism.' },
  },
  smallBone: {
    what: { uz: 'Suyak oynasi kichik', en: 'Bone window too small' },
    then: {
      uz: 'Travmada chakka va peshona qutblari ko‘rinmay qoladi, shishgan miya chetga qisiladi.',
      en: 'In trauma the temporal and frontal poles stay hidden and a swollen brain herniates at the edge.',
    },
  },
  duraEdge: {
    what: { uz: 'Dura suyak chetigacha kesildi', en: 'Dura cut up to the bone edge' },
    then: { uz: 'Tikish uchun hoshiya qolmadi: yopishda yamoq kerak, likvor oqishi xavfi.', en: 'No cuff left to sew: closure needs a graft, with a risk of CSF leak.' },
  },
  mma: {
    what: { uz: 'O‘rta meningeal arteriya tarmog‘i kesildi', en: 'Middle meningeal branch cut' },
    then: { uz: 'Duradan qon ketadi: tarmoq kesishdan oldin koagulyatsiya qilinadi.', en: 'Dural bleeding: the branch is coagulated before it is crossed.' },
  },
  smallDura: {
    what: { uz: 'Dura ochilishi kichik', en: 'Small dural opening' },
    then: { uz: 'Miya yuzasi yetarli ko‘rinmaydi.', en: 'Too little of the brain surface is seen.' },
  },
}

export const REFS = [
  'Pinar & Govsa 2006, doi:10.1007/s00276-006-0094-z',
  'Vogel et al. 2011 (perforator 9/1652 = 0.54 %), doi:10.3171/2011.3.JNS101310',
  'Brown et al. 2024, doi:10.1007/s10143-024-02307-1',
  'Khawari et al. 2023, doi:10.1007/s00701-023-05620-8',
] as const

// ── What the surgeon made ────────────────────────────────────────────

export interface Hole {
  c: P2
  depth: number
  tool: 'perforator' | 'burr'
  /** How far the tip went past the inner table, mm. */
  pastMm: number
}

/** One craniotome pass: from a hole (or the end of an unfinished pass) to a hole; `to` null while it ends in the bone. */
export interface Kerf {
  from: number
  to: number | null
  pts: P2[]
  fast: P2 | null
}

/** The closed loop of kerfs, if there is one: holes joined by passes. Returns the outline of the bone flap. */
export function closedLoop(holes: Hole[], kerfs: Kerf[]): P2[] | null {
  const done = kerfs.filter((k) => k.to !== null)
  // A pass from a hole back to the same hole is a loop on its own.
  for (const k of done) if (k.from === k.to && pathLength(k.pts) > 60) return k.pts.slice(0, -1)
  // Walk: find a cycle by depth-first search over the passes.
  const walk = (node: number, start: number, used: number[], path: P2[]): P2[] | null => {
    for (let i = 0; i < done.length; i++) {
      if (used.includes(i)) continue
      const k = done[i]
      const next = k.from === node ? k.to! : k.to === node ? k.from : -1
      if (next < 0 || next === node) continue
      const pts = k.from === node ? k.pts : k.pts.slice().reverse()
      const p = [...path, ...pts.slice(path.length ? 1 : 0)]
      if (next === start && used.length >= 1) return p.slice(0, -1)
      const r = walk(next, start, [...used, i], p)
      if (r) return r
    }
    return null
  }
  for (let i = 0; i < holes.length; i++) {
    const r = walk(i, i, [], [])
    if (r && r.length > 8) return r
  }
  return null
}

const distToPath = (q: P2, p: P2[]) => {
  let d = Infinity
  for (let i = 0; i + 1 < p.length; i++) d = Math.min(d, segDist(q[0], q[1], p[i], p[i + 1]))
  return d
}

/** Even spacing and one smoothing pass: a hand-drawn line without the mouse's stair-steps (its ends stay where they are). */
export function tidy(p: P2[], step = 2.5): P2[] {
  if (p.length < 3) return p
  const out: P2[] = [p[0]]
  let acc = 0
  for (let i = 1; i < p.length; i++) {
    let a = p[i - 1]
    let l = Math.hypot(p[i][0] - a[0], p[i][1] - a[1])
    while (acc + l >= step) {
      const t = (step - acc) / l
      a = [a[0] + (p[i][0] - a[0]) * t, a[1] + (p[i][1] - a[1]) * t]
      out.push(a)
      l = Math.hypot(p[i][0] - a[0], p[i][1] - a[1])
      acc = 0
    }
    acc += l
  }
  const end = p[p.length - 1]
  const last = out[out.length - 1]
  if (Math.hypot(end[0] - last[0], end[1] - last[1]) > step * 0.4) out.push(end)
  else out[out.length - 1] = end
  for (let k = 0; k < 2; k++) {
    const s = out.map((q) => [...q] as P2)
    for (let i = 1; i < out.length - 1; i++) out[i] = [(s[i - 1][0] + 2 * s[i][0] + s[i + 1][0]) / 4, (s[i - 1][1] + 2 * s[i][1] + s[i + 1][1]) / 4]
  }
  return out
}

export const selfCrosses = (p: P2[]) => {
  for (let i = 0; i + 3 < p.length; i++) if (pathCrossing([p[i], p[i + 1]], p.slice(i + 2))) return true
  return false
}

/** Minimum distance between a path and the artery's trunk / frontal branch on the skin, mm (0 when it is crossed). */
export function staDistance(f: OperativeField, path: P2[]): { mm: number; at: P2; cut: 'trunk' | 'frontal' | null; parietal: P2 | null } {
  let best = Infinity,
    at: P2 = path[0],
    cut: 'trunk' | 'frontal' | null = null,
    parietal: P2 | null = null
  for (const s of STA) {
    const x = pathCrossing(path, s.pts)
    if (s.id === 'parietal') {
      parietal = x?.p ?? null
      continue
    }
    if (x) {
      cut = s.id
      best = 0
      at = x.p
      continue
    }
    if (cut) continue
    for (const q of path) {
      const d = distToPath(q, s.pts)
      if (d < best) ((best = d), (at = q))
    }
  }
  // Patch → skin millimetres at that place.
  const scale = best > 0 ? f.arcMm([at, [at[0] + 1.5, at[1]]], 'scalp') / 1.5 : 1
  return { mm: best * scale, at, cut, parietal }
}

/** Does a path cross a branch of the middle meningeal artery painted on the dura? Returns the first place. */
export function crossesArtery(f: OperativeField, path: P2[]): P2 | null {
  const tri = f.arteries
  for (let i = 0; i + 1 < path.length; i++) {
    const m: P2 = [(path[i][0] + path[i + 1][0]) / 2, (path[i][1] + path[i + 1][1]) / 2]
    for (let k = 0; k < tri.length; k += 6) {
      if (Math.abs(tri[k] - m[0]) > 3 || Math.abs(tri[k + 1] - m[1]) > 3) continue
      const t: P2[] = [
        [tri[k], tri[k + 1]],
        [tri[k + 2], tri[k + 3]],
        [tri[k + 4], tri[k + 5]],
      ]
      if (inPoly(m[0], m[1], t) || t.some((q, j) => pathCrossing([path[i], path[i + 1]], [q, t[(j + 1) % 3]]))) return m
    }
  }
  return null
}

/** Smallest distance from the points of `path` to the outline `ring`, mm on the bone. */
export function edgeDistance(f: OperativeField, path: P2[], ring: P2[]): { mm: number; at: P2 } {
  const closed = [...ring, ring[0]]
  let best = Infinity,
    at: P2 = path[0]
  for (const q of path) {
    const d = inPoly(q[0], q[1], ring) ? distToPath(q, closed) : 0
    if (d < best) ((best = d), (at = q))
  }
  return { mm: (best * f.arcMm([at, [at[0] + 1.5, at[1]]], 'bone')) / 1.5, at }
}

/** The plan on the flap that was really cut: points closer than `margin` patch mm to the edge of the skin opening move inward. */
export function fitInside(shape: P2[], skin: P2[], margin: number, closedShape = true): P2[] {
  const closed = [...skin, skin[0]]
  const depth = (q: P2) => (inPoly(q[0], q[1], skin) ? distToPath(q, closed) : -distToPath(q, closed))
  let moved = false
  const push = (q: P2): P2 => {
    let p = q
    for (let k = 0; k < 60 && depth(p) < margin; k++) {
      const e = 0.5
      const gu = depth([p[0] + e, p[1]]) - depth([p[0] - e, p[1]]),
        gv = depth([p[0], p[1] + e]) - depth([p[0], p[1] - e])
      const l = Math.hypot(gu, gv) || 1
      p = [p[0] + (gu / l) * 0.8, p[1] + (gv / l) * 0.8]
      moved = true
    }
    return p
  }
  let out = shape.map(push)
  if (!moved) return shape
  // The pushed stretch is smoothed, then held inside once more.
  const n = out.length
  for (let k = 0; k < 3; k++)
    out = out.map((q, i) => {
      if (!closedShape && (i === 0 || i === n - 1)) return q
      const a = out[(i + n - 1) % n],
        b = out[(i + 1) % n]
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]
    })
  return out.map(push)
}

export const PLAN: Procedure = PROCEDURES.trauma
/** Steps the surgeon does by hand; the others are a button. */
export const MANUAL: StepId[] = ['incision', 'burr', 'saw', 'duracut']
