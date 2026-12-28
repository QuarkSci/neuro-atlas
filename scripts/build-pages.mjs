#!/usr/bin/env node
// Static, crawlable pages next to the app. Run on the built folder: node scripts/build-pages.mjs [dist]
// The app itself is a 3D canvas, which a search engine cannot read. This writes the text the atlas already has
// (src/data/content) as plain HTML, one page per gross structure in English and Uzbek, plus the two indexes,
// the Uzbek front page, the privacy policy, sitemap.xml and robots.txt.
// Search engines are offered only the most searched structures, in English (scripts/search-top.json: ranked by a year
// of Wikipedia readers, with a hand-written first answer and a picture). The other pages stay open for readers, marked
// noindex and left out of the sitemap: many thin pages would weaken the good ones.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { SITE, esc, shell } from './page-shell.mjs'
import { privacyPage } from './privacy.mjs'

const dist = process.argv[2] ?? 'dist'
const json = (f) => JSON.parse(readFileSync(f, 'utf8'))
const TOP = new Map(json('scripts/search-top.json').map((x) => [x.slug, x]))
// Longer, sourced text for a top page (English): its sections, extra references and the pages it should lead to.
const MORE = json('scripts/search-more.json')
const cut = (s, n) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)).replace(/[\s,;:(—–-]+$/, '') + '…')

const SYSTEMS = {
  telencephalon: ['Cerebral cortex and limbic structures', "Bosh miya po'stlog'i va limbik tuzilmalar"],
  sulci: ['Sulci', 'Egatlar'],
  'basal-ganglia': ['Basal ganglia', 'Bazal yadrolar'],
  diencephalon: ['Diencephalon', 'Oraliq miya'],
  brainstem: ['Brainstem', 'Miya ustuni'],
  cerebellum: ['Cerebellum', 'Miyacha'],
  ventricles: ['Ventricles', 'Qorinchalar'],
  'white-matter': ['White matter', 'Oq modda'],
  'cranial-nerves': ['Cranial nerves', 'Bosh miya nervlari'],
  arteries: ['Arteries', 'Arteriyalar'],
  veins: ['Veins and sinuses', 'Venalar va sinuslar'],
  meninges: ['Meninges', 'Miya pardalari'],
  skull: ['Skull', 'Bosh suyagi'],
}
const T = {
  en: {
    all: 'All structures', what: 'What it is', role: 'Function', clinical: 'Clinical relevance', expert: 'Surgical and research note', where: 'Position in MNI152 space',
    left: 'left', right: 'right', midline: 'midline', sources: 'Sources', related: 'In the same group', open: 'Open in the 3D atlas', latin: 'Latin',
    most: 'Most searched', next: 'Related structures', alt: (n) => `${n}, highlighted in a 3D model of the human brain`, caption: 'Highlighted in blue. A picture from the Quark Neuro 3D atlas.',
    title: (n) => `${n}: anatomy, function and 3D model | Quark Neuro`,
    indexTitle: 'Brain structures A–Z: anatomy, function, clinical relevance | Quark Neuro', indexH: 'Brain structures',
    indexLead: (n) => `${n} structures of the human brain, each with its anatomy, function, clinical relevance and references. Every one opens in the 3D atlas.`,
    note: 'Educational text, not a substitute for a clinical reference. 3D model: BodyParts3D 4.3 (DBCLS), CC BY-SA 2.1 JP.',
  },
  uz: {
    all: 'Barcha tuzilmalar', what: 'Tavsif', role: 'Vazifasi', clinical: 'Klinik ahamiyati', expert: 'Jarrohlik va tadqiqot izohi', where: "MNI152 fazosidagi o'rni",
    left: 'chap', right: "o'ng", midline: "o'rta chiziq", sources: 'Manbalar', related: 'Shu guruhdagi tuzilmalar', open: '3D atlasda ochish', latin: 'Lotincha',
    most: "Eng ko'p qidiriladiganlar", alt: (n) => `${n}: bosh miyaning 3D modelida ajratib ko'rsatilgan`, caption: "Ko'k rangda ajratilgan. Rasm Quark Neuro 3D atlasidan.",
    title: (n) => `${n}: anatomiyasi, vazifasi va 3D modeli | Quark Neuro`,
    indexTitle: "Bosh miya tuzilmalari: anatomiyasi, vazifasi, klinik ahamiyati | Quark Neuro", indexH: 'Bosh miya tuzilmalari',
    indexLead: (n) => `Inson bosh miyasining ${n} ta tuzilmasi: anatomiyasi, vazifasi, klinik ahamiyati va manbalari. Har biri 3D atlasda ochiladi.`,
    note: "Matn ta'limiy maqsadda, klinik ma'lumotnoma o'rnini bosmaydi. 3D model: BodyParts3D 4.3 (DBCLS), CC BY-SA 2.1 JP.",
  },
}

