import raw from './colours.json'
import type { L10n, Part, SystemId } from './types'

/**
 * Every colour of the gross anatomy: the model, its cut faces, the list
 * swatches and the holograms all ask here. The numbers are solved so that
 * touching structures differ (`pipeline/palette.py` → `colours.json`).
 */
export type ColorMode = 'real' | 'atlas'
/** What a colour stands for in the atlas palette; fresh tissue has only its own. */
export type ColorBasis = 'structure' | 'system' | 'lobe' | 'supply'

export interface ColorLook {
  mode: ColorMode
  basis: ColorBasis
  /** The palette solved for red-green colour blindness first. */
  safe: boolean
}

type Hex = Record<string, string>
const data = raw as unknown as {
  atlas: Hex
  safe: Hex
  real: Hex
  'by-system': Record<'atlas' | 'safe', Hex>
  'by-lobe': Record<'atlas' | 'safe', Hex>
  'by-supply': Record<'atlas' | 'safe', Hex>
  lobe: Record<string, string>
  supply: Record<string, string[]>
}

/** Fresh tissue of the systems that are not solved structure by structure. */
const REAL_SYSTEM: Partial<Record<SystemId, string>> = {
  // The shadowed depth of a groove, pia and small vessels.
  sulci: '#5a2c28',
  arteries: '#a8231d',
  veins: '#43437c',
  // Dura: dense, pearly connective tissue.
  meninges: '#b3a8a2',
  skull: '#bdb5a4',
}

/** Outside the chosen grouping: present, but not competing with it. */
const NEUTRAL = '#97958f'

/** Side-free name of a gross part (`concept()` in pipeline/palette.py). */
export function plainName(id: string): string {
  return id
    .replace(/^g-/, '')
    .replace(/\b(left|right)/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .replace('of-of', 'of')
}

const darker = (hex: string) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.55)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')

/** Vessels drawn over cut tissue as a warning, not as part of the model: the same bright pair on every palette. */
export const VESSEL_OVERLAY: Partial<Record<SystemId, string>> = { arteries: '#ff5147', veins: '#5f7dff' }
/** The corridor's own tint: a tool, never a tissue colour. */
export const CORRIDOR_TINT = '#38b6ff'

/** Colour of a gross structure, and whether it is its own (a shared group colour may be shaded a little per structure). */
export function grossColor(id: string, system: SystemId, look: ColorLook): { hex: string; own: boolean } {
  const name = plainName(id)
  if (look.mode === 'real') return data.real[name] ? { hex: data.real[name], own: true } : { hex: REAL_SYSTEM[system] ?? NEUTRAL, own: false }
  const set = look.safe ? 'safe' : 'atlas'
  const bySystem = data['by-system'][set][system]
  if (look.basis === 'structure' && data[set][name]) return { hex: data[set][name], own: true }
  if (look.basis === 'structure' || look.basis === 'system') return { hex: bySystem, own: false }
  if (look.basis === 'lobe') {
    const g = data.lobe[name]
    if (g) return { hex: data['by-lobe'][set][g], own: false }
    return { hex: ['arteries', 'veins', 'white-matter', 'sulci'].includes(system) ? bySystem : NEUTRAL, own: false }
  }
  const g = data.supply[name]?.[0]
  // An artery lies on the very tissue it feeds: a darker shade of the same colour, or it would vanish there.
  if (g && system === 'arteries') return { hex: darker(data['by-supply'][set][g]), own: true }
  return { hex: g ? data['by-supply'][set][g] : system === 'white-matter' || system === 'sulci' ? bySystem : NEUTRAL, own: false }
}

/** The structures a system's swatch stands for. */
const LEADS: Partial<Record<SystemId, string[]>> = {
  telencephalon: ['superior-frontal-gyrus', 'superior-parietal-lobule', 'middle-temporal-gyrus', 'lingual-gyrus', 'cingulate-gyrus'],
  'basal-ganglia': ['putamen', 'caudate-nucleus', 'globus-pallidus'],
  diencephalon: ['thalamus', 'hypothalamus'],
  brainstem: ['pons', 'medulla-oblongata', 'superior-colliculus'],
  cerebellum: ['cerebellum'],
  ventricles: ['lateral-ventricle', 'third-ventricle'],
  'white-matter': ['corpus-callosum'],
  'cranial-nerves': ['optic-nerve'],
  arteries: ['trunk-of-middle-cerebral-artery', 'anterior-cerebral-artery', 'calcarine-artery', 'trunk-of-basilar-artery'],
}

