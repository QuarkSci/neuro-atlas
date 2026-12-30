import { CONCEPTS, PARTS } from '@/data'
import { contentEntry } from '@/data/content'
import { putVars } from '@/data/l10n'
import { reindex } from '@/data/search'
import type { L10n, Part } from '@/data/types'
import type { ExtraLang, UiLang } from '@/store/useAtlas'
import type { RawQuestion } from '@/quiz/engine'
import type { STRINGS } from './strings'

/**
 * Languages beyond English and Uzbek. Each lives in its own folder and is
 * fetched only when a reader picks it, so nobody else downloads it. A text
 * with no translation yet reads in English (in Uzbek for a language with uzbekRest).
 */

type Widen<T> = T extends string ? string : T extends (...a: infer A) => string ? (...a: A) => string : { [K in keyof T]: Widen<T[K]> }
export type LocaleStrings = Widen<(typeof STRINGS)['en']>

/** Grammatical gender of a name (plural: 'p'), which the word for its side has to follow. */
export type Gender = 'm' | 'f' | 'n' | 'p'
export interface QuizText {
  q: string
  options: string[]
  why: string
}
export type ContentText = Partial<Record<'description' | 'role' | 'clinical' | 'expert', string>>

export interface Locale {
  strings: LocaleStrings
  /** Short labels written inline in the code, looked up by their English text. */
  phrases: Record<string, string>
  /** Structure names by concept, without a side, in lower case unless a proper name comes first. */
  names: Record<string, [name: string, gender: Gender]>
  content: Record<string, ContentText>
  /** Questions of one topic by id; a topic is fetched when its quiz is opened. */
  quiz?: Record<string, () => Promise<Record<string, QuizText>>>
  sided: (name: string, gender: Gender, side: 'left' | 'right') => string
  /** What is not translated yet reads in Uzbek, which its readers know, instead of English. */
  uzbekRest?: boolean
  /** Small letters, where the language has its own pairs. */
  lower?: (s: string) => string
}

const LOADERS: Record<ExtraLang, () => Promise<{ default: Locale }>> = {
  ru: () => import('./ru'),
  kaa: () => import('./kaa'),
}
const loaded = new Map<ExtraLang, Locale>()

export const isExtraLang = (l: string | null | undefined): l is ExtraLang => !!l && Object.hasOwn(LOADERS, l)
export const localeStrings = (l: ExtraLang) => loaded.get(l)?.strings

/** Its own words for a text, if the language has them. */
const own = (text: L10n, lang: ExtraLang) => text[lang] ?? loaded.get(lang)?.phrases[text.en]
const whole = (text: L10n, lang: ExtraLang): boolean => (text.parts ? text.parts.every((p) => typeof p === 'string' || whole(p, lang)) : own(text, lang) !== undefined)

export function inLang(text: L10n, lang: UiLang): string {
  // A sentence with a piece missing is shown in Uzbek as a whole, not in two languages mixed.
  if (isExtraLang(lang) && loaded.get(lang)?.uzbekRest && !whole(text, lang)) return text.uz ?? text.en
  if (text.parts && isExtraLang(lang)) {
    const s = text.parts.map((p) => (typeof p === 'string' ? p : inLang(p, lang))).join('')
    const filled = text.vars ? putVars(s, text.vars) : s
    return text.lower ? (loaded.get(lang)?.lower ?? ((x: string) => x.toLowerCase()))(filled) : filled
  }
  return (isExtraLang(lang) ? own(text, lang) : text[lang]) ?? text.en
}

/** The capital of the dotless ı (Karakalpak) is Í. */
const capital = (s: string) => (s.charAt(0) === 'ı' ? 'Í' : s.charAt(0).toUpperCase()) + s.slice(1)
const otherSide = (concept: string) => concept.replace(/\b(left|right)\b/g, (m) => (m === 'left' ? 'right' : 'left'))

/** Write a language's names and texts onto the catalogue, next to the English ones. */
function merge(lang: ExtraLang, loc: Locale) {
  const nameOf = (concept: string) => loc.names[concept] ?? loc.names[otherSide(concept)]
  const partName = (p: Part) => {
    const n = nameOf(p.concept)
    return n && capital(p.side === 'left' || p.side === 'right' ? loc.sided(n[0], n[1], p.side) : n[0])
  }
  for (const p of PARTS) {
    const name = partName(p)
    if (name) p.name[lang] = name
  }
  for (const c of CONCEPTS) {
    const n = nameOf(c.id)
    if (n) c.name[lang] = capital(n[0])
  }
  for (const [concept, text] of Object.entries(loc.content)) {
    const entry = contentEntry(concept)
    if (!entry) continue
    for (const k of ['description', 'role', 'clinical', 'expert'] as const) if (entry[k] && text[k]) entry[k][lang] = text[k]
  }
}

/** Put a language's texts onto the questions of a topic. A question without one stays in English. */
export async function translateQuiz(bank: RawQuestion[], topic: string, lang: UiLang): Promise<RawQuestion[]> {
  if (!isExtraLang(lang)) return bank
  const texts = await loaded.get(lang)?.quiz?.[topic]?.()
  if (!texts) return bank
  for (const r of bank) {
    const t = texts[r.id]
    if (!t) continue
    r.q[lang] = t.q
    r.why[lang] = t.why
    r.options.forEach((o, i) => (o[lang] = t.options[i]))
  }
  return bank.slice() // a new list, so the open quiz redraws
}

export async function loadLocale(lang: ExtraLang): Promise<void> {
  if (loaded.has(lang)) return
  const loc = (await LOADERS[lang]()).default
  if (loaded.has(lang)) return
  merge(lang, loc)
  loaded.set(lang, loc)
  reindex()
}
