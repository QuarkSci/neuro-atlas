import index from './stroke-index.json'
import type { L10n } from './types'

/**
 * Occlusion of a cerebral artery.
 *
 * The arteries are five trees of ~1 mm slices numbered depth-first over all of them: everything fed through slice n
 * carries a number in [n, last(n)]. Each voxel of the brain carries the number of the slice that feeds it, so the tissue
 * lost to a clot is one range test, here and in the shader (src/scene/strokeLink.ts). Made by
 * pipeline/tools/arterial_territories.py; the tree is loaded when the section is first opened.
 */
export type ArteryId = 'ica' | 'mca' | 'aca' | 'acha' | 'pca' | 'ba' | 'pons' | 'sca' | 'aica' | 'pica'
export type StrokeSide = 'left' | 'right'
type V3 = [number, number, number]

export interface Slice {
  first: number
  last: number
  piece: number
  mni: V3
  r: number
}
interface Stop {
  slice: number
  /** Way along the vessel from where the route starts, mm. */
  mm: number
}
interface Region {
  total: number
  ids: Int32Array
  /** Voxels fed by the first k ids. */
  sum: Int32Array
}
export interface StrokeTree {
  size: V3
  origin: V3
  step: number
  pieces: string[]
  /** Second copies of an artery in the source model → the one that is in the tree. */
  twins: Record<string, string>
  slices: Slice[]
  routes: Record<string, Record<string, Record<string, Stop[]>>>
  regions: Map<string, Region>
}

let tree: StrokeTree | null = null
let asked: Promise<StrokeTree> | null = null
/** The tree, once loadTree() has come back. */
export const strokeTree = () => tree
export function loadTree() {
  return (asked ??= import('./stroke-tree.json').then(
    ({ default: raw }) => {
      const regions = new Map<string, Region>()
      for (const [key, r] of Object.entries(raw.regions as Record<string, { total: number; at: number[] }>)) {
        const n = r.at.length / 2
        const ids = new Int32Array(n),
          sum = new Int32Array(n + 1)
        for (let i = 0; i < n; i++) {
          ids[i] = (i ? ids[i - 1] : 0) + r.at[i * 2]
          sum[i + 1] = sum[i] + r.at[i * 2 + 1]
        }
        regions.set(key, { total: r.total, ids, sum })
      }
      const routes: StrokeTree['routes'] = {}
      for (const [a, sides] of Object.entries(raw.routes as unknown as Record<string, Record<string, Record<string, [number, number][]>>>)) {
        routes[a] = {}
        for (const [s, branches] of Object.entries(sides))
          routes[a][s] = Object.fromEntries(Object.entries(branches).map(([b, list]) => [b, list.map(([slice, mm]) => ({ slice, mm }))]))
      }
      return (tree = {
        size: raw.size as V3,
        origin: raw.origin as V3,
        step: raw.step,
        pieces: raw.pieces,
        twins: raw.twins,
        slices: (raw.slices as number[][]).map(([last, piece, x, y, z, r], i) => ({ first: i + 1, last, piece, mni: [x, y, z], r })),
        routes,
        regions,
      })
    },
    (e) => {
      asked = null
      throw e
    },
  ))
}

/** A cut through the model or a look at its surface, in MNI terms. */
export interface StrokeView {
  /** The cut: axis, position, and which side of it stays (−1: the smaller values). */
  cut?: { axis: 0 | 1 | 2; at: number; keep: -1 | 1 }
  /** From the brain to the eye. */
  dir: V3
  centre: V3
  size: V3
  /** The cerebrum would cover it. */
  low?: boolean
}
interface Artery {
  abbr: string
  name: L10n
  group: 'front' | 'back'
  branches: Record<string, L10n>
  /** What the atlas does not have, and what was done instead. */
  gap?: L10n
  surface: (s: -1 | 1) => StrokeView
  cut: (s: -1 | 1) => StrokeView
  opens?: 'cut'
}
const lateral = (s: -1 | 1): StrokeView => ({ dir: [s, 0.12, 0.1], centre: [40 * s, -16, 8], size: [20, 176, 122] })
const medial = (s: -1 | 1): StrokeView => ({ cut: { axis: 0, at: 1.3 * s, keep: s }, dir: [-s, 0.1, 0.08], centre: [10 * s, -16, 8], size: [20, 176, 122] })
const coronal = (at: number) => (): StrokeView => ({ cut: { axis: 1, at, keep: -1 }, dir: [-0.12, 1, 0.06], centre: [0, at, 8], size: [150, 20, 118] })
const lowAxial = (at: number) => (): StrokeView => ({ cut: { axis: 2, at, keep: -1 }, dir: [0, -0.3, 1], centre: [0, -45, at], size: [118, 92, 10] })
const belowFront: StrokeView = { dir: [0, 0.55, -0.84], centre: [0, -18, -20], size: [146, 176, 60] }

