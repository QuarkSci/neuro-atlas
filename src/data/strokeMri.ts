import type { L10n } from '@/data/types'

/**
 * How a complete infarct looks on MRI from the first hour to half a year.
 * ADC and the two T2 curves are drawn through what serial studies measured; DWI is not a curve of its own but follows from
 * them as in a scanner: T2 signal × exp(−b × ADC). Points without a source of their own are marked `rough`.
 */
export type StrokeKind = 'dwi' | 'adc' | 'flair' | 't2' | 't1'
export const STROKE_KINDS: StrokeKind[] = ['dwi', 'adc', 'flair', 't2', 't1']
export const HOURS = { min: 1, max: 180 * 24 }
/** b value (s/mm²) and the ADC of healthy brain (mm²/s) of the modelled DWI. */
export const B = 1000
export const ADC0 = 0.8e-3
const D = 24

type Curve = [hours: number, ratio: number][]
/** Signal of the infarct against healthy brain. */
const CURVES: Record<'adc' | 'flair' | 't2' | 't1' | 'cavity', Curve> = {
  // Schlaug 1997: 58 % of normal on average for the first 96 h, rising from day 7. Lansberg 2001: normal in week 2, above it later.
  adc: [
    [1, 0.72], // rough
    [3, 0.6],
    [4 * D, 0.58],
    [7 * D, 0.75],
    [11 * D, 1],
    [21 * D, 1.35], // rough
    [60 * D, 1.9], // rough
    [180 * D, 2.2], // rough
  ],
  // PRE-FLAIR 2011: usually not visible in the first 4.5 h. Lansberg 2001: rises at first, then stays.
  flair: [
    [1, 1],
    [3, 1.02],
    [4.5, 1.06],
    [8, 1.2], // rough
    [D, 1.42], // rough
    [3 * D, 1.62], // rough
    [180 * D, 1.6],
  ],
  // Lansberg 2001: rises, dips a little in week 2, rises again after day 14. O'Brien 2004: the dip ("fogging") at a median of 10 days.
  t2: [
    [1, 1],
    [4.5, 1.02],
    [8, 1.1], // rough
    [D, 1.28], // rough
    [4 * D, 1.5], // rough
    [10 * D, 1.24], // rough
    [14 * D, 1.24], // rough
    [30 * D, 1.5], // rough
    [180 * D, 1.6], // rough
  ],
  // The size of the T1 change is rough throughout.
  t1: [
    [1, 1],
    [12, 0.98],
    [D, 0.93],
    [7 * D, 0.82],
    [30 * D, 0.72],
    [180 * D, 0.62],
  ],
  // Share of the core turned into fluid (encephalomalacia), rough.
  cavity: [
    [21 * D, 0],
    [60 * D, 0.45],
    [180 * D, 0.92],
  ],
}

function at(c: Curve, hours: number) {
  if (hours <= c[0][0]) return c[0][1]
  for (let i = 1; i < c.length; i++)
    if (hours <= c[i][0]) {
      const [a, va] = c[i - 1],
        [b, vb] = c[i]
      return va + ((vb - va) * Math.log(hours / a)) / Math.log(b / a)
    }
  return c[c.length - 1][1]
}

export interface Look extends Record<StrokeKind, number> {
  cavity: number
}
export function lookAt(hours: number): Look {
  const adc = at(CURVES.adc, hours),
    t2 = at(CURVES.t2, hours)
  return { adc, t2, flair: at(CURVES.flair, hours), t1: at(CURVES.t1, hours), dwi: t2 * Math.exp(-B * ADC0 * (adc - 1)), cavity: at(CURVES.cavity, hours) }
}

const t = (en: string, uz: string): L10n => ({ en, uz })
/** Stages: Allen 2012. */
export const STAGES: { until: number; name: L10n; read: L10n }[] = [
  {
    until: 6,
    name: t('Early hyperacute', "Eng o'tkir davr, boshi"),
    read: t(
      'DWI is bright and the ADC map dark: water is trapped in swollen cells. FLAIR and T2 may still look normal.',
      "DWI yorug', ADC xaritasi qora: suv shishgan hujayralar ichida qolgan. FLAIR va T2 hali normal ko'rinishi mumkin.",
    ),
  },
  {
    until: 24,
    name: t('Late hyperacute', "Eng o'tkir davr, oxiri"),
    read: t(
      'FLAIR and T2 begin to brighten: water is entering the tissue. DWI stays bright, ADC dark.',
      "FLAIR va T2 yorisha boshlaydi: to'qimaga suv kiryapti. DWI yorug', ADC qoraligicha.",
    ),
  },
  {
    until: 7 * D,
    name: t('Acute', "O'tkir davr"),
    read: t(
      'Bright on DWI, FLAIR and T2, dark on ADC. Swelling is greatest now; it is not drawn here.',
      "DWI, FLAIR va T2 da yorug', ADC da qora. Shish hozir eng katta, u bu yerda chizilmagan.",
    ),
  },
  {
    until: 21 * D,
    name: t('Subacute', "O'tkir osti davri"),
    read: t(
      'ADC passes through normal while DWI is still bright from T2 alone (T2 shine-through). On T2 the infarct can fade for a while (fogging).',
      "ADC normaga qaytadi, DWI esa faqat T2 hisobiga yorug' qoladi (T2 shine-through). T2 da o'choq vaqtincha xiralashishi mumkin (fogging).",
    ),
  },
  {
    until: Infinity,
    name: t('Chronic', 'Surunkali davr'),
    read: t(
      'The dead core turns into fluid: dark on FLAIR and T1, bright on ADC and T2. A bright rim of scar stays on FLAIR.',
      "O'lgan markaz suyuqlikka aylanadi: FLAIR va T1 da qora, ADC va T2 da yorug'. FLAIR da chetida yorug' chandiq hoshiyasi qoladi.",
    ),
  },
]
export const stageAt = (hours: number) => STAGES.find((s) => hours < s.until)!

