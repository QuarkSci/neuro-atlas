import type { ContentText, Gender } from '../locale'
import namesJson from './names.json'

/** Names: each one with its source (or the lack of one) in glossary/. */
export const names = namesJson as unknown as Record<string, [string, Gender]>

/** Texts in the same files as the originals, src/data/content/*.json. */
const files = import.meta.glob<Record<string, ContentText>>('./content/*.json', { eager: true, import: 'default' })
export const content: Record<string, ContentText> = Object.assign({}, ...Object.values(files))
