#!/usr/bin/env node
/**
 * Every English text of the public site that a language file has to cover, as JSON:
 *   node scripts/locale-texts.mjs <out.json> [ru]
 * { names, content, structures, phrases: [{en, file}], templates, strings }
 * strings: the interface texts, with their translation when a language is given; counted ones ("3 structures") as an example.
 * structures: the dictionary of the plates (src/data/sections/structures-*.ts).
 * Phrases are the { en, uz } pairs written in the code (the surgery simulator, absent from the public site, is left out).
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { createServer } from 'vite'

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))
const SKIP = /^src\/(or|hands|i18n)\/|simulator/

export function codePhrases() {
  const out = new Map()
  const templates = []
  for (const file of walk('src').filter((f) => /\.tsx?$/.test(f) && !SKIP.test(f))) {
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visit = (n) => {
      if (ts.isObjectLiteralExpression(n)) {
        const get = (k) => n.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(sf) === k)?.initializer
        const en = get('en')
        if (en && get('uz')) {
          if (ts.isStringLiteralLike(en)) out.has(en.text) || out.set(en.text, file)
          else if (!ts.isObjectLiteralExpression(en)) templates.push({ file, line: sf.getLineAndCharacterOfPosition(en.getStart(sf)).line + 1, code: en.getText(sf) })
        }
      }
      ts.forEachChild(n, visit)
    }
    visit(sf)
  }
  return { phrases: [...out].map(([en, file]) => ({ en, file })), templates }
}

/** The plates' dictionary is written with a constructor, S(cat, en, uz, …), so its texts are read from the result. */
export async function structureTexts(load) {
  const { STRUCTURE_BY_ID } = await load('/src/data/sections/index.ts')
  return Object.fromEntries([...STRUCTURE_BY_ID].map(([id, s]) => [id, { en: s.name.en, la: s.name.la, part: s.part, info: s.info.en, lesion: s.lesion?.en }]))
}

if (process.argv[1].endsWith('locale-texts.mjs')) {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  const { CONCEPTS } = await server.ssrLoadModule('/src/data/index.ts')
  const content = {}
  for (const f of readdirSync('src/data/content').filter((f) => f.endsWith('.json')))
    for (const [id, e] of Object.entries(JSON.parse(readFileSync(join('src/data/content', f), 'utf8'))))
      content[id] = { file: f, la: e.la, uz: e.uz, ...Object.fromEntries(['description', 'role', 'clinical', 'expert'].filter((k) => e[k]).map((k) => [k, e[k].en])) }
  const names = Object.fromEntries(CONCEPTS.map((c) => [c.id, { en: c.name.en, la: c.name.la }]))
  const structures = await structureTexts((p) => server.ssrLoadModule(p))
  const lang = process.argv[3]
  const { STRINGS } = await server.ssrLoadModule('/src/i18n/strings.ts')
  const said = lang ? (await server.ssrLoadModule(`/src/i18n/${lang}/strings.ts`)).strings : {}
  const strings = []
  const collect = (en, tr, path) => {
    for (const [k, v] of Object.entries(en)) {
      if (v && typeof v === 'object') collect(v, tr?.[k] ?? {}, `${path}${k}.`)
      else {
        const show = (x) => (typeof x === 'function' ? x(/^(showOnly|show|lsWrong|supplyShared|coAt)$/.test(k) ? '…' : 3, 5) : x)
        strings.push({ key: path + k, en: show(v), tr: show(tr?.[k]) })
      }
    }
  }
  collect(STRINGS.en, said, '')
  await server.close()
  writeFileSync(process.argv[2], JSON.stringify({ names, content, structures, strings, ...codePhrases() }, null, 1))
}
