import type { L10n } from './types'

/**
 * Texts put together from smaller ones. English and Uzbek are joined at once;
 * the pieces are kept so that a language from src/i18n/<lang>/ can translate
 * each of them (inLang) — it never sees the finished English sentence.
 */
export const uzOf = (x: L10n) => x.uz ?? x.en

type Piece = L10n | string
const each = (f: (x: L10n) => string, parts: Piece[]) => parts.map((p) => (typeof p === 'string' ? p : f(p))).join('')

/** Pieces side by side. */
export const tr = (...parts: Piece[]): L10n => ({ en: each((x) => x.en, parts), uz: each(uzOf, parts), parts })

/** Pieces with a separator between them, spread into tr(). */
export const joined = (list: L10n[], sep = ', '): Piece[] => list.flatMap((x, i) => (i ? [sep, x] : [x]))

/** The same text in lower case, for the middle of a sentence. */
export const lower = (x: L10n): L10n => ({ en: x.en.toLowerCase(), uz: uzOf(x).toLowerCase(), parts: [x], lower: true })

export const putVars = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))

/** "{n} mm apart" with its numbers filled in. */
export const fill = (x: L10n, vars: Record<string, string | number>): L10n => ({ en: putVars(x.en, vars), uz: putVars(uzOf(x), vars), parts: [x], vars })

/** Units, which some languages write in their own letters. */
export const UNIT = {
  mm: { en: 'mm', uz: 'mm' },
  mm2: { en: 'mm²', uz: 'mm²' },
  cm2: { en: 'cm²', uz: 'cm²' },
  cm3: { en: 'cm³', uz: 'cm³' },
  ml: { en: 'ml', uz: 'ml' },
  um: { en: 'µm/px', uz: 'µm/px' },
  voxel: { en: 'mm voxel', uz: 'mm voxel' },
} satisfies Record<string, L10n>

/** A short code (MCA, SCA) that some languages write in their own letters. */
export const code = (s: string): L10n => ({ en: s, uz: s })
