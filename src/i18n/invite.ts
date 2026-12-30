import type { ExtraLang } from '@/store/useAtlas'

/**
 * A language its speakers are still reading through opens only from a link that
 * names it in that language: quarkneuro.com/?til=qaraqalpaqsha. This is not a
 * lock (the texts are in the public code), it keeps an unread translation out of
 * everyone else's menu. To open the language to all, take it out of LINKS.
 */
const LINKS: Record<string, ExtraLang> = { qaraqalpaqsha: 'kaa' }
const KEY = 'na:invited'

const byLink = Object.values(LINKS)
let invited: string | null = null
/** The language the page was opened for, if the link names one. */
export let linkLang: ExtraLang | undefined

try {
  const url = new URL(location.href)
  const word = url.searchParams.get('til')?.trim().toLowerCase()
  if (word && Object.hasOwn(LINKS, word)) {
    linkLang = invited = LINKS[word]
    // Off the address, so a reload keeps whatever language is picked afterwards.
    url.searchParams.delete('til')
    history.replaceState(history.state, '', url)
    localStorage.setItem(KEY, invited)
    localStorage.setItem('na:lang', invited)
  } else invited = localStorage.getItem(KEY)
} catch {
  // Storage is blocked: the link still works for this visit.
}

/** Whether this reader may pick the language. */
export const isOpen = (l: ExtraLang) => !byLink.includes(l) || invited === l
