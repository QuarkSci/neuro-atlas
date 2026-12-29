import { useCallback } from 'react'
import { isExtraLang, inLang, localeStrings } from './locale'
import { useAtlas } from '@/store/useAtlas'
import type { L10n } from '@/data/types'
import { STRINGS, type Strings } from './strings'

/** UI strings for the active language. */
export function useT(): Strings {
  const lang = useAtlas((s) => s.lang)
  return (isExtraLang(lang) ? (localeStrings(lang) ?? STRINGS.en) : STRINGS[lang]) as Strings
}

/** Resolve a catalogue field in the active language, falling back to English (the source atlases' language). */
export function useL() {
  const lang = useAtlas((s) => s.lang)
  return useCallback((text: L10n | undefined) => (text ? inLang(text, lang) : ''), [lang])
}