// ── Structures ──────────────────────────────────────────────────────────────
const parts = json('src/data/parts.json').parts.filter((p) => p.layer === 'gross')
const slugOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const plainName = (s) => cap(s.replace(/\b(left|right)\b\s*/gi, '').replace(/^(trunk|set) of (the )?/i, '').replace(/ of forebrain$| proper$/i, '').trim())
// The model's own label is clumsy or covers half of a pair; the text is about the whole.
const RENAME = {
  'Half of tentorium cerebelli': 'Tentorium cerebelli',
  'Cerebral hemisphere segment of dura mater': 'Dura mater',
  'Postcommunicating part of posterior cerebral artery': 'Posterior cerebral artery',
  'Choroid plexus of cerebral hemisphere': 'Choroid plexus of the lateral ventricle',
}
// Google shows about 60 characters of a title.
const topTitle = (n) => [`${n}: anatomy, function, 3D model | Quark Neuro`, `${n}: anatomy, function | Quark Neuro`].find((s) => s.length <= 60) ?? `${n} | Quark Neuro`
const CSS = `.lead{font-size:19px;line-height:1.55;margin:14px 0 18px}figure{margin:0 0 8px}figure img{display:block;width:100%;height:auto}figcaption{font-size:14px;color:var(--mu);margin-top:8px}.t{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:16px 14px;padding:0;list-style:none}.t a{display:block;text-decoration:none}.t img{display:block;width:100%;height:auto;margin-bottom:6px;border-radius:10px}@media(max-width:560px){header .w{gap:8px 14px;font-size:15px}}`
const items = []
const seen = new Set()
for (const f of ['gross-brain', 'gross-sulci', 'gross-vessels'])
  for (const [concept, e] of Object.entries(json(`src/data/content/${f}.json`))) {
    const own = parts.filter((p) => p.concept === concept)
    if (!own.length) continue
    const label = plainName(own[0].name.en)
    const en = RENAME[label] ?? label
    const slug = slugOf(en)
    if (seen.has(slug)) continue // the left and right trunk of one artery share their text
    seen.add(slug)
    // The other side can be its own concept ("trunk-of-right-…"): list both positions.
    const twin = concept.replace(/\b(left|right)\b/g, (m) => (m === 'left' ? 'right' : 'left'))
    const sides = parts.filter((p) => (p.concept === concept || p.concept === twin) && p.centroid && !p.group)
    const top = TOP.get(slug)
    items.push({ top, concept, slug, name: { en: top?.name ?? en, uz: e.uz }, la: e.la, e, system: own[0].system, sides })
  }
for (const s of TOP.keys()) if (!seen.has(s)) throw new Error(`no page for ${s} in scripts/search-top.json`)
items.sort((a, b) => a.name.en.localeCompare(b.name.en))
const urls = []
const at = (lang, slug = '') => `${lang === 'uz' ? '/uz' : ''}/structures/${slug ? slug + '/' : ''}`

// ── Page shell ──────────────────────────────────────────────────────────────
const page = (p) => {
  const { lang, url, alt } = p
  const dir = path.join(dist, url)
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'index.html'), shell({ note: T[lang].note, ...p }))
  if (p.index !== false) urls.push({ url, ...(p.twin === false ? {} : lang === 'en' ? { en: url, uz: alt } : { en: alt, uz: url }) })
}
const crumbs = (lang, name, url) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Quark Neuro', item: `${SITE}${lang === 'uz' ? '/uz/' : '/'}` },
    { '@type': 'ListItem', position: 2, name: T[lang].all, item: SITE + at(lang) },
    ...(name ? [{ '@type': 'ListItem', position: 3, name, item: SITE + url }] : []),
  ],
})