export const ARTERIES: Record<ArteryId, Artery> = {
  ica: {
    abbr: 'ICA',
    name: { en: 'Internal carotid, its end', uz: 'Ichki uyqu arteriyasi, oxirgi qismi' },
    group: 'front',
    branches: { top: { en: 'Trunk', uz: 'Tana' } },
    gap: {
      en: 'Blood coming over the circle of Willis is not counted. When the anterior communicating artery is open, the anterior cerebral territory is often spared.',
      uz: "Villiz halqasi orqali keladigan qon hisobga olinmagan. Oldingi tutashtiruvchi arteriya ochiq bo'lsa, oldingi miya arteriyasi hududi ko'pincha saqlanadi.",
    },
    surface: lateral,
    cut: coronal(1),
  },
  mca: {
    abbr: 'MCA',
    name: { en: 'Middle cerebral artery', uz: "O'rta miya arteriyasi" },
    group: 'front',
    branches: {
      central: { en: 'Central', uz: 'Markaziy' },
      prefrontal: { en: 'Frontal', uz: 'Peshona' },
      angular: { en: 'Parietal', uz: 'Tepa' },
      temporal: { en: 'Temporal', uz: 'Chakka' },
      deep: { en: 'Deep', uz: 'Chuqur' },
    },
    surface: lateral,
    cut: coronal(1),
  },
  aca: {
    abbr: 'ACA',
    name: { en: 'Anterior cerebral artery', uz: 'Oldingi miya arteriyasi' },
    group: 'front',
    branches: {
      paracentral: { en: 'Paracentral', uz: 'Parasentral' },
      frontal: { en: 'Medial frontal', uz: 'Ichki peshona' },
      orbital: { en: 'Orbital', uz: 'Orbital' },
      deep: { en: 'Deep', uz: 'Chuqur' },
    },
    gap: {
      en: 'The atlas has no frontopolar branch and none reaching the superior parietal lobule; their tissue is given to the nearest branch.',
      uz: "Atlasda peshona qutbi shoxi va yuqori tepa bo'lakchasiga boradigan shox yo'q; ularning to'qimasi eng yaqin shoxga berilgan.",
    },
    surface: medial,
    cut: coronal(20),
  },
  acha: {
    abbr: 'AChA',
    name: { en: 'Anterior choroidal artery', uz: 'Oldingi xorioid arteriya' },
    group: 'front',
    branches: { capsule: { en: 'Internal capsule', uz: 'Ichki kapsula' }, choroid: { en: 'Choroid plexus', uz: 'Xorioid chigal' } },
    gap: {
      en: 'The atlas has no uncal or hippocampal branches; the head of the hippocampus is given to this artery by its position.',
      uz: "Atlasda bu arteriyaning gippokamp shoxlari yo'q; gippokamp boshi joylashuviga qarab shu arteriyaga berilgan.",
    },
    surface: medial,
    cut: coronal(-14),
    opens: 'cut',
  },
  pca: {
    abbr: 'PCA',
    name: { en: 'Posterior cerebral artery', uz: 'Orqa miya arteriyasi' },
    group: 'back',
    branches: {
      calcarine: { en: 'Visual', uz: "Ko'rish" },
      splenial: { en: 'Splenial', uz: 'Splenial' },
      thalamic: { en: 'Thalamic', uz: 'Talamus' },
      midbrain: { en: 'Midbrain', uz: "O'rta miya" },
    },
    gap: {
      en: 'The atlas has no temporal, hippocampal, parieto-occipital or lateral choroidal branches; their tissue is given to the main trunk and the calcarine artery.',
      uz: "Atlasda chakka, gippokamp, tepa-ensa va yon xorioid shoxlari yo'q; ularning to'qimasi asosiy tana va pix egati arteriyasiga berilgan.",
    },
    surface: medial,
    cut: () => ({ cut: { axis: 2, at: 4, keep: -1 }, dir: [0, -0.3, 1], centre: [0, -20, 4], size: [145, 176, 10] }),
  },
  ba: {
    abbr: 'BA',
    name: { en: 'Basilar artery', uz: 'Asosiy (bazilyar) arteriya' },
    group: 'back',
    branches: { top: { en: 'Trunk', uz: 'Tana' } },
    gap: {
      en: 'Of the many small pontine arteries the atlas has one pair; the rest of the pons is given to the trunk. Blood from the front over the posterior communicating arteries is not counted.',
      uz: "Ko'prikning ko'p mayda arteriyalaridan atlasda faqat bir juft bor; qolgan qismi asosiy tanaga berilgan. Orqa tutashtiruvchi arteriyalar orqali oldindan keladigan qon hisobga olinmagan.",
    },
    surface: () => belowFront,
    cut: () => ({ cut: { axis: 0, at: 0, keep: -1 }, dir: [1, 0.1, 0.05], centre: [0, -36, -4], size: [10, 150, 124] }),
  },
  pons: {
    abbr: 'Pons',
    name: { en: 'Pontine arteries', uz: "Ko'prik arteriyalari" },
    group: 'back',
    branches: { medial: { en: 'Medial', uz: 'Ichki' }, lateral: { en: 'Lateral', uz: 'Yon' } },
    gap: {
      en: 'The atlas has one medial and one lateral pair; a real pons has many, and one clot there usually costs less.',
      uz: "Atlasda bitta ichki va bitta yon juft bor; haqiqiy ko'prikda ular ko'p, bitta tromb zarari odatda kichikroq.",
    },
    surface: () => ({ ...belowFront, dir: [0, 0.85, -0.5], centre: [0, -36, -36], size: [74, 60, 52], low: true }),
    cut: lowAxial(-36),
    opens: 'cut',
  },
  sca: {
    abbr: 'SCA',
    name: { en: 'Superior cerebellar artery', uz: 'Yuqori miyacha arteriyasi' },
    group: 'back',
    branches: { medial: { en: 'Vermis', uz: 'Chuvalchang' }, lateral: { en: 'Lateral', uz: 'Yon' } },
    gap: {
      en: 'In the source model the right lateral branch is broken off; it is joined to the trunk at the nearest point.',
      uz: "Manba modelda o'ng yon shox uzilgan; u tanaga eng yaqin nuqtada ulangan.",
    },
    surface: (s) => ({ dir: [0.3 * s, -0.55, 0.78], centre: [0, -58, -30], size: [112, 70, 60], low: true }),
    cut: () => ({ cut: { axis: 1, at: -62, keep: 1 }, dir: [0.08, -1, 0.1], centre: [0, -62, -28], size: [118, 10, 78] }),
  },
  aica: {
    abbr: 'AICA',
    name: { en: 'Anterior inferior cerebellar artery', uz: 'Oldingi pastki miyacha arteriyasi' },
    group: 'back',
    branches: { main: { en: 'Trunk', uz: 'Tana' } },
    gap: {
      en: 'The atlas has no labyrinthine artery: hearing loss and vertigo are added from the literature, not counted.',
      uz: "Atlasda labirint arteriyasi yo'q: eshitish pasayishi va bosh aylanishi hisoblanmagan, adabiyotdan qo'shilgan.",
    },
    surface: (s) => ({ dir: [0.62 * s, 0.75, -0.25], centre: [0, -50, -36], size: [112, 80, 62], low: true }),
    cut: lowAxial(-38),
  },
  pica: {
    abbr: 'PICA',
    name: { en: 'Vertebral artery and PICA', uz: 'Umurtqa arteriyasi va orqa pastki miyacha arteriyasi' },
    group: 'back',
    branches: { main: { en: 'Trunk', uz: 'Tana' } },
    gap: {
      en: 'The atlas has no spinal arteries: the middle of the medulla is given to the vertebral artery, from which they come.',
      uz: "Atlasda orqa miya arteriyalari yo'q: uzunchoq miyaning o'rta qismi ular chiqadigan umurtqa arteriyasiga berilgan.",
    },
    surface: (s) => ({ dir: [0.3 * s, -0.72, -0.62], centre: [0, -58, -42], size: [112, 70, 60], low: true }),
    cut: lowAxial(-54),
  },
}
export const ARTERY_IDS = Object.keys(ARTERIES) as ArteryId[]

