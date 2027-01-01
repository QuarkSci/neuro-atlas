#!/usr/bin/env node
/**
 * Checks the languages kept in src/i18n/<lang>/ (offline, ~5 s):
 *   node scripts/check-locale.mjs [--todo]
 * Errors: a missing, empty or left-in-English interface string or phrase (the plates' dictionary and the sentences the
 * stroke section puts together included); a phrase, name or text that matches nothing in the atlas any more; a name
 * that differs from glossary/terms.json or has no line in glossary/<lang>-names.json; a text with a part missing.
 * Not errors, only counted: atlas names and texts still without a translation (they read in English). --todo lists them.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'vite'
import { codePhrases, structureTexts } from './locale-texts.mjs'

const LANGS = {
  ru: { script: /[а-яё]/i, glossary: 'ru' },
  // Latin script, so English cannot be told by its letters. sample: the lessons, plates and quiz are not translated yet (they read in Uzbek): counted, not an error.
  kaa: { script: /./, letters: /^[^A-Za-zÀ-ɏ]*(?:[A-Za-záǵıńóúÁǴÍŃÓÚ][^A-Za-zÀ-ɏ]*)*$/, sample: true },
}
/** Interface strings that are the same in every language. */
const SAME = new Set([])

/** Phrases that are the same in every language: codes, units of a locale. */
const ALIKE = new Set(['en-GB'])