urls.push({ url: '/', en: '/', uz: '/uz/' })
for (const [i, lang] of ['en', 'uz'].entries()) {
  const t = T[lang]
  const other = lang === 'en' ? 'uz' : 'en'
  const link = (x) => `<li><a href="${at(lang, x.slug)}">${esc(x.name[lang])}</a></li>`
  for (const x of items) {
    const url = at(lang, x.slug)
    const { e } = x
    const text = (k) => e[k]?.[lang]
    const sec = (h, k) => (text(k) ? `<h2>${h}</h2>\n<p>${esc(text(k))}</p>\n` : '')
    const pos = x.sides.map((p) => `<li>${t[p.side]}: x ${p.centroid.map((c) => Math.round(c)).join(', ').replace(/^(\S+), (\S+), (\S+)$/, '$1, y $2, z $3')} mm</li>`)
    // English page of a much searched structure: its own answer, picture and place in the search results.
    const top = lang === 'en' ? x.top : undefined
    const pic = x.top && `/pictures/${x.slug}.jpg`
    const kin = items.filter((k) => k !== x && k.system === x.system)
    // Neighbours in the list, wrapping round, so every page is linked from several others.
    const from = items.filter((k) => k.system === x.system).indexOf(x)
    const near = kin.length <= 8 ? kin : Array.from({ length: 8 }, (_, n) => kin[(from + n) % kin.length])
    const more = top && MORE[x.slug]
    const li = (l, tag) => `<${tag}>${l.map((s) => `<li>${esc(s)}</li>`).join('')}</${tag}>\n`
    const extra = (more?.sections ?? []).map((s) => `<h2>${esc(s.h)}</h2>\n${s.p ? `<p>${esc(s.p)}</p>\n` : ''}${s.list ? li(s.list, 'ul') : ''}${s.steps ? li(s.steps, 'ol') : ''}${s.after ? `<p>${esc(s.after)}</p>\n` : ''}`).join('')
    const sources = [...e.sources, ...(more?.sources ?? [])]
    // Lead the reader (and the search engine) to other top pages, not to the closed neighbours in the alphabet.
    const next = more?.related.map((s) => items.find((k) => k.slug === s && k.top) ?? (() => { throw new Error(`${x.slug}: no top page ${s}`) })())
    page({
      lang, url, alt: at(other, x.slug), title: top ? topTitle(x.name.en) : t.title(x.name[lang]), description: top?.lead ?? cut(text('description'), 155),
      index: !!top, twin: false, css: CSS, ...(pic ? { image: pic } : {}),
      data: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', '@id': SITE + url, url: SITE + url, name: x.name[lang], inLanguage: lang, isPartOf: { '@id': `${SITE}/#website` }, publisher: { '@id': `${SITE}/#organization` }, about: { '@type': 'AnatomicalStructure', name: x.name[lang], alternateName: [x.la, x.name[other]].filter(Boolean) }, citation: sources.map((s) => s.url), ...(top ? { description: top.lead, primaryImageOfPage: { '@type': 'ImageObject', contentUrl: SITE + pic, width: 1200, height: 675, caption: t.alt(x.name[lang]), creditText: 'Quark Neuro, BodyParts3D (DBCLS)', copyrightNotice: 'BodyParts3D, © DBCLS', creator: { '@id': `${SITE}/#organization` }, license: 'https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en', acquireLicensePage: SITE + url } } : {}) },
          crumbs(lang, x.name[lang], url),
        ],
      },
      body: `<h1>${esc(x.name[lang])}</h1>
<p class="m">${t.latin}: <i lang="la">${esc(x.la)}</i> · ${esc(SYSTEMS[x.system][i])}</p>
${top ? `<p class="lead">${esc(top.lead)}</p>\n` : ''}${pic ? `<figure><img src="${pic}" width="1200" height="675" alt="${esc(t.alt(x.name[lang]))}"><figcaption>${t.caption}</figcaption></figure>\n` : ''}<p><a class="o" href="/?s=${encodeURIComponent(x.concept)}&amp;lang=${lang}" rel="nofollow">${t.open}</a></p>
${sec(t.what, 'description')}${sec(t.role, 'role')}${extra}${sec(t.clinical, 'clinical')}${sec(t.expert, 'expert')}${pos.length ? `<h2>${t.where}</h2>\n<ul>${pos.join('')}</ul>\n` : ''}<h2>${t.sources}</h2>
<ul>${sources.map((s) => `<li><a href="${esc(s.url)}">${esc(s.title)}</a></li>`).join('')}</ul>
${next ? `<h2>${t.next}</h2>\n<ul class="t">${next.map((k) => `<li><a href="${at(lang, k.slug)}"><img src="/pictures/${k.slug}.jpg" width="1200" height="675" loading="lazy" alt="">${esc(k.name[lang])}</a></li>`).join('')}</ul>` : near.length ? `<h2>${t.related}</h2>\n<ul class="g">${near.map(link).join('')}</ul>` : ''}`,
    })
  }
  const groups = Object.keys(SYSTEMS).map((s) => [SYSTEMS[s][i], items.filter((x) => x.system === s).sort((a, b) => a.name[lang].localeCompare(b.name[lang]))]).filter(([, l]) => l.length)
  const list = groups.map(([h, l]) => `<h2>${esc(h)}</h2>\n<ul class="g">${l.map(link).join('')}</ul>`).join('\n')
  page({
    lang, url: at(lang), alt: at(other), type: 'website', index: lang === 'en', twin: false, css: CSS, title: t.indexTitle, description: t.indexLead(items.length),
    data: { '@context': 'https://schema.org', '@graph': [{ '@type': 'CollectionPage', url: SITE + at(lang), name: t.indexH, inLanguage: lang, isPartOf: { '@id': `${SITE}/#website` } }, crumbs(lang)] },
    body: `<h1>${t.indexH}</h1>\n<p>${t.indexLead(items.length)}</p>\n<h2>${t.most}</h2>\n<ul class="t">${[...TOP.keys()].map((s) => items.find((x) => x.slug === s)).map((x) => `<li><a href="${at(lang, x.slug)}"><img src="/pictures/${x.slug}.jpg" width="1200" height="675" loading="lazy" alt="">${esc(x.name[lang])}</a></li>`).join('')}</ul>\n${list}`,
  })
}