/** The slider runs over the logarithm of time: hours at first, months at the end. */
export const hoursOf = (v: number) => HOURS.min * (HOURS.max / HOURS.min) ** v
export const shareOf = (hours: number) => Math.log(hours / HOURS.min) / Math.log(HOURS.max / HOURS.min)
export function timeText(hours: number): L10n {
  if (hours < 23.5) {
    const n = hours < 10 ? Math.round(hours * 2) / 2 : Math.round(hours)
    return t(`${n} h`, `${String(n).replace('.', ',')} soat`)
  }
  const d = Math.round(hours / D)
  if (d < 14) return t(`${d} d`, `${d} kun`)
  if (d < 60) return t(`${Math.round(d / 7)} wk`, `${Math.round(d / 7)} hafta`)
  return t(`${Math.round(d / 30)} mo`, `${Math.round(d / 30)} oy`)
}
export const TICKS = [1, 4.5, D, 7 * D, 21 * D, 180 * D]

export const STROKE_MRI_TEXT = {
  time: t('Time since onset', 'Insultdan keyingi vaqt'),
  planes: t('Three planes', 'Uch tekislik'),
  four: t('All sequences', 'Hamma rejim'),
  made: t(
    'Modelled picture, not a patient: the whole territory is taken as dead, without collaterals, swelling or bleeding. Do not use it to date a real stroke.',
    "Tasvir modellashtirilgan, bemor rasmi emas: butun hudud o'lgan deb olingan, yordamchi qon yo'llari, shish va qon quyilishi hisobga olinmagan. Haqiqiy insult vaqtini aniqlash uchun emas.",
  ),
  // Loos 2012: 94 % of 82 after 2 years. Lee 2017: 52 % of 64 after 23 months on average, 14 to 8 mm. Moreau 2012: at 90 days T1 94 %, FLAIR in brain stem and thalamus 10 of 18.
  small: t(
    'Most small deep infarcts hollow out and shrink: a cavity was found in 52 % to 94 % after about two years. In the thalamus and brain stem FLAIR showed it in only 10 of 18 patients, so look at T1 as well. The cavity is always drawn here, the shrinking is not.',
    "Kichik chuqur infarktlarning ko'pida bo'shliq hosil bo'ladi va o'choq kichrayadi: taxminan ikki yildan keyin bo'shliq 52–94 % bemorda topilgan. Talamus va miya ustunida FLAIR uni 18 bemordan faqat 10 tasida ko'rsatgan, shuning uchun T1 ga ham qarang. Bu yerda bo'shliq doim chizilgan, kichrayish chizilmagan.",
  ),
  expert: t('For specialists: signal over time', "Mutaxassis uchun: signal vaqt bo'yicha"),
  ratio: t('Infarct signal ÷ healthy side', "O'choq signali ÷ sog'lom tomon"),
  mismatch: t('DWI–FLAIR mismatch: seen on DWI, not on FLAIR.', "DWI–FLAIR nomuvofiqligi: DWI da ko'rinadi, FLAIR da yo'q."),
  match: t('No DWI–FLAIR mismatch: FLAIR has changed too.', "DWI–FLAIR nomuvofiqligi yo'q: FLAIR ham o'zgargan."),
  why: t(
    'Mismatch points to a stroke under 4.5 h old (sensitivity 62 %, specificity 78 %, 543 patients). In WAKE-UP it selected patients with an unknown onset for thrombolysis: good outcome 53 % against 42 %.',
    "Nomuvofiqlik insult 4,5 soatdan yangi ekanini ko'rsatadi (sezgirlik 62 %, o'ziga xoslik 78 %, 543 bemor). WAKE-UP sinovida boshlanish vaqti noma'lum bemorlar trombolizisga shu belgi bilan tanlangan: yaxshi natija 53 %, platseboda 42 %.",
  ),
}
export const STROKE_MRI_REFS = [
  { label: 'Allen 2012', url: 'https://doi.org/10.1148/rg.325115760' },
  { label: 'Schlaug 1997', url: 'https://doi.org/10.1212/wnl.49.1.113' },
  { label: 'Lansberg 2001', url: 'https://pubmed.ncbi.nlm.nih.gov/11290470/' },
  { label: "O'Brien 2004", url: 'https://doi.org/10.1007/s00234-004-1230-2' },
  { label: 'Loos 2012', url: 'https://doi.org/10.1161/STROKEAHA.112.660076' },
  { label: 'Moreau 2012', url: 'https://doi.org/10.1161/STROKEAHA.111.647859' },
  { label: 'Lee 2017', url: 'https://doi.org/10.1016/j.jstrokecerebrovasdis.2017.01.017' },
  { label: 'PRE-FLAIR 2011', url: 'https://doi.org/10.1016/S1474-4422(11)70192-2' },
  { label: 'WAKE-UP 2018', url: 'https://doi.org/10.1056/NEJMoa1804355' },
]
