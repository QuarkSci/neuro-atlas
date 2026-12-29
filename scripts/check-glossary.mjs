#!/usr/bin/env node
/**
 * The glossary of anatomical terms (glossary/terms.json, rules in glossary/README.md).
 *
 *   node scripts/check-glossary.mjs            the file itself: ids, Latin and Uzbek names as in the atlas, no Russian name without a source
 *   node scripts/check-glossary.mjs --online   also reads both sources again and looks for every quoted name in them
 */
import fs from 'node:fs'

const terms = JSON.parse(fs.readFileSync('glossary/terms.json', 'utf8'))
const dir = 'src/data/content/'
const atlas = Object.assign(
  {},
  ...fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(dir + f, 'utf8'))),
)
const errors = []
const fail = (t, m) => errors.push(`${t.id}: ${m}`)
/** One spelling for comparing: no accents, ё = е, no "(IV)" or "[V]", no "головного мозга" / "человека" that only tells articles apart. */
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/\u0301/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
const norm = (s) =>
  plain(s)
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ (головного мозга|человека)$/, '')
const official = (t) => (t.ifaa?.ru ?? '').split(';').map(norm).filter(Boolean)
const wiki = (t) => (t.wiki?.names ?? []).map(norm)
const sourcesOf = (t) => (t.ru ? +official(t).includes(norm(t.ru)) + +wiki(t).includes(norm(t.ru)) : 0)

const seen = new Set()
for (const t of terms) {
  if (seen.has(t.id)) fail(t, 'twice in the list')
  seen.add(t.id)
  const a = atlas[t.id]
  if (!a) fail(t, 'no such structure in the atlas')
  else for (const k of ['la', 'uz']) if (a[k] !== t[k]) fail(t, `${k} differs from the atlas: "${t[k]}" / "${a[k]}"`)
  if (!/^A\d\d\.\d\.\d\d\.\d{3}$/.test(t.ta98) && t.ru) fail(t, 'no TA98 code')
  if (t.ru && !sourcesOf(t)) fail(t, `"${t.ru}" is in neither source`)
  if (t.ru && /[a-z]/i.test(t.ru)) fail(t, `Latin letters in "${t.ru}"`)
  if (!t.ru && !t.note) fail(t, 'no Russian name and no note why')
  if (sourcesOf(t) === 1 && t.ifaa && t.wiki && !t.note) fail(t, 'the sources differ and there is no note')
}

// Every other Russian name in the atlas and where it comes from.
const names = JSON.parse(fs.readFileSync('glossary/ru-names.json', 'utf8'))
const NEEDS = { terms: [], ifaa: ['ta98', 'ru', 'table'], wiki: ['title'], web: ['url'], built: [], map: [], none: ['suggested'] }
for (const [id, n] of Object.entries(names)) {
  if (!NEEDS[n.from]) fail({ id }, `unknown source "${n.from}"`)
  else for (const k of NEEDS[n.from]) if (!n[k]) fail({ id }, `no ${k}`)
  if (n.from === 'terms' && !seen.has(id)) fail({ id }, 'not in terms.json')
}

if (process.argv.includes('--online')) {
  const get = async (u, tries = 3) => {
    const r = await fetch(u, { headers: { 'user-agent': 'glossary-check/1.0' } }).catch((e) => e)
    // The IFAA server sometimes does not answer the first call.
    if (r instanceof Error) {
      if (tries > 1) return get(u, tries - 1)
      throw new Error(`no answer from ${new URL(u).host}`)
    }
    if (!r.ok) throw new Error(`${r.status} ${u}`)
    return r.text()
  }
  const tables = [...new Set([...terms.map((t) => t.ifaa), ...Object.values(names)].flatMap((x) => (x?.table ? [x.table] : [])))]
  const titles = terms.flatMap((t) => (t.wiki ? [t.wiki.title] : []))
  const batches = Array.from({ length: Math.ceil(titles.length / 20) }, (_, i) => titles.slice(i * 20, i * 20 + 20))
  const [texts, pages] = await Promise.all([
    Promise.all(tables.map((f) => get(`https://ifaa.unifr.ch/Public/TNAEntryPage/auto/table/LARU/${encodeURIComponent(f)}`))),
    Promise.all(
      batches.map((b) =>
        get(
          `https://ru.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20', format: 'json', formatversion: '2', titles: b.join('|') })}`,
        ),
      ),
    ),
  ])
  const read = texts.flatMap((x) => x.split(/\r?\n/).map((l) => l.split('¦').map((s) => s.trim()))).filter((p) => p.length === 4 && p[1] && p[3] !== '---')
  const rows = new Map(read.map((p) => [`A${p[1]}`, p]))
  const lines = new Set(read.map((p) => `A${p[1]} ${p[3]}`))
  const intro = new Map(pages.flatMap((p) => JSON.parse(p).query.pages).map((p) => [p.title, plain(p.missing ? '' : `${p.title} ${p.extract}`)]))
  for (const [id, n] of Object.entries(names)) if (n.from === 'ifaa' && !lines.has(`${n.ta98} ${n.ru}`)) fail({ id }, `IFAA has no "${n.ru}" at ${n.ta98}`)
  for (const t of terms) {
    if (t.ifaa && rows.get(t.ta98)?.[3] !== t.ifaa.ru) fail(t, `IFAA now says "${rows.get(t.ta98)?.[3]}"`)
    for (const n of t.wiki?.names ?? []) if (!intro.get(t.wiki.title)?.includes(norm(n))) fail(t, `"${n}" is not at the start of the article "${t.wiki.title}"`)
  }
}

const by = [2, 1, 0].map((n) => terms.filter((t) => sourcesOf(t) === n).length)
console.log(`${terms.length} terms: ${by[0]} in both sources, ${by[1]} in one, ${by[2]} without a source; ${terms.filter((t) => t.checkedBy).length} checked by an expert`)
for (const e of errors) console.log('FAIL', e)
process.exit(errors.length ? 1 : 0)