/** The colours a whole system has on the model, leading structure first. */
export function systemColors(system: SystemId, look: ColorLook): string[] {
  return [...new Set((LEADS[system] ?? ['']).map((n) => grossColor(n, system, look).hex))]
}

/** CSS background of a swatch: one colour, or a small pie of several. */
export function swatch(colors: string[]): string {
  if (colors.length < 2) return colors[0]
  const n = 100 / colors.length
  return `conic-gradient(${colors.map((c, i) => `${c} ${(i * n).toFixed(1)}% ${((i + 1) * n).toFixed(1)}%`).join(', ')})`
}

export const LOBE_NAMES: Record<string, L10n> = {
  frontal: { en: 'Frontal lobe', uz: "Peshona bo'lagi" },
  parietal: { en: 'Parietal lobe', uz: "Tepa bo'lagi" },
  temporal: { en: 'Temporal lobe', uz: "Chakka bo'lagi" },
  occipital: { en: 'Occipital lobe', uz: "Ensa bo'lagi" },
  limbic: { en: 'Limbic lobe', uz: "Limbik bo'lak" },
  insula: { en: 'Insula', uz: 'Orolcha' },
}

export const SUPPLY_NAMES: Record<string, L10n> = {
  aca: { en: 'Anterior cerebral artery (ACA)', uz: 'Oldingi miya arteriyasi (ACA)' },
  mca: { en: 'Middle cerebral artery (MCA)', uz: "O'rta miya arteriyasi (MCA)" },
  pca: { en: 'Posterior cerebral artery (PCA)', uz: 'Orqa miya arteriyasi (PCA)' },
  acha: { en: 'Anterior choroidal artery (AChA)', uz: 'Oldingi xorioidal arteriya (AChA)' },
  circle: { en: 'ICA and circle of Willis branches', uz: 'ICA va Villiz halqasi tarmoqlari' },
  vb: { en: 'Vertebrobasilar system', uz: 'Vertebrobazilar tizim' },
}

const namesOf = (basis: ColorBasis) => (basis === 'lobe' ? LOBE_NAMES : basis === 'supply' ? SUPPLY_NAMES : null)

/** Group of a structure under the current grouping (null when it has none). */
export function groupName(part: Part, look: ColorLook): L10n | null {
  const names = look.mode === 'atlas' && part.layer === 'gross' ? namesOf(look.basis) : null
  if (!names) return null
  const name = plainName(part.id)
  const g = look.basis === 'lobe' ? data.lobe[name] : data.supply[name]?.[0]
  return g ? names[g] : null
}

/** Legend of a grouping: its groups with their colours; empty when colours are per structure or per system. */
export function colorKey(look: ColorLook): { id: string; name: L10n; color: string }[] {
  const names = look.mode === 'atlas' ? namesOf(look.basis) : null
  if (!names) return []
  const set = data[look.basis === 'lobe' ? 'by-lobe' : 'by-supply'][look.safe ? 'safe' : 'atlas']
  return Object.entries(names).map(([id, name]) => ({ id, name, color: set[id] }))
}

/** Is this gross part in that legend group? */
export function inGroup(id: string, basis: ColorBasis, group: string): boolean {
  const name = plainName(id)
  return basis === 'lobe' ? data.lobe[name] === group : data.supply[name]?.[0] === group
}

/** Main artery of a gross structure and the one it shares a border zone with. */
export function supplyOf(part: Part): { id: string; name: L10n }[] {
  if (part.layer !== 'gross' || part.system === 'arteries') return []
  return (data.supply[plainName(part.id)] ?? []).map((id) => ({ id, name: SUPPLY_NAMES[id] }))
}
