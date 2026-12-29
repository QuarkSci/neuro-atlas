#!/usr/bin/env node
/**
 * Checks the languages kept in src/i18n/<lang>/ (offline, ~5 s):
 *   node scripts/check-locale.mjs [--todo]
 * Errors: a missing, empty or left-in-English interface string; a phrase, name or text that matches nothing in the
 * atlas any more; a name that differs from glossary/terms.json; a text with a part missing.
 * Not errors, only counted: atlas names and texts still without a translation (they read in English). --todo lists them.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from 'vite'

const LANGS = { ru: { script: /[а-яё]/i, glossary: 'ru' } }
/** Interface strings that are the same in every language. */
const SAME = new Set([])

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
  const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))
  const code = walk('src')
    .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('src/i18n/'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n')
  const glossary = JSON.parse(readFileSync('glossary/terms.json', 'utf8'))

  for (const [lang, rule] of Object.entries(LANGS)) {
    const loc = (await load(`/src/i18n/${lang}/index.ts`)).default
    const bad = (m) => errors.push(`${lang}: ${m}`)
    let strings = 0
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
    }
    compare(STRINGS.en, loc.strings, '')

    for (const [en, tr] of Object.entries(loc.phrases)) {
      if (!code.includes(en)) bad(`phrase "${en}": no such text in the code`)
      if (!rule.script.test(tr)) bad(`phrase "${en}": still in English?`)
    }
    const terms = new Map(glossary.map((t) => [t.id, t[rule.glossary]]))
    for (const [id, [name, gender]] of Object.entries(loc.names)) {
      if (!concepts.has(id)) bad(`name ${id}: no such structure`)
      if (!/^[mfnp]$/.test(gender)) bad(`name ${id}: gender "${gender}"`)
      if (!terms.get(id)) bad(`name ${id}: not in the glossary, so it has no source`)
      else if (terms.get(id) !== name) bad(`name ${id}: "${name}", glossary has "${terms.get(id)}"`)
    }
    const parts = ['description', 'role', 'clinical', 'expert']
    for (const [id, text] of Object.entries(loc.content)) {
      const entry = contentEntry(id)
      if (!entry) bad(`text ${id}: no such entry`)
      else for (const k of parts) if (!!entry[k] !== !!text[k]?.trim()) bad(`text ${id}.${k}: ${entry[k] ? 'missing' : 'has no English original'}`)
    }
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