const sideKey = (a: ArteryId, side: StrokeSide) => (a === 'ba' ? 'both' : side)
const routeOf = (a: ArteryId, side: StrokeSide, branch: string): Stop[] => tree?.routes[a][sideKey(a, side)][branch] ?? []
export const routeLength = (a: ArteryId, side: StrokeSide, branch: string) => routeOf(a, side, branch).at(-1)?.mm ?? 0

/** Piece of the model → segment as clinicians count it, its colour on the slider, its name. */
const RED = '#d6455d',
  ORANGE = '#e8913a',
  YELLOW = '#e6c65a',
  GREY = '#9aa0ad'
const PIECES: [RegExp, string, string, L10n][] = [
  [/internal-carotid/, 'C7', RED, { en: 'below its division', uz: "bo'linishidan oldin" }],
  [/sphenoid-part/, 'M1', RED, { en: 'main trunk', uz: 'asosiy tana' }],
  [/insular-part/, 'M2', ORANGE, { en: 'upper trunk', uz: 'yuqori tana' }],
  [/inferior-terminal/, 'M2', ORANGE, { en: 'lower trunk', uz: 'pastki tana' }],
  [/prefrontal-artery/, 'M3–M4', YELLOW, { en: 'prefrontal branch', uz: 'prefrontal shox' }],
  [/central-sulcus/, 'M3–M4', YELLOW, { en: 'central sulcus branch', uz: 'markaziy egat shoxi' }],
  [/posterior-parietal/, 'M3–M4', YELLOW, { en: 'posterior parietal branch', uz: 'orqa tepa shoxi' }],
  [/to-(left|right)-angular/, 'M4', YELLOW, { en: 'angular branch', uz: 'burchak pushtasi shoxi' }],
  [/temporo-occipital/, 'M3–M4', YELLOW, { en: 'temporo-occipital branch', uz: 'chakka-ensa shoxi' }],
  [/anterolateral-central/, 'M1', GREY, { en: 'lenticulostriate artery', uz: 'lentikulostriar arteriya' }],
  [/precuneal|paracentral/, 'A4–A5', YELLOW, { en: 'paracentral branch', uz: 'parasentral shox' }],
  [/anteromedial-frontal/, 'A4', YELLOW, { en: 'medial frontal branch', uz: 'ichki peshona shoxi' }],
  [/callosomarginal/, 'A3', ORANGE, { en: 'callosomarginal artery', uz: 'kallozomarginal arteriya' }],
  [/pericallosal/, 'A3', ORANGE, { en: 'pericallosal artery', uz: 'perikallozal arteriya' }],
  [/medial-frontobasal/, 'A2', YELLOW, { en: 'orbitofrontal branch', uz: "ko'z kosasi-peshona shoxi" }],
  [/medial-striate/, 'A1–A2', GREY, { en: 'recurrent artery of Heubner', uz: 'Geybner qaytuvchi arteriyasi' }],
  [/anterior-cerebral/, 'A1–A2', RED, { en: 'main trunk', uz: 'asosiy tana' }],
  [/posterior-limb/, 'AChA', GREY, { en: 'capsular branch', uz: 'kapsula shoxi' }],
  [/lateral-ventricle/, 'AChA', YELLOW, { en: 'plexal part', uz: 'chigal qismi' }],
  [/anterior-choroidal/, 'AChA', RED, { en: 'cisternal part', uz: 'sisterna qismi' }],
  [/precommunicating/, 'P1', RED, { en: 'before the posterior communicating', uz: 'orqa tutashtiruvchigacha' }],
  [/postcommunicating/, 'P2', ORANGE, { en: 'round the midbrain', uz: "o'rta miya atrofida" }],
  [/calcarine/, 'P3–P4', YELLOW, { en: 'calcarine artery', uz: 'pix egati arteriyasi' }],
  [/splenial/, 'P3–P4', YELLOW, { en: 'splenial artery', uz: 'qadoqsimon tana orqasi arteriyasi' }],
  [/thalamogeniculate/, 'P2', GREY, { en: 'thalamogeniculate artery', uz: 'talamogenikulyar arteriya' }],
  [/posteromedial-central/, 'P1–P2', GREY, { en: 'midbrain perforator', uz: "o'rta miyaga kiruvchi arteriya" }],
  [/basilar/, 'BA', RED, { en: 'trunk', uz: 'tana' }],
  [/pontine/, 'Pons', RED, { en: 'pontine artery', uz: "ko'prik arteriyasi" }],
  [/vermian/, 'SCA', YELLOW, { en: 'branch to the vermis', uz: 'chuvalchang shoxi' }],
  [/medial-branch-of-.*superior-cerebellar/, 'SCA', ORANGE, { en: 'medial branch', uz: 'ichki shox' }],
  [/lateral-branch-of-.*superior-cerebellar/, 'SCA', ORANGE, { en: 'lateral branch', uz: 'yon shox' }],
  [/superior-cerebellar/, 'SCA', RED, { en: 'trunk', uz: 'tana' }],
  [/anterior-inferior-cerebellar/, 'AICA', RED, { en: 'trunk', uz: 'tana' }],
  [/posterior-inferior-cerebellar/, 'PICA', ORANGE, { en: 'posterior inferior cerebellar artery', uz: 'orqa pastki miyacha arteriyasi' }],
  [/vertebral/, 'V4', RED, { en: 'vertebral artery', uz: 'umurtqa arteriyasi' }],
]
const known = new Map<string, (typeof PIECES)[number]>()
function pieceInfo(id: string) {
  let p = known.get(id)
  if (!p) known.set(id, (p = PIECES.find(([re]) => re.test(id))!))
  return p
}

