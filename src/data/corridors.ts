import raw from './corridors.json'
import type { L10n } from './types'
import { EVD_REFS } from '@/or/evd/data'
import { DBS_REFS } from '@/or/dbs/data'
import type { Mni } from '@/or/types'

/** Ready-made corridors. Points are computed from the meshes by `scripts/export-corridors.mjs`; the approaches and their sources live in `src/or`. */
export type CorridorId = 'kocher' | 'stn' | 'gpi' | 'vim'
export type CorridorSide = 'right' | 'left'

export interface CorridorRoute {
  id: CorridorId
  short: L10n
  name: L10n
  from: L10n
  to: L10n
  /** Width the tube opens with, mm. A choice of this viewer, not an instrument's size. */
  diameter: number
  refs: { label: string; url: string }[]
  /** How the target sits in this model. */
  note?: L10n
}

const url = (r: { doi?: string; pmid?: string }) => (r.doi ? `https://doi.org/${r.doi}` : `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`)
const evd = (...ids: (keyof typeof EVD_REFS)[]) => ids.map((i) => ({ label: EVD_REFS[i].label, url: url(EVD_REFS[i]) }))
const dbs = (...ids: (keyof typeof DBS_REFS)[]) => ids.map((i) => ({ label: DBS_REFS[i].label, url: url(DBS_REFS[i]) }))
const frontal: L10n = { uz: 'Peshona, toj chokidan oldinda', en: 'Frontal, ahead of the coronal suture' }

export const CORRIDORS: CorridorRoute[] = [
  {
    id: 'kocher',
    short: { uz: 'Kocher', en: 'Kocher' },
    name: { uz: "Qorincha drenaji yo'li", en: 'Ventricular drain' },
    from: { uz: 'Kocher nuqtasi', en: "Kocher's point" },
    to: { uz: 'Monro teshigi', en: 'Foramen of Monro' },
    diameter: 10,
    refs: evd('morone2019', 'friedman1980'),
  },
  {
    id: 'stn',
    short: { uz: 'STN', en: 'STN' },
    name: { uz: 'Chuqur stimulyatsiya: subtalamik yadro', en: 'Deep brain stimulation: subthalamic nucleus' },
    from: frontal,
    to: { uz: 'Subtalamik yadro', en: 'Subthalamic nucleus' },
    diameter: 2,
    refs: dbs('starr2002', 'benabid2009', 'machado2006'),
    note: {
      uz: "Nishon adabiyotdagi AC–PC koordinatasi bo'yicha qo'yilgan. Kirish manbalardagidek toj chokidan oldinda; harakat po'stlog'i va tomirlarga tegmaydigan nuqta tanlangan. Bu model boshida burchaklar manbadagidan 3–4° ga farq qiladi. U modeldagi subtalamik yadroning chetiga tushadi (0–0,7 mm).",
      en: "The target follows the published AC–PC coordinates. The entry is ahead of the coronal suture as published, at a point clear of the motor cortex and the vessels. On the head of this model the angles differ from the published ones by 3–4°. It falls at the edge of this model's subthalamic nucleus (0–0.7 mm).",
    },
  },
  {
    id: 'gpi',
    short: { uz: 'GPi', en: 'GPi' },
    name: { uz: 'Chuqur stimulyatsiya: ichki rangpar shar', en: 'Deep brain stimulation: internal pallidum' },
    from: frontal,
    to: { uz: 'Ichki rangpar shar', en: 'Internal globus pallidus' },
    diameter: 2,
    refs: dbs('starr2002', 'machado2006'),
    note: {
      uz: "Nishon adabiyotdagi AC–PC koordinatasi bo'yicha qo'yilgan. Kirish manbalardagidek toj chokidan oldinda; harakat po'stlog'i va tomirlarga tegmaydigan nuqta tanlangan. Bu model boshida burchaklar manbadagidan ko'pi bilan 4° ga farq qiladi. Bu modelda u rangpar shardan 4–5 mm chetda chiqadi: model va adabiyotdagi o'rtacha miya o'lchami farq qiladi.",
      en: 'The target follows the published AC–PC coordinates. The entry is ahead of the coronal suture as published, at a point clear of the motor cortex and the vessels. On the head of this model the angles differ from the published ones by at most 4°. In this model it lies 4–5 mm outside the pallidum: the model and the average brain of the literature differ in size.',
    },
  },
  {
    id: 'vim',
    short: { uz: 'Vim', en: 'Vim' },
    name: { uz: 'Chuqur stimulyatsiya: talamusning Vim yadrosi', en: 'Deep brain stimulation: Vim thalamus' },
    from: frontal,
    to: { uz: 'Talamus, Vim yadrosi', en: 'Vim nucleus of the thalamus' },
    diameter: 2,
    refs: dbs('papavassiliou2004', 'gross2006'),
    note: {
      uz: "Nishon adabiyotdagi AC–PC koordinatasi bo'yicha qo'yilgan. Kirish manbalardagidek toj chokidan oldinda; harakat po'stlog'i va tomirlarga tegmaydigan nuqta tanlangan. Bu model boshida burchaklar manbadagidan 8–11° ga (ikki burchak yig'indisi) farq qiladi. U modeldagi talamus ichiga tushadi.",
      en: "The target follows the published AC–PC coordinates. The entry is ahead of the coronal suture as published, at a point clear of the motor cortex and the vessels. On the head of this model the angles differ from the published ones by 8–11° (both angles added). It falls inside this model's thalamus.",
    },
  },
]
export const CORRIDOR_BY_ID = new Map(CORRIDORS.map((c) => [c.id, c]))

const data = raw as unknown as Record<CorridorId, Record<CorridorSide, { entry: Mni; target: Mni }>> & { targets: Record<string, Mni> }
export const corridorPoints = (id: CorridorId, side: CorridorSide) => data[id][side]
/** Deep structures to aim at: the point of each farthest from its own surface. */
export const CORRIDOR_TARGETS: { id: string; point: Mni }[] = Object.entries(data.targets).map(([id, point]) => ({ id, point }))
