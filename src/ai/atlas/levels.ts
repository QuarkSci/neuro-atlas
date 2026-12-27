import type { L10n } from '@/data/types'

/**
 * The three strengths of "Neuro Atlas AI": the reader picks how hard the
 * question is, not a model name; the model behind it is shown, never hidden.
 * Prices are USD per million tokens (OpenRouter passes the makers' own
 * prices through; read 2026-12-28) and the question cost is an estimate
 * until stage 2 measures real answers.
 */
export type Level = 'fast' | 'strong' | 'research'

export interface LevelSpec {
  id: Level
  /** OpenRouter model id. */
  model: string
  modelName: string
  name: L10n
  hint: L10n
  /** USD per 1M tokens. */
  price: { input: number; cached: number; output: number }
  /** What one question is expected to cost, in millionths of a dollar: held back before the answer starts. */
  question: number
}

export const LEVELS: LevelSpec[] = [
  {
    id: 'fast',
    model: 'anthropic/claude-haiku-5.5',
    modelName: 'Claude Haiku 5.5',
    name: { en: 'Fast', uz: 'Tez' },
    hint: { en: 'Quick facts and short explanations.', uz: 'Tezkor faktlar va qisqa tushuntirish.' },
    price: { input: 0.1, cached: 0.01, output: 0.5 },
    question: 2_000,
  },
  {
    id: 'strong',
    model: 'anthropic/claude-opus-5.6',
    modelName: 'Claude Opus 5.6',
    name: { en: 'Strong', uz: 'Kuchli' },
    hint: { en: 'Hard questions, lesions and cases, step by step.', uz: "Qiyin savollar, o'choqlar va keyslar, bosqichma-bosqich." },
    price: { input: 4, cached: 0.2, output: 20 },
    question: 50_000,
  },
  {
    id: 'research',
    model: 'anthropic/claude-fable-5.2',
    modelName: 'Claude Fable 5.2',
    name: { en: 'Research', uz: 'Tadqiqot' },
    hint: {
      en: 'PhD and neurosurgeon level, with references checked in PubMed and Crossref.',
      uz: 'PhD va neyroxirurg darajasi, manbalari PubMed va Crossref bilan tekshiriladi.',
    },
    price: { input: 8, cached: 0.2, output: 40 },
    question: 100_000,
  },
]

export const LEVEL = Object.fromEntries(LEVELS.map((x) => [x.id, x])) as Record<Level, LevelSpec>
export const levelOfModel = (model?: string) => LEVELS.find((x) => x.model === model)