const errors = []
const server = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: [] },
})
try {
  const load = (p) => server.ssrLoadModule(p)
  const { STRINGS } = await load('/src/i18n/strings.ts')
  const { CONCEPTS } = await load('/src/data/index.ts')
  const { contentEntry } = await load('/src/data/content/index.ts')
  const concepts = new Set(CONCEPTS.map((c) => c.id))
  /** Every text a language has to cover: written in the code, in the plates' dictionary, or put together by the stroke section. */
  const needed = new Map(codePhrases().phrases.map((x) => [x.en, x.file]))
  for (const [id, x] of Object.entries(await structureTexts(load))) for (const k of ['en', 'info', 'lesion']) if (x[k]) needed.set(x[k], `structure ${id}`)
  const stroke = await load('/src/data/stroke.ts')
  await stroke.loadTree()
  const whole = new Set()
  for (const a of stroke.ARTERY_IDS)
    for (const side of ['left', 'right'])
      for (const branch of Object.keys(stroke.ARTERIES[a].branches))
        for (let mm = 0; mm <= stroke.routeLength(a, side, branch); mm += 2) {
          const at = stroke.place(a, side, branch, mm)
          if (!at) continue
          const e = stroke.effect(a, side, at)
          for (const x of [at.name, ...e.signs.flatMap((g) => [g.text, g.why]), ...e.syndromes, ...e.points.map((p) => p.title)]) if (x) whole.add(x.en)
        }
  for (const en of whole) if (!needed.has(en)) needed.set(en, 'stroke')
  const glossary = JSON.parse(readFileSync('glossary/terms.json', 'utf8'))

  for (const [lang, rule] of Object.entries(LANGS)) {
    const loc = (await load(`/src/i18n/${lang}/index.ts`)).default
    const bad = (m) => errors.push(`${lang}: ${m}`)
    let strings = 0
    let english = 0
    const compare = (en, tr, path) => {
      if (typeof en === 'object') {
        for (const k of new Set([...Object.keys(en), ...Object.keys(tr ?? {})])) {
          if (!(k in en)) bad(`${path}${k}: not an interface string any more`)
          else compare(en[k], tr?.[k], `${path}${k}.`)
        }
        return
      }
      strings++
      const name = path.slice(0, -1)
      const said = typeof tr === 'function' ? tr(typeof en === 'function' && /^(showOnly|show|lsWrong|supplyShared|coAt)$/.test(name) ? 'x' : 3) : tr
      if (typeof en !== typeof tr) return bad(`${name}: ${tr === undefined ? 'missing' : 'text and function mixed up'}`)
      if (!said?.trim()) bad(`${name}: empty`)
      else if (!SAME.has(name) && !rule.script.test(said)) bad(`${name}: still in English? "${said}"`)
      else if (rule.letters && said !== en && !rule.letters.test(said.replace('Jülich', ''))) bad(`${name}: a letter outside the alphabet in "${said}"`)
      if (rule.sample && said === (typeof en === 'function' ? en(/^(showOnly|show|lsWrong|supplyShared|coAt)$/.test(name) ? 'x' : 3) : en)) english++
    }
    compare(STRINGS.en, loc.strings, '')

    const composed = rule.sample ? {} : JSON.parse(readFileSync(`src/i18n/${lang}/phrases/composed.json`, 'utf8'))
    // Every button and message of the app has to be there even in a sample: the same list as in Russian.
    if (rule.sample)
      for (const g of ['ui', 'ai', 'tour'])
        for (const en of Object.keys(JSON.parse(readFileSync(`src/i18n/ru/phrases/${g}.json`, 'utf8')))) if (!(en in loc.phrases)) bad(`label "${en}": missing`)
    for (const [en, tr] of Object.entries(loc.phrases)) {
      if (!needed.has(en) && !(en in composed)) bad(`phrase "${en}": no such text in the code`)
      if (!tr.trim()) bad(`phrase "${en}": empty`)
      else if (!rule.script.test(tr) && !ALIKE.has(en)) bad(`phrase "${en}": still in English? "${tr}"`)
      if (rule.letters && !rule.letters.test(tr)) bad(`phrase "${en}": a letter outside the alphabet in "${tr}"`)
      const vars = (x) => (x.match(/\{\w+\}/g) ?? []).sort().join()
      if (vars(en) !== vars(tr)) bad(`phrase "${en}": {placeholders} differ`)
    }
    if (!rule.sample) for (const [en, from] of needed) if (!(en in loc.phrases) && !ALIKE.has(en)) bad(`phrase "${en}" (${from}): missing`)
    const sources = JSON.parse(readFileSync(`glossary/${lang}-names.json`, 'utf8'))
    if (rule.sample)
      console.log(`${lang}: a sample, ${english} interface strings and ${[...needed.keys()].filter((en) => !(en in loc.phrases)).length} phrases still in English or Uzbek`)
    const terms = new Map(glossary.map((t) => [t.id, t[rule.glossary]]))
    for (const [id, [name, gender]] of Object.entries(loc.names)) {
      if (!concepts.has(id)) bad(`name ${id}: no such structure`)
      if (!/^[mfnp]$/.test(gender)) bad(`name ${id}: gender "${gender}"`)
      const from = sources[id]?.from
      if (!from) bad(`name ${id}: not in glossary/${lang}-names.json, so nobody knows where it comes from`)
      else if (rule.sample && !{ book: sources[id].page, wiki: sources[id].title, built: sources[id].note, native: sources[id].note, none: true }[from]) bad(`name ${id}: its source is not named`)
      else if (sources[id].kaa && sources[id].kaa !== name) bad(`name ${id}: "${name}", its source has "${sources[id].kaa}"`)
      else if (!rule.sample && (from === 'none') === rule.script.test(name) && !/planum polare/.test(name))
        bad(`name ${id}: "${name}": a name without a source stays in Latin, one with a source does not`)
      else if (from === 'terms' && terms.get(id) !== name) bad(`name ${id}: "${name}", glossary has "${terms.get(id)}"`)
    }
    const parts = ['description', 'role', 'clinical', 'expert']
    for (const [id, text] of Object.entries(loc.content)) {
      const entry = contentEntry(id)
      if (!entry) bad(`text ${id}: no such entry`)
      else for (const k of parts) if (!!entry[k] !== !!text[k]?.trim()) bad(`text ${id}.${k}: ${entry[k] ? 'missing' : 'has no English original'}`)
    }
    // Quiz: every question of every topic, with as many options as the original.
    let asked = 0
    for (const f of rule.sample ? [] : readdirSync('src/data/quiz')) {
      const texts = (await loc.quiz?.[f.replace('.json', '')]?.()) ?? {}
      const bank = JSON.parse(readFileSync(`src/data/quiz/${f}`, 'utf8'))
      for (const r of bank) {
        const t = texts[r.id]
        if (!t) bad(`question ${r.id}: missing`)
        else if (t.options.length !== r.options.length || [t.q, t.why].some((x) => !rule.script.test(x)) || t.options.some((x) => !x.trim()))
          bad(`question ${r.id}: a part is missing or in English`)
        else asked++
      }
      for (const id of Object.keys(texts)) if (!bank.some((r) => r.id === id)) bad(`question ${id}: no such question`)
    }
    console.log(`${lang}: ${asked} quiz questions`)
    const flip = (id) => id.replace(/\b(left|right)\b/g, (m) => (m === 'left' ? 'right' : 'left'))
    const noName = CONCEPTS.filter((c) => !loc.names[c.id] && !loc.names[flip(c.id)])
    const noText = CONCEPTS.filter((c) => contentEntry(c.id) && !loc.content[c.id])
    console.log(
      `${lang}: ${strings} interface strings, ${Object.keys(loc.phrases).length} phrases; names ${CONCEPTS.length - noName.length}/${CONCEPTS.length}, texts ${Object.keys(loc.content).length}/${noText.length + Object.keys(loc.content).length}`,
    )
    if (process.argv.includes('--todo')) for (const c of noName) console.log(`  no name: ${c.id} (${c.name.en})`)
  }
} finally {
  await server.close()
}
for (const e of errors) console.error('✗', e)
console.log(errors.length ? `${errors.length} error(s)` : 'ok')
process.exit(errors.length ? 1 : 0)
