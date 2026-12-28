import type { L10n } from '@/data/types'

/**
 * The models behind Quark Neuro AI, in three tiers named after what they do
 * in the brain. A tier holds each maker's equivalent model; the reader picks
 * the model itself. Ids and prices: OpenRouter's public list, read 2026-12-28
 * (USD per million tokens, the makers' own prices).
 */
export type Tier = 'axon' | 'nucleus' | 'cortex'

export const TIERS: { id: Tier; name: string; hint: L10n }[] = [
  { id: 'axon', name: 'Axon', hint: { en: 'Quick facts, short answers', uz: 'Tezkor fakt, qisqa javob' } },
  { id: 'nucleus', name: 'Nucleus', hint: { en: 'Explanations, everyday study', uz: "Tushuntirish, kundalik o'qish" } },
  { id: 'cortex', name: 'Cortex', hint: { en: 'Hard cases and research', uz: 'Murakkab keyslar, tadqiqot' } },
]

export interface AtlasModel {
  /** OpenRouter model id. */
  id: string
  name: string
  maker: string
  tier: Tier
  /** USD per 1M tokens. */
  price: { input: number; cached: number; output: number }
}

const m = (tier: Tier, maker: string, id: string, name: string, input: number, output: number, cached: number): AtlasModel => ({
  tier,
  maker,
  id,
  name,
  price: { input, output, cached },
})

export const MODELS: AtlasModel[] = [
  m('axon', 'Anthropic', 'anthropic/claude-haiku-5.5', 'Claude Haiku 5.5', 0.1, 0.5, 0.01),
  m('axon', 'OpenAI', 'openai/gpt-6-luna', 'GPT-6 Luna', 0.1, 0.5, 0.01),
  m('axon', 'Google', 'google/gemini-helium', 'Gemini Helium', 1.5, 7.5, 0.075),
  m('nucleus', 'Anthropic', 'anthropic/claude-sonnet-5.6', 'Claude Sonnet 5.6', 2, 10, 0.1),
  m('nucleus', 'OpenAI', 'openai/gpt-6.2-sol', 'GPT-6.2 Sol', 2, 10, 0.1),
  m('nucleus', 'Google', 'google/gemini-4-neon', 'Gemini 4 Neon', 3, 15, 0.15),
  m('cortex', 'Anthropic', 'anthropic/claude-opus-5.6', 'Claude Opus 5.6', 4, 20, 0.2),
  m('cortex', 'Anthropic', 'anthropic/claude-fable-5.2', 'Claude Fable 5.2', 8, 40, 0.2),
  m('cortex', 'OpenAI', 'openai/gpt-6.3-astra', 'GPT-6.3 Astra', 8, 40, 0.4),
  m('cortex', 'Google', 'google/gemini-4-carbon', 'Gemini 4 Carbon', 4, 20, 0.2),
]

export const modelOf = (id?: string) => MODELS.find((x) => x.id === id)
export const tierOf = (x: AtlasModel) => TIERS.find((t) => t.id === x.tier)!

/**
 * What one question is expected to cost, in millionths of a dollar: held back
 * before the answer starts. About 2,500 output tokens' worth, input included;
 * an estimate until stage 2 measures real answers.
 */
export const questionCost = (x: AtlasModel) => Math.max(2_000, Math.round(x.price.output * 2_500))

/**
 * What the server sets aside for one more request of a question (`reserve` in supabase/functions/atlas-ai), from the size
 * of the last one. A third is added to that size: the server counts letters, and the next request carries more results.
 */
export const nextReserve = (x: AtlasModel, input: number) => Math.max(questionCost(x), input * 1.35 * x.price.input * 1.25 + x.price.output * 1_000)
