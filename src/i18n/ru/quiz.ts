import type { QuizText } from '../locale'

/** Questions by topic, in the same files as the originals, src/data/quiz/*.json. */
const files = import.meta.glob<Record<string, QuizText>>('./quiz/*.json', { import: 'default' })
export const quiz = Object.fromEntries(Object.entries(files).map(([p, load]) => [p.replace(/^.*\/(.+)\.json$/, '$1'), load]))