export interface Clot extends Slice {
  mm: number
  segment: string
  name: L10n
}
/** The slice nearest to a distance along a route; null until the tree is loaded. */
export function place(a: ArteryId, side: StrokeSide, branch: string, mm: number): Clot | null {
  const list = routeOf(a, side, branch)
  if (!list.length) return null
  let s = list[0]
  for (const x of list) if (Math.abs(x.mm - mm) < Math.abs(s.mm - mm)) s = x
  const slice = tree!.slices[s.slice - 1]
  const [, segment, , name] = pieceInfo(tree!.pieces[slice.piece])
  return { ...slice, mm: s.mm, segment, name }
}

/** The route in bands of one segment each, as shares of its length. */
export function bandsOf(a: ArteryId, side: StrokeSide, branch: string) {
  const list = routeOf(a, side, branch)
  const full = list.at(-1)?.mm || 1
  const out: { from: number; to: number; color: string }[] = []
  let was = ''
  for (const s of list) {
    const [, seg, color] = pieceInfo(tree!.pieces[tree!.slices[s.slice - 1].piece])
    if (seg + color === was) continue
    if (out.length) out[out.length - 1].to = s.mm / full
    out.push({ from: s.mm / full, to: 1, color })
    was = seg + color
  }
  return out
}

function below(list: Int32Array, n: number) {
  let a = 0,
    b = list.length
  while (a < b) {
    const m = (a + b) >> 1
    if (list[m] < n) a = m + 1
    else b = m
  }
  return a
}
function voxels(key: string, s: { first: number; last: number }) {
  const r = tree?.regions.get(key)
  return r ? r.sum[below(r.ids, s.last + 1)] - r.sum[below(r.ids, s.first)] : 0
}
const share = (key: string, s: { first: number; last: number }) => voxels(key, s) / (tree?.regions.get(key)?.total ?? 1)

export type Level = 0 | 1 | 2
export interface Sign {
  id: string
  text: L10n
  why: L10n
  level: Level
  share: number
}

type Body = StrokeSide | 'both'
const EN = { left: 'left', right: 'right', both: 'both' }
const UZ = { left: 'chap', right: "o'ng", both: 'ikkala' }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
/** "the left arm" / "both arms" */
const limb = (b: Body, one: string, many = `${one}s`) => (b === 'both' ? `both ${many}` : `the ${EN[b]} ${one}`)
const WHY = {
  motor: { en: 'motor cortex', uz: "harakat po'stlog'i" },
  capsule: { en: 'internal capsule', uz: 'ichki kapsula' },
  crus: { en: 'cerebral peduncle', uz: 'miya oyoqchasi' },
  pons: { en: 'front of the pons', uz: "ko'prikning old qismi" },
  pyramid: { en: 'pyramid of the medulla', uz: 'uzunchoq miya piramidasi' },
  pog: { en: 'postcentral gyrus', uz: 'markazdan keyingi pushta' },
  vpl: { en: 'sensory nuclei of the thalamus', uz: 'talamusning sezgi yadrolari' },
  tegmentum: { en: 'side of the brainstem', uz: 'miya ustunining yon qismi' },
  lemniscus: { en: 'medial lemniscus', uz: 'medial lemnisk' },
  radiation: { en: 'optic radiation', uz: "ko'rish yo'li (radiatsiya)" },
  v1: { en: 'visual cortex', uz: "ko'rish po'stlog'i" },
  tract: { en: 'optic tract, lateral geniculate body', uz: "ko'rish trakti, yon tizzasimon tana" },
  cerebellum: { en: 'cerebellum', uz: 'miyacha' },
} satisfies Record<string, L10n>

/** One finding of a lesion on one side, before the two sides are put together. */
interface Raw {
  id: string
  v: number
  level: Level
  on: 'same' | 'cross' | 'none'
  text: (b: Body) => L10n
  why: L10n
}
const max = (...v: [number, L10n][]) => v.reduce((a, b) => (b[0] > a[0] ? b : a))

