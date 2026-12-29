import { fill } from '@/data/l10n'
import raw from './mri-volume.json'
import fit from './mri-fit.json'
import type { StrokeKind } from './strokeMri'
import type { L10n } from './types'

/**
 * The whole-head MRI of the three-plane viewer (packed by pipeline/tools/mri_volume.py).
 *
 * The 3D model comes from another head, fitted to MNI space with a mean error of about 5 mm, so its own outlines
 * miss the structures in the scan. The Allen atlas was drawn on this very scan: the model's names are looked up there.
 */
export const MRI_VOLUME = {
  size: raw.size as [number, number, number],
  origin: raw.origin as [number, number, number],
  step: raw.step,
  cols: raw.cols,
  rows: raw.rows,
  /** Brightness (0–1) of cortex, white matter and ventricular fluid in each scan. */
  means: raw.means as unknown as Record<'t1' | 't2', [number, number, number]>,
  /** Index in the label volume minus one → Allen id, acronym, name. */
  labels: raw.labels as [number, string, string][],
}

/** How a scan's brightness is spread over black to white, as on a scanner: the middle and the width of the range, 0–1. */
export type CutTone = 'standard' | 'grey' | { level: number; width: number }
/** `grey`: the range narrowed around cortex and white matter, so the border between them stands out. */
export function toneOf(kind: StrokeKind, tone: CutTone): { level: number; width: number } {
  if (typeof tone === 'object') return tone
  // Cortex and white matter are nearly the same grey on DWI, ADC and FLAIR: a window around them would burn the infarct out.
  if (tone === 'standard' || !(kind === 't1' || kind === 't2')) return { level: 0.5, width: 1 }
  const [grey, white] = MRI_VOLUME.means[kind]
  return { level: (grey + white) / 2, width: 2.2 * Math.abs(grey - white) }
}

/** Structure of the 3D model (id without `g-` and side) → Allen ids that make it up. */
const ALLEN: Record<string, number[]> = {
  'angular-gyrus': [12136],
  'supramarginal-gyrus': [12135],
  'inferior-frontal-gyrus': [12118, 12119],
  'middle-frontal-gyrus': [12116],
  'superior-frontal-gyrus': [12115],
  'precentral-gyrus': [12114, 12126],
  'postcentral-gyrus': [12132, 12138],
  'superior-parietal-lobule': [12133],
  precuneus: [12137],
  cuneus: [12150],
  insula: [12177, 12178, 12179],
  'superior-temporal-gyrus': [12140],
  'middle-temporal-gyrus': [12141],
  'inferior-temporal-gyrus': [12142],
  'fusiform-gyrus': [12143, 12152],
  'lingual-gyrus': [12151],
  'lateral-occipital-gyrus': [12153],
  'superior-occipital-gyrus': [12154],
  'parahippocampal-gyrus': [12163, 12164],
  'cingulate-gyrus': [12157, 12158],
  'straight-gyrus': [12121],
  'medial-orbital-gyrus': [12122],
  'anterior-orbital-gyrus': [12123],
  'posterior-orbital-gyrus': [12124],
  'lateral-orbital-gyrus': [12125],
  amygdala: [10361, 10362, 10363, 10367, 10368, 10369, 10374, 10375, 10376, 10377],
  'hippocampus-proper': [12171, 12173, 12174],
  'caudate-nucleus': [10335, 10336, 10337],
  putamen: [10338, 146034754],
  'globus-pallidus': [10343, 10344],
  thalamus: [10390, 10392, 10396, 10398, 10403, 10408, 10409, 10417, 10420, 10424, 10425, 10449, 10450, 13045],
  'lateral-geniculate-body': [10430],
  'medial-geniculate-body': [10434],
  'subthalamic-nucleus': [10466],
  'substantia-nigra': [12251],
  'red-nucleus': [12247],
  hypothalamus: [10467, 10468, 10473, 10483, 10495],
  'mammillary-body': [10495],
  habenula: [10452],
  'pineal-body': [10460],
  'corpus-callosum': [10561],
  'anterior-commissure': [10559],
  'fornix-of-forebrain': [10576],
  'mammillothalamic-tract-of-hypothalamus': [10586],
  'optic-tract': [10589],
  'septum-of-telencephalon': [10350],
  'lateral-ventricle': [10597, 10598, 10599, 10600, 266441657],
  'third-ventricle': [10602],
  'fourth-ventricle': [12805],
  'cerebral-aqueduct': [12369],
  'superior-colliculus': [12292],
  'inferior-colliculus': [12305],
  'cerebral-crus': [12330],
  pons: [12405, 12416],
  'medulla-oblongata': [12535, 12538, 12600],
  cerebellum: [10658, 10660, 12384, 12390],
}
const index = new Map(MRI_VOLUME.labels.map(([id], i) => [id, i + 1]))