// ── Uzbek front page (the app at / is the English one for search engines) ───
page({
  lang: 'uz', url: '/uz/', alt: '/', type: 'website',
  title: 'Quark Neuro: bosh miyaning interaktiv 3D atlasi',
  description: "Quark Neuro (NeuroAtlas): inson bosh miyasining bepul, ochiq 3D atlasi. Tuzilmalar, kesimlar, MRI, o'tkazuvchi yo'llar va shikastlanish simulyatori, o'zbek tilida.",
  data: { '@context': 'https://schema.org', '@type': 'WebPage', url: `${SITE}/uz/`, name: 'Quark Neuro', inLanguage: 'uz', isPartOf: { '@id': `${SITE}/#website` } },
  body: `<h1>Quark Neuro: bosh miyaning interaktiv 3D atlasi</h1>
<p>Quark Neuro (NeuroAtlas) inson neyroanatomiyasining bepul va ochiq 3D atlasi. U brauzerda ishlaydi, o'rnatish shart emas. Tibbiyot talabalari, tadqiqotchilar va neyroxirurglar uchun o'zbek va ingliz tillarida.</p>
<p><a class="o" href="/?lang=uz" rel="nofollow">3D atlasni ochish</a></p>
<p><img src="/og.jpg" width="1200" height="630" alt="Quark Neuro 3D atlasida bosh miya modeli"></p>
<h2>Atlasda nimalar bor</h2>
<ul><li>MNI152 fazosidagi 1740 qism: makroskopik anatomiya, Julich-Brain, Brodmann, Desikan-Killiany, Destrieux va Glasser xaritalari, oq modda traktlari</li><li>Miya ustuni, talamus, bazal yadrolar va miyachaning 22 ta ko'ndalang kesimi, haqiqiy gistologiya va MRI bilan</li><li>Kortikospinal, orqa ustun, spinotalamik va trigeminotalamik yo'llar</li><li>Shikastlanish simulyatori: o'choqdan belgilarga va belgilardan o'choqqa</li></ul>
<h2>Tuzilmalar bo'yicha o'qish</h2>
<p><a href="/uz/structures/">Bosh miyaning ${items.length} ta tuzilmasi</a>: anatomiyasi, vazifasi, klinik ahamiyati va manbalari.</p>
<ul class="g">${['hippocampus', 'thalamus', 'amygdala', 'hypothalamus', 'cerebellum', 'corpus-callosum', 'internal-capsule', 'middle-cerebral-artery'].map((s) => items.find((x) => x.slug === s)).filter(Boolean).map((x) => `<li><a href="${at('uz', x.slug)}">${esc(x.name.uz)}</a></li>`).join('')}</ul>`,
})

// ── Privacy policy ──────────────────────────────────────────────────────────
for (const lang of ['en', 'uz']) page(privacyPage(lang))

const entry = ({ url, en, uz }) => `<url><loc>${SITE}${url}</loc>${en ? `<xhtml:link rel="alternate" hreflang="en" href="${SITE}${en}"/><xhtml:link rel="alternate" hreflang="uz" href="${SITE}${uz}"/>` : ''}</url>`
writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map(entry).join('\n')}\n</urlset>\n`)
writeFileSync(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(`${items.length} structures, ${urls.length} addresses in sitemap.xml`)