function signsOf(side: StrokeSide, s: Slice, a: ArteryId): Raw[] {
  const f = (k: string) => share(`${side}:${k}`, s)
  const out: Raw[] = []
  const add = (id: string, v: number, on: Raw['on'], text: Raw['text'] | L10n, why: L10n, full = 0.4, some = 0.15, top: Level = 2) => {
    const level = Math.min(top, v >= full ? 2 : v >= some ? 1 : 0) as Level
    if (level) out.push({ id, v, level, on, text: typeof text === 'function' ? text : () => text, why })
  }
  const down = max([f('capsule'), WHY.capsule], [f('crus'), WHY.crus], [f('pons-ventral'), WHY.pons])
  const pyramid = f('medulla-medial')
  const motor = (k: string, extra = 0) => max([f(k), WHY.motor], down, [extra, WHY.pyramid])
  const face = motor('face'),
    arm = motor('arm', pyramid),
    leg = motor('leg', pyramid)
  add(
    'face',
    face[0],
    'cross',
    (b) =>
      b === 'both'
        ? { en: 'Weakness of the lower face on both sides', uz: 'Yuz pastki qismining ikki tomonlama kuchsizligi' }
        : { en: `Weakness of the ${EN[b]} lower face`, uz: `Yuzning ${UZ[b]} pastki qismi kuchsizligi` },
    face[1],
  )
  add('arm', arm[0], 'cross', (b) => ({ en: `Weakness of ${limb(b, 'arm')}`, uz: `${cap(UZ[b])} qo'l kuchsizligi` }), arm[1])
  add('leg', leg[0], 'cross', (b) => ({ en: `Weakness of ${limb(b, 'leg')}`, uz: `${cap(UZ[b])} oyoq kuchsizligi` }), leg[1], 0.5)

  const half = max([f('thalamus-sensory'), WHY.vpl])
  if (half[0] >= 0.15)
    add(
      'sensory',
      half[0],
      'cross',
      (b) => ({
        en: b === 'both' ? 'Sensory loss on both sides of the body' : `Sensory loss of the whole ${EN[b]} half`,
        uz: b === 'both' ? "Tananing ikkala yarmida sezgi yo'qolishi" : `Tananing ${UZ[b]} yarmida sezgi yo'qolishi`,
      }),
      half[1],
    )
  else {
    add(
      'sensory-arm',
      f('sensory'),
      'cross',
      (b) => ({ en: `Sensory loss of the face and arm, ${b === 'both' ? 'both sides' : EN[b]}`, uz: `${cap(UZ[b])} yuz va qo'lda sezgi yo'qolishi` }),
      WHY.pog,
    )
    add('sensory-leg', f('sensory-leg'), 'cross', (b) => ({ en: `Sensory loss of ${limb(b, 'leg')}`, uz: `${cap(UZ[b])} oyoqda sezgi yo'qolishi` }), WHY.pog)
    const lem = Math.max(f('pons-medial'), pyramid)
    add(
      'vibration',
      lem,
      'cross',
      (b) => ({ en: `Loss of vibration and position sense, ${b === 'both' ? 'both sides' : `${EN[b]} side`}`, uz: `${cap(UZ[b])} tomonda tebranish va holat sezgisi yo'qolishi` }),
      WHY.lemniscus,
    )
  }
  const lateral = Math.max(f('pons-lateral'), f('medulla-lateral'))
  add(
    'pain',
    lateral,
    'cross',
    (b) => ({
      en: `Loss of pain and temperature sense, ${b === 'both' ? 'both sides' : `${EN[b]} arm and leg`}`,
      uz: b === 'both' ? "Ikkala tomonda og'riq va harorat sezgisi yo'qolishi" : `${cap(UZ[b])} qo'l-oyoqda og'riq va harorat sezgisi yo'qolishi`,
    }),
    WHY.tegmentum,
  )
  add(
    'face-pain',
    lateral,
    'same',
    (b) => ({
      en: b === 'both' ? 'Numbness of the whole face' : `Numbness of the ${EN[b]} half of the face`,
      uz: b === 'both' ? "Butun yuzda og'riq sezgisi yo'qolishi" : `Yuzning ${UZ[b]} yarmida og'riq sezgisi yo'qolishi`,
    }),
    WHY.tegmentum,
  )

  if (side === 'left') {
    const b = f('broca'),
      w = f('wernicke')
    if (b >= 0.4 && w >= 0.5)
      add(
        'aphasia',
        Math.min(b, w),
        'none',
        { en: 'Global aphasia', uz: 'Total afaziya: gapira olmaydi, tushunmaydi' },
        { en: 'Broca and Wernicke areas', uz: 'Broka va Vernike sohalari' },
      )
    else {
      add('broca', b, 'none', { en: 'Broca aphasia: halting speech', uz: 'Broka afaziyasi: nutq uzuq-uzuq' }, { en: 'inferior frontal gyrus', uz: 'pastki peshona pushtasi' })
      add(
        'wernicke',
        w,
        'none',
        { en: 'Wernicke aphasia: poor comprehension', uz: 'Vernike afaziyasi: nutqni tushunmaydi' },
        { en: 'superior temporal gyrus, back part', uz: 'yuqori chakka pushtasi orqasi' },
        0.5,
      )
    }
    add('angular', f('angular'), 'none', { en: 'Trouble with reading, writing, sums', uz: "O'qish, yozish, hisoblash buzilishi" }, { en: 'angular gyrus', uz: 'burchak pushtasi' })
    if (f('splenium') >= 0.4)
      add(
        'alexia',
        Math.min(f('visual'), f('splenium')),
        'none',
        { en: 'Cannot read, yet can write (pure alexia)', uz: "O'qiy olmaydi, lekin yoza oladi (sof aleksiya)" },
        { en: 'left visual cortex and splenium', uz: "chap ko'rish po'stlog'i va qadoqsimon tana orqasi" },
        0.4,
        0.15,
        1,
      )
  } else
    add(
      'neglect',
      f('parietal'),
      'none',
      { en: 'Ignores the left side (neglect)', uz: "Chap tomonni sezmaydi, e'tiborsiz qoldiradi (neglekt)" },
      { en: 'right inferior parietal lobule', uz: "o'ng pastki tepa bo'lakchasi" },
    )

  add(
    'gaze',
    f('gaze'),
    'same',
    (b) =>
      b === 'both'
        ? { en: 'Eyes cannot be turned at will', uz: "Ko'zlarni ixtiyoriy bura olmaydi" }
        : { en: `Eyes turned to the ${EN[b]}, to the lesion`, uz: `Ko'zlar ${UZ[b]} tomonga, o'choqqa qarab burilgan` },
    { en: 'frontal eye field', uz: "peshona ko'z maydoni" },
  )
  add(
    'gaze-palsy',
    f('pons-medial'),
    'same',
    (b) =>
      b === 'both'
        ? { en: 'Eyes cannot look to either side', uz: "Ko'zlar ikkala yonga ham burilmaydi" }
        : { en: `Eyes cannot look to the ${EN[b]}, to the lesion`, uz: `Ko'zlar ${UZ[b]} tomonga, o'choqqa qaray olmaydi` },
    { en: 'gaze centre and VI nucleus of the pons', uz: "ko'prikdagi nigoh markazi va VI nerv yadrosi" },
  )
  const field = max([f('optic'), WHY.radiation], [f('visual'), WHY.v1], [f('lgn'), WHY.tract])
  add(
    'field',
    field[0],
    'cross',
    (b) =>
      b === 'both'
        ? { en: 'Cortical blindness: the eyes are intact, sight is lost', uz: "Po'stloq ko'rligi: ko'zlar sog', lekin ko'rmaydi" }
        : { en: `Loss of the ${EN[b]} half of the visual field`, uz: `Ko'rish maydonining ${UZ[b]} yarmi yo'qoladi` },
    field[1],
  )
  add(
    'faces',
    f('ventral-temporal'),
    'none',
    side === 'left'
      ? { en: 'Trouble naming colours and objects', uz: 'Rang va narsalar nomini topa olmaydi' }
      : { en: 'Trouble recognising faces', uz: 'Tanish yuzlarni taniy olmaydi' },
    { en: 'fusiform and lingual gyri', uz: 'duksimon va tilsimon pushtalar' },
    0.4,
    0.3,
    1,
  )
  if (side === 'left' && out.some((x) => x.id === 'faces')) out[out.length - 1].id = 'colours'
  add('memory', f('memory'), 'none', { en: 'New memories are not kept', uz: 'Yangi xotira saqlanmaydi' }, { en: 'hippocampus', uz: 'gippokamp' }, 0.4, 0.3, 1)
  add(
    'drive',
    f('medial-frontal'),
    'none',
    { en: 'Loss of drive, speaks and moves little (abulia)', uz: "Tashabbus yo'qolishi, kam gapiradi va kam harakat qiladi (abuliya)" },
    { en: 'medial frontal cortex, cingulate gyrus', uz: "peshona ichki yuzasi, belbog' pushta" },
  )
  add(
    'bladder',
    Math.min(f('medial-frontal'), f('leg')),
    'none',
    { en: 'Loss of bladder control', uz: 'Siydikni ushlay olmaslik' },
    { en: 'paracentral lobule, medial frontal cortex', uz: "parasentral bo'lakcha, peshona ichki yuzasi" },
    0.4,
    0.3,
    1,
  )

  add(
    'third',
    Math.min(f('midbrain-medial'), f('crus')),
    'same',
    (b) => ({
      en: b === 'both' ? 'Both eyes turned out, lids drooping (III nerve)' : `${cap(EN[b])} eye turned out, lid drooping (III nerve)`,
      uz: b === 'both' ? "Ikkala ko'z tashqariga qaragan, qovoqlar tushgan (III nerv)" : `${cap(UZ[b])} ko'z tashqariga qaragan, qovog'i tushgan (III nerv)`,
    }),
    { en: 'III nerve fibres in the midbrain', uz: "o'rta miyadagi III nerv tolalari" },
    0.4,
    0.3,
  )
  if (a !== 'sca') {
    const low = f('pons-low')
    add(
      'seventh',
      low,
      'same',
      (b) => ({
        en: b === 'both' ? 'Weakness of the whole face, both sides' : `Weakness of the whole ${EN[b]} half of the face, brow included`,
        uz: b === 'both' ? 'Butun yuz ikki tomonlama kuchsizligi' : `Yuzning ${UZ[b]} yarmi peshonasi bilan birga kuchsiz`,
      }),
      { en: 'VII nerve in the lower pons', uz: "ko'prik pastidagi VII nerv" },
    )
    if (a === 'aica' || a === 'ba')
      add(
        'hearing',
        low,
        'same',
        (b) => ({ en: `Sudden deafness, ${b === 'both' ? 'both ears' : `${EN[b]} ear`}`, uz: `${cap(UZ[b])} quloq birdan eshitmay qoladi` }),
        { en: 'inner ear, fed from this artery', uz: 'ichki quloq shu arteriyadan qon oladi' },
        0.4,
        0.15,
        1,
      )
  }
  const wall = f('medulla-lateral')
  add(
    'swallow',
    wall,
    'none',
    { en: 'Hoarse voice, trouble swallowing', uz: "Ovoz bo'g'ilishi, yutishning qiyinlashishi" },
    { en: 'nucleus ambiguus (IX, X)', uz: 'ikki yoqlama yadro (IX, X)' },
  )
  add(
    'horner',
    Math.max(wall, f('pons-lateral')),
    'same',
    (b) => ({ en: `Horner syndrome, ${b === 'both' ? 'both sides' : EN[b]}: small pupil, drooping lid`, uz: `${cap(UZ[b])} tomonda Gorner sindromi: qorachiq tor, qovoq tushgan` }),
    { en: 'descending sympathetic fibres', uz: 'pastga tushuvchi simpatik tolalar' },
  )
  const vertigo = Math.max(wall, a === 'aica' ? f('pons-low') : 0, a === 'pica' ? f('cerebellum') : 0)
  add(
    'vertigo',
    vertigo,
    'none',
    { en: 'Spinning, vomiting, nystagmus', uz: 'Bosh aylanishi, qusish, nistagm' },
    { en: 'vestibular nuclei and cerebellum', uz: 'vestibulyar yadrolar va miyacha' },
  )
  add(
    'tongue',
    pyramid,
    'same',
    (b) =>
      b === 'both'
        ? { en: 'Tongue cannot be moved', uz: 'Tilni qimirlata olmaydi' }
        : { en: `Tongue turns to the ${EN[b]} when put out`, uz: `Til chiqarilganda ${UZ[b]} tomonga og'adi` },
    { en: 'XII nerve in the medulla', uz: 'uzunchoq miyadagi XII nerv' },
  )
  add(
    'ataxia',
    f('cerebellum'),
    'same',
    (b) => ({ en: `Clumsy ${b === 'both' ? 'arms and legs' : `${EN[b]} arm and leg`} (ataxia)`, uz: `${cap(UZ[b])} qo'l-oyoq harakati aniq emas (ataksiya)` }),
    WHY.cerebellum,
    0.25,
    0.06,
  )
  add('gait', f('vermis'), 'none', { en: 'Unsteady standing and walking', uz: "Turish va yurishda muvozanat yo'qolishi" }, { en: 'vermis', uz: 'miyacha chuvalchangi' }, 0.3, 0.15)
  return out
}