/** What an atlas part is in the label volume: label numbers and the side of the head; null when the atlas has no such structure. */
export function labelsOf(partId: string): { labels: number[]; side: -1 | 0 | 1 } | null {
  if (!partId.startsWith('g-')) return null
  const name = partId.slice(2)
  const ids = ALLEN[name.replace(/^(left|right)-/, '')]
  if (!ids) return null
  return { labels: ids.map((i) => index.get(i)!), side: name.startsWith('left-') ? -1 : name.startsWith('right-') ? 1 : 0 }
}

const owner = new Map<number, string>()
for (const [name, ids] of Object.entries(ALLEN)) for (const i of ids) if (!owner.has(i) || name === 'mammillary-body') owner.set(i, name)
/** The model's part under a label, for its name in the reader's language. */
export function partOfLabel(label: number, x: number): string[] {
  const name = owner.get(MRI_VOLUME.labels[label - 1]?.[0])
  return name ? [`g-${x < 0 ? 'left' : 'right'}-${name}`, `g-${name}`] : []
}

/** Labels the 3D model has no part for: their Uzbek names (the English ones come with the scan). */
const UZ_LABEL: Record<number, string> = {
  10307: 'hidlov piyozchasi',
  10308: 'oldingi hidlov yadrosi',
  10311: "piriform po'stloq",
  10329: 'orolcha, peshona qismi (FI)',
  10330: 'orolcha, chakka qismi (TI)',
  10339: 'yondosh yadro (nucleus accumbens)',
  10346: "to'siq (claustrum)",
  10349: 'bazal old miya',
  10384: 'stria terminalis yadrosi',
  10463: 'zona incerta',
  10557: 'yarim shar oq moddasi',
  10668: 'orqa miya oq moddasi',
  12073: "hidlov yo'li",
  12127: "peshona qopqog'i (operculum)",
  12144: "ko'ndalang chakka pushtasi (Geshl)",
  12145: 'planum temporale',
  12146: 'chakka qutbi',
  12147: 'planum polare',
  12149: 'ensa qutbi',
  12159: "belbog' pushta bo'yni",
  12160: 'qadoqsimon tana osti pushtasi',
  12166: 'gyrus ambiens',
  12181: 'pretektal soha',
  12195: "o'rta miya qopqog'i (tegmentum)",
  12354: 'yuqori miyacha oyoqchasi',
  12741: 'pastki miyacha oyoqchasi',
  12768: "o'rta miyacha oyoqchasi",
  12826: 'uzunchoq miya markaziy kanali',
  13229: 'lateral hidlov pushtasi',
  13230: "tepa qopqog'i (operculum)",
  146034872: "belbog' yonidagi pushta",
  146034876: 'rostral pushta',
  146034884: 'frontomarginal pushta',
  146034888: 'peshona qutbi',
  146034892: 'peririnal pushta',
  266441621: "ko'rish radiatsiyasi",
}
export function labelName(label: number): L10n {
  const [id, , en] = MRI_VOLUME.labels[label - 1]
  return { en, uz: UZ_LABEL[id] ?? en }
}

