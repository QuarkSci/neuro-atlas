/**
 * Labels and texts written inline in the code, keyed by their English text.
 * composed.json holds those the code puts together itself (data/stroke.ts): there they are whole sentences, because
 * a Russian adjective has to agree with its noun.
 */
export const phrases: Record<string, string> = Object.assign({}, ...Object.values(import.meta.glob<Record<string, string>>('./phrases/*.json', { eager: true, import: 'default' })))