/** ASPECTS and its posterior counterpart: a region counts as lost once this much of it is. */
const POINT_LOST = 0.2
const ASPECTS = ['C', 'L', 'IC', 'I', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6'] as const
interface Point {
  k: string
  title?: L10n
  worth: number
  share: number
  lost: boolean
}

/** What a clot at a slice costs. Everything but the names of the signs is counted on the atlas's own tissue. */
export function effect(a: ArteryId, side: StrokeSide, s: Slice) {
  const both = a === 'ba'
  const parts = both ? { left: signsOf('left', s, a), right: signsOf('right', s, a) } : { [side]: signsOf(side, s, a) }
  const seen = new Map<string, { raw: Raw; of: StrokeSide }[]>()
  for (const [of, list] of Object.entries(parts) as [StrokeSide, Raw[]][]) for (const raw of list) seen.set(raw.id, [...(seen.get(raw.id) ?? []), { raw, of }])
  const signs: Sign[] = [...seen].map(([id, list]) => {
    const { raw, of } = list[0]
    const other = of === 'left' ? 'right' : 'left'
    const body: Body = list.length > 1 ? 'both' : raw.on === 'cross' ? other : of
    // Memory goes when both hippocampi do; one is usually enough to keep it.
    const level = list.length > 1 && id === 'memory' ? 2 : (Math.min(...list.map((x) => x.raw.level)) as Level)
    return { id, text: raw.text(body), why: raw.why, level, share: Math.min(...list.map((x) => x.raw.v)) }
  })
  const f = (k: string, of = side) => share(`${of}:${k}`, s)
  const two = (k: string) => Math.min(f(k, 'left'), f(k, 'right'))
  if (both && two('pons-ventral') >= 0.4)
    signs.unshift({
      id: 'locked',
      text: { en: 'Locked-in state: awake, moves only the eyes up and down', uz: "Qulflanish sindromi: hushi joyida, faqat ko'zini yuqori-pastga qimirlatadi" },
      why: { en: 'front of the pons on both sides', uz: "ko'prikning ikki tomonlama old qismi" },
      level: 1,
      share: two('pons-ventral'),
    })
  if (both && Math.max(two('thalamus'), two('midbrain-medial')) >= 0.3)
    signs.unshift({
      id: 'coma',
      text: { en: 'Drowsiness or coma', uz: 'Hushning pasayishi yoki koma' },
      why: { en: 'both thalami and the midbrain', uz: "ikkala talamus va o'rta miya" },
      level: 2,
      share: two('thalamus'),
    })
  signs.sort((x, y) => y.level - x.level)

  const has = (id: string) => signs.some((x) => x.id === id && x.level === 2)
  const syndromes: L10n[] = []
  const name = (en: string, uz: string) => syndromes.push({ en, uz })
  if (!both) {
    if (has('third') && f('crus') >= 0.4) name('Weber', 'Veber')
    if (f('thalamus-sensory') >= 0.4) name('Dejerine–Roussy (thalamic)', 'Dejerin–Russi (talamik)')
    if (a === 'acha' && has('arm') && has('field')) name('Anterior choroidal (motor, sensory, field)', "Oldingi xorioid (harakat, sezgi, ko'rish)")
    if (f('medulla-lateral') >= 0.4) name('Wallenberg (lateral medullary)', 'Vallenberg (lateral medullyar)')
    if (f('medulla-medial') >= 0.4) name('Dejerine (medial medullary)', 'Dejerin (medial medullyar)')
    if (a === 'aica' && has('seventh')) name('Lateral inferior pontine (AICA)', "Ko'prik pastki yon sindromi (AICA)")
  } else if (two('pons-ventral') < 0.15 && two('thalamus') >= 0.3) name('Top of the basilar', 'Bazilyar arteriya uchi sindromi')

  // The pontine arteries leave the basilar one by one: the whole is the one this clot sits in.
  const whole = Object.keys(ARTERIES[a].branches)
    .map((b) => tree!.slices[routeOf(a, side, b)[0].slice - 1])
    .find((w) => w.first <= s.first && w.last >= s.last)!
  const front = a === 'ica' || a === 'mca'
  const point = (k: string, v: number, worth = 1, title?: L10n): Point => ({ k, worth, title, share: v, lost: v >= POINT_LOST })
  const points: Point[] = front
    ? ASPECTS.map((k) => point(k, f(`A-${k}`)))
    : ARTERIES[a].group === 'front'
      ? []
      : [
          ...(['left', 'right'] as const).flatMap((of) => {
            const w = of === 'left' ? 'L' : 'R'
            const t = (en: string, uz: string): L10n => ({ en: `${cap(EN[of])} ${en}`, uz: `${cap(UZ[of])} ${uz}` })
            return [
              point(`T ${w}`, f('thalamus', of), 1, t('thalamus', 'talamus')),
              point(`PCA ${w}`, f('visual', of), 1, t('PCA territory', 'PCA hududi')),
              point(`Cb ${w}`, f('cerebellum', of), 1, t('cerebellum', 'miyacha')),
            ]
          }),
          point('Mes', Math.max(...(['left', 'right'] as const).flatMap((of) => [f('crus', of), f('midbrain-medial', of)])), 2, {
            en: 'Midbrain, 2 points',
            uz: "O'rta miya, 2 ball",
          }),
          point('Pons', Math.max(...(['left', 'right'] as const).flatMap((of) => ['ventral', 'medial', 'lateral'].map((k) => f(`pons-${k}`, of)))), 2, {
            en: 'Pons, 2 points',
            uz: "Ko'prik, 2 ball",
          }),
        ]
  const ml = (voxels('all', s) * tree!.step ** 3) / 1000
  return {
    ofTerritory: voxels('all', s) / voxels('all', whole),
    ml,
    /** Share of the hemisphere above the tentorium; null for the arteries of the brainstem and cerebellum. */
    ofHemisphere: a === 'ba' || ARTERIES[a].group === 'front' || a === 'pca' ? (both ? (f('hemi', 'left') + f('hemi', 'right')) / 2 : f('hemi')) : null,
    ofCerebellum: ARTERIES[a].group === 'back' && a !== 'pca' ? (both ? (f('cerebellum', 'left') + f('cerebellum', 'right')) / 2 : f('cerebellum')) : null,
    signs,
    syndromes,
    scale: front ? ('ASPECTS' as const) : ('pc-ASPECTS' as const),
    points,
    score: 10 - points.reduce((n, p) => n + (p.lost ? p.worth : 0), 0),
    deep: front ? Math.max(f('A-L'), f('A-IC')) : null,
  }
}

/** How much of a structure (by its atlas id) is lost to a clot; null when it is not counted, as arteries are not. */
export const lossOf = (partId: string, s: Slice): number | null => (tree?.regions.has(`P:${partId}`) ? share(`P:${partId}`, s) : null)
/** The structures a clot can reach at all from here. */
export const fedParts = (s: { first: number; last: number }) => [...(tree?.regions.keys() ?? [])].filter((k) => k.startsWith('P:') && voxels(k, s)).map((k) => k.slice(2))

type Aim = [ArteryId, StrokeSide | 'both', string, number]
const AIM = index.aim as unknown as Record<string, Aim>
/**
 * Where a clot has to sit for a chosen part: at the mouth of a chosen artery; or, for tissue, as far out as it can be and
 * still take half of what its main artery feeds there. Null: no artery of the atlas is known for it.
 */
export function clotFor(partId: string): { artery: ArteryId; side: StrokeSide; branch: string; mm: number } | null {
  const a = AIM[partId]
  return a ? { artery: a[0], side: a[1] === 'both' ? 'left' : a[1], branch: a[2], mm: a[3] } : null
}

export const STROKE_TEXT = {
  chosen: { en: 'Chosen area lost', uz: 'Tanlangan soha zarari' },
  tab: { en: 'Stroke', uz: 'Insult' },
  title: { en: 'Stroke', uz: 'Insult' },
  left: { en: 'Left', uz: 'Chap' },
  right: { en: 'Right', uz: "O'ng" },
  both: { en: 'middle, feeds both sides', uz: "o'rtada, ikkala tomonni ta'minlaydi" },
  leftNote: { en: 'left side, the side of speech in most people', uz: "chap tomon, ko'pchilikda nutq shu yarim sharda" },
  rightNote: { en: 'right side', uz: "o'ng tomon" },
  artery: { en: 'Artery', uz: 'Arteriya' },
  slider: { en: 'Where the clot sits', uz: 'Tromb joyi' },
  branch: { en: 'Branch', uz: 'Shox' },
  surface: { en: 'Surface', uz: 'Yuza' },
  cut: { en: 'Cut', uz: 'Kesim' },
  mri: { en: 'On MRI', uz: 'MRI da' },
  lost: { en: 'of this artery’s territory', uz: 'shu arteriya hududidan' },
  signs: { en: 'Expected signs', uz: 'Kutiladigan belgilar' },
  partly: { en: 'possible', uz: "bo'lishi mumkin" },
  none: { en: 'Too little tissue for a clear sign in this model.', uz: 'Bu modelda aniq belgi berish uchun zarar kichik.' },
  expert: { en: 'For the specialist', uz: 'Mutaxassis uchun' },
  estimate: { en: 'model estimate', uz: "model bo'yicha" },
  syndrome: { en: 'Fits the syndrome', uz: 'Mos sindrom' },
  hemi: { en: 'Of the hemisphere', uz: 'Yarim shardan' },
  cerebellum: { en: 'Of the cerebellar half', uz: 'Miyacha yarmidan' },
  ml: { en: 'Volume in the model', uz: 'Modeldagi hajm' },
  deep: { en: 'Deep nuclei and capsule', uz: 'Chuqur yadrolar va kapsula' },
  spared: { en: 'spared', uz: 'saqlangan' },
  hit: { en: 'affected', uz: 'zararlangan' },
  gap: { en: 'What the atlas lacks here', uz: "Bu yerda atlasda nima yo'q" },
  loading: { en: 'Loading the arteries…', uz: 'Arteriyalar yuklanyapti…' },
  failed: { en: 'The arteries could not be loaded.', uz: 'Arteriyalar yuklanmadi.' },
  note: {
    en: 'For learning only. The largest area at risk, with no collateral flow; counted on this atlas’s own vessels. Territories vary a lot between people.',
    uz: "Faqat o'rganish uchun. Aylanma qon oqimi yo'q deb olingan eng katta hudud, shu atlas tomirlari bo'yicha hisoblangan. Hududlar odamdan odamga ancha farq qiladi.",
  },
} satisfies Record<string, L10n>

interface Ref {
  label: string
  url: string
}
const book = (label: string, id: string): Ref => ({ label: `StatPearls, ${label}`, url: `https://www.ncbi.nlm.nih.gov/books/${id}/` })
const doi = (label: string, id: string): Ref => ({ label, url: `https://doi.org/${id}` })
const LIU = doi('Liu 2023', '10.1038/s41597-022-01923-0')
const ZWAN = doi('van der Zwan 1992', '10.3171/jns.1992.77.6.0927')
const PUETZ = doi('Puetz 2008 (pc-ASPECTS)', '10.1161/STROKEAHA.107.511162')
const BARBER = doi('Barber 2000 (ASPECTS)', '10.1016/S0140-6736(00)02237-6')
export const STROKE_REFS: Record<ArteryId, Ref[]> = {
  ica: [book('MCA', 'NBK556132'), LIU, ZWAN, BARBER],
  mca: [book('MCA', 'NBK556132'), LIU, doi('Bogousslavsky 1989', '10.1002/ana.410250605'), BARBER],
  aca: [book('ACA', 'NBK537333'), LIU, ZWAN],
  acha: [doi('Takahashi 1994', '10.1007/BF00612113'), doi('Erdem 1993', '10.3171/jns.1993.79.2.0256')],
  pca: [doi('Brandt 2000', '10.1159/000016053'), LIU, doi('Erdem 1993', '10.3171/jns.1993.79.2.0256'), PUETZ],
  ba: [book('Basilar', 'NBK532241'), book('Vertebrobasilar', 'NBK556084'), PUETZ],
  pons: [book('Brainstem', 'NBK560896'), PUETZ],
  sca: [doi('Amarenco 1990', '10.1212/wnl.40.9.1383'), book('Vertebrobasilar', 'NBK556084')],
  aica: [doi('Amarenco 1990', '10.1093/brain/113.1.139'), book('Vertebrobasilar', 'NBK556084')],
  pica: [book('Lateral medullary', 'NBK551670'), book('Medial medullary', 'NBK560590'), book('Vertebrobasilar', 'NBK556084')],
}