export const MRI_TEXT = {
  cutFace: { en: 'What the cut shows', uz: "Kesimda nima ko'rinadi" },
  cutTissue: { en: 'Tissue', uz: "To'qima" },
  cutExtent: { en: 'How much of the scan', uz: 'MRI qamrovi' },
  cutHead: { en: 'Whole head', uz: 'Butun bosh' },
  cutBrain: { en: 'Brain only', uz: 'Faqat miya' },
  cutMix: { en: 'From tissue to MRI', uz: "To'qimadan MRI ga" },
  cutNote: fill(
    {
      en: 'The scan and the model are two different brains, about {n} mm apart on average.',
      uz: "MRI va model ikki xil odamning miyasi: farqi o'rtacha {n} mm.",
    },
    { n: Math.round(fit.before) },
  ),
  window: { en: 'Brightness and contrast', uz: 'Yorqinlik va kontrast' },
  toneStandard: { en: 'Standard', uz: 'Oddiy' },
  toneGrey: { en: 'Grey / white', uz: 'Kulrang / oq modda' },
  brightness: { en: 'Brightness', uz: 'Yorqinlik' },
  contrast: { en: 'Contrast', uz: 'Kontrast' },
  windowNote: {
    en: 'The scanner window (width, level). A narrow one around cortex and white matter makes their border easier to judge.',
    uz: "Tomografdagi oyna (kengligi, markazi). U po'stloq va oq modda atrofida toraytirilsa, chegarasi aniqroq ko'rinadi.",
  },
  title: { en: 'On MRI', uz: 'MRI da' },
  axial: { en: 'Axial', uz: 'Aksial' },
  coronal: { en: 'Coronal', uz: 'Koronal' },
  sagittal: { en: 'Sagittal', uz: 'Sagittal' },
  front: { en: 'front', uz: 'old' },
  rear: { en: 'back', uz: 'orqa' },
  outline: { en: 'Outline', uz: 'Chegara' },
  loading: { en: 'Loading the scan…', uz: 'MRI yuklanyapti…' },
  failed: { en: 'The scan could not be loaded.', uz: 'MRI yuklanmadi.' },
  here: { en: 'Under the cross', uz: 'Kesishgan joyda' },
  outside: { en: 'outside the brain', uz: 'miyadan tashqarida' },
  mark: { en: 'Mark this', uz: 'Shuni belgilash' },
  volume: { en: 'Volume in the average brain', uz: "O'rtacha miyadagi hajmi" },
  back: { en: 'Back to the structure', uz: 'Sohaga qaytish' },
  zoom: { en: 'Zoom', uz: 'Kattalashtirish' },
  hint: { en: 'Press or drag on any plane; scroll to move through it.', uz: "Istalgan kesimni bosing yoki suring; g'ildirak qatlamma-qatlam yurgizadi." },
  exact: { en: 'Border: Allen atlas, drawn on this scan.', uz: 'Chegara: Allen atlasi, aynan shu MRI ustida chizilgan.' },
  mni: { en: 'Border: the chosen atlas in MNI space, 1–2 mm accuracy.', uz: "Chegara: tanlangan atlasning o'zi, MNI fazosida, aniqligi 1–2 mm." },
  rough: { en: 'Border: the 3D model, from another head. Off by about 5 mm on average.', uz: "Chegara: 3D modeldan, u boshqa odam miyasi. O'rtacha 5 mm farq qiladi." },
  area: { en: 'Structure', uz: 'Tanlangan soha' },
  lost: { en: 'Stroke territory', uz: 'Insult hududi' },
  way: { en: 'Corridor', uz: "Yo'lak" },
  clot: { en: 'Clot', uz: 'Tromb' },
  depth: { en: 'Depth', uz: 'Chuqurlik' },
  left: { en: 'to the target', uz: 'nishongacha' },
  lostMl: { en: 'Territory on this scan', uz: 'Shu MRI dagi hudud' },
  movedLost: { en: 'Territory: carried over from the 3D model structure by structure.', uz: "Insult hududi 3D modeldan sohama-soha ko'chirilgan." },
  movedFocus: {
    en: 'Lesion: carried over from the schematic plate; its place is approximate.',
    uz: "O'choq sxematik plastinkadan ko'chirilgan, joyi taxminiy.",
  },
  lesion: { en: 'Lesion', uz: "O'choq" },
  lesionMl: { en: 'Lesion volume', uz: "O'choq hajmi" },
  lesions: { en: 'Lesions', uz: "O'choqlar" },
  allMl: { en: 'All lesions', uz: "Hamma o'choq" },
  offBrain: { en: 'Outside the brain on this scan', uz: 'Bu MRI da miyadan tashqarida' },
  ages: { en: 'Each its own age', uz: 'Har biri alohida yoshda' },
  agesHint: {
    en: 'The slider now ages the chosen lesion only. A fresh infarct among old ones: bright on DWI and dark on ADC, while the old ones are dark on DWI and bright on T2.',
    uz: "Endi slayder faqat tanlangan o'choqning yoshini o'zgartiradi. Eskilar orasidagi yangi infarkt DWI da yorug', ADC da qora; eskilari DWI da qora, T2 da yorug'.",
  },
  touching: { en: 'Lesions that touch are drawn as one infarct.', uz: "Bir-biriga tegib turgan o'choqlar bitta infarkt bo'lib chizilgan." },
  notMs: {
    en: 'Drawn as infarcts. Multiple sclerosis lesions look different on MRI.',
    uz: "Infarkt sifatida chizilgan. Tarqoq skleroz o'choqlari MRI da boshqacha ko'rinadi.",
  },
  movedWay: { en: 'Corridor: carried over from the 3D model.', uz: "Yo'lak 3D modeldan ko'chirilgan." },
  moved: {
    en: 'The model is another head: expect about 6 mm of error. Not for planning an operation.',
    uz: "Model boshqa odam miyasi: xato o'rtacha 6 mm. Operatsiya rejasi uchun emas.",
  },
  scan: {
    en: 'Average of many healthy adults (ICBM 2009b, 0.5 mm), not a patient. Patient’s right is on the left, as on a scanner.',
    uz: "Ko'p sog'lom odamning o'rtacha MRI'si (ICBM 2009b, 0,5 mm), bemor emas. Skanerdagidek: bemorning o'ngi chapda.",
  },
} satisfies Record<string, L10n>
