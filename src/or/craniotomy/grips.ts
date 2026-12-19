import type { L10n } from '../types'

/**
 * How each instrument of the craniotomy is held (RL-C2): name of the grip, what steadies the hand, the angle of the shaft to the surface
 * (90° = perpendicular) with its usual range, and what leaving that range risks. `source` says where a statement comes from; every number
 * without one is an approximate teaching value.
 */
export type GripId = 'scalpel' | 'clips' | 'perforator' | 'craniotome' | 'scissors' | 'forceps'

export interface GripInfo {
  name: L10n
  support: L10n
  /** Angle of the shaft to the surface, degrees: the pose the simulator starts from, and the range that is not flagged. */
  angle: number
  range: [number, number]
  surface: 'skin' | 'bone' | 'dura'
  risk: L10n
  source: string | null
}

export const GRIPS: Record<GripId, GripInfo> = {
  scalpel: {
    name: { uz: 'Stol pichog‘i usuli (kaft ostida)', en: 'Table-knife (palmar) grip' },
    support: {
      uz: 'Qo‘l tiralmaydi: ko‘rsatkich barmoq dasta ustidan bosadi, harakat yelkadan.',
      en: 'No rest: the index presses on the back of the handle, the whole arm moves.',
    },
    angle: 38,
    range: [25, 55],
    surface: 'skin',
    risk: {
      uz: 'Juda tik tutilsa, tig‘ qorni emas, uchi kesadi: kesma notekis va chuqur. Tig‘ yonga yotsa, qirra qiya bo‘ladi va yomon tutashadi.',
      en: 'Held too steep, the point cuts instead of the belly: an uneven, deep line. A blade leaning sideways bevels the edges, which then meet badly.',
    },
    source: 'UW General Surgery Technical Skills, “Instrument handling: scalpels” (10-tig‘, teriga perpendikulyar)',
  },
  clips: {
    name: { uz: 'Halqali ushlash (bosh va nomsiz barmoq)', en: 'Ring grip (thumb and ring finger)' },
    support: { uz: 'Ko‘rsatkich barmoq dasta bo‘ylab yo‘naltiradi.', en: 'The index steadies the shank.' },
    angle: 58,
    range: [35, 85],
    surface: 'skin',
    risk: { uz: 'Klips galeani ushlamasa, sirg‘alib tushadi va qirra qonaydi.', en: 'A clip that misses the galea slips off and the edge bleeds.' },
    source: null,
  },
  perforator: {
    name: { uz: 'Kuchli ushlash (musht)', en: 'Power grip (fist)' },
    support: {
      uz: 'Barmoqlar korpusni to‘liq o‘raydi. Amalda ikkinchi qo‘l uchini yo‘naltiradi (bu yerda ko‘rsatilmagan).',
      en: 'The fingers wrap the body. In practice the other hand guides the nose (not shown here).',
    },
    angle: 90,
    range: [80, 90],
    surface: 'bone',
    risk: {
      uz: 'Qiya tutilsa yoki tebratilsa, avtomatik to‘xtash ishlamay qolishi va dura yirtilishi mumkin.',
      en: 'Tilted or rocked, the clutch may not release and the dura can be torn.',
    },
    source: 'Acra-Cut perforator qo‘llanmasi: suyakka 90°, tebratmasdan (10° chegara taxminiy)',
  },
  craniotome: {
    name: { uz: 'Qalamdek ushlash', en: 'Pen grip' },
    support: {
      uz: 'Jimjiloq va nomsiz barmoq boshga tiraladi. Tayangan bilakda titrash taxminan 2,7 marta kam.',
      en: 'Little and ring finger rest on the head. With the wrist supported tremor is about 2.7 times smaller.',
    },
    angle: 80,
    range: [68, 90],
    surface: 'bone',
    risk: {
      uz: 'Ko‘p qiyshaysa, himoya oyoqchasi suyak ostida yotmaydi: dura yirtiladi yoki tig‘ qisilib sinadi.',
      en: 'Leaning too far, the footplate leaves the inner table: the dura tears or the blade jams and breaks.',
    },
    source: 'Coulson 2010, doi:10.1002/micr.20776 (titrash); Houten 2021, doi:10.7759/cureus.14893 (oyoqcha va dura, umurtqada)',
  },
  scissors: {
    name: { uz: 'Halqali ushlash + ikkinchi qo‘lda pinset', en: 'Ring grip, forceps in the other hand' },
    support: {
      uz: 'Ko‘rsatkich barmoq dasta bo‘ylab, jimjiloq suyak chetiga tiralishi mumkin. Pinset dura chetini ko‘tarib turadi.',
      en: 'Index along the shank; the little finger may rest on the bone edge. The forceps lift the dural edge.',
    },
    angle: 32,
    range: [18, 50],
    surface: 'dura',
    risk: {
      uz: 'Tik tushsa, pastki tig‘ po‘stloq yoki venaga tegadi: tig‘ dura ostida yotiq yuradi.',
      en: 'Too steep, the lower blade meets cortex or a vein: it should lie flat under the dura.',
    },
    source: null,
  },
  forceps: {
    name: { uz: 'Pinset: qalamdek ushlash', en: 'Forceps: pen grip' },
    support: { uz: 'Kaft qirrasi tayanadi.', en: 'The edge of the hand rests.' },
    angle: 40,
    range: [30, 80],
    surface: 'dura',
    risk: { uz: 'Qattiq siqilsa dura yirtiladi.', en: 'Squeezed hard it tears the dura.' },
    source: null,
  },
}
