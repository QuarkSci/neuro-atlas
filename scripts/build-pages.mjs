#!/usr/bin/env node
// Static, crawlable pages next to the app. Run on the built folder: node scripts/build-pages.mjs [dist]
// The app itself is a 3D canvas, which a search engine cannot read. This writes the text the atlas already has
// (src/data/content) as plain HTML, one page per gross structure in English and Uzbek, plus the two indexes,
// the Uzbek front page, sitemap.xml and robots.txt. Nothing here is hand-written per structure.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const dist = process.argv[2] ?? 'dist'
const SITE = 'https://quarkneuro.com'
const json = (f) => JSON.parse(readFileSync(f, 'utf8'))
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`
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
    left: 'left', right: 'right', midline: 'midline', sources: 'Sources', related: 'In the same group', open: 'Open in the 3D atlas', latin: 'Latin', other: "O'zbekcha",
    title: (n) => `${n}: anatomy, function and 3D model | Quark Neuro`,
    indexTitle: 'Brain structures A–Z: anatomy, function, clinical relevance | Quark Neuro', indexH: 'Brain structures',
    indexLead: (n) => `${n} structures of the human brain, each with its anatomy, function, clinical relevance and references. Every one opens in the 3D atlas.`,
    note: 'Educational text, not a substitute for a clinical reference. 3D model: BodyParts3D 4.3 (DBCLS), CC BY-SA 2.1 JP.',
  },
  uz: {
    all: 'Barcha tuzilmalar', what: 'Tavsif', role: 'Vazifasi', clinical: 'Klinik ahamiyati', expert: 'Jarrohlik va tadqiqot izohi', where: "MNI152 fazosidagi o'rni",
    left: 'chap', right: "o'ng", midline: "o'rta chiziq", sources: 'Manbalar', related: 'Shu guruhdagi tuzilmalar', open: '3D atlasda ochish', latin: 'Lotincha', other: 'English',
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
    items.push({ concept, slug, name: { en, uz: e.uz }, la: e.la, e, system: own[0].system, sides })
  }
items.sort((a, b) => a.name.en.localeCompare(b.name.en))
const urls = []
const at = (lang, slug = '') => `${lang === 'uz' ? '/uz' : ''}/structures/${slug ? slug + '/' : ''}`

// ── Page shell ──────────────────────────────────────────────────────────────
const CSS = `:root{color-scheme:dark light;--bg:#0b0e14;--fg:#e8ecf3;--mu:#9aa5b5;--ln:#232a36;--ac:#2dd4bf}@media(prefers-color-scheme:light){:root{--bg:#f6f8fb;--fg:#131a24;--mu:#566274;--ln:#d9e0ea;--ac:#0f766e}}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif}.w{max-width:760px;margin:0 auto;padding:0 20px}header .w,footer .w{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;padding-top:16px;padding-bottom:16px}header{border-bottom:1px solid var(--ln)}footer{border-top:1px solid var(--ln);margin-top:48px;font-size:14px;color:var(--mu)}.b{display:flex;align-items:center;gap:10px;font-weight:600;margin-right:auto;color:var(--fg);text-decoration:none}a{color:var(--ac);text-underline-offset:3px}h1{font-size:clamp(28px,5vw,40px);line-height:1.15;margin:36px 0 6px;letter-spacing:-.015em;text-wrap:balance}h2{font-size:20px;margin:32px 0 6px}p{margin:0 0 12px}.m{color:var(--mu)}.o{display:inline-block;margin:14px 0 4px;padding:11px 20px;border-radius:999px;background:var(--ac);color:var(--bg);font-weight:600;text-decoration:none}ul{padding-left:20px}.g{columns:2 240px;padding:0;list-style:none}.g li{padding:4px 0;break-inside:avoid}img{max-width:100%;height:auto;border-radius:14px}:focus-visible{outline:2px solid var(--ac);outline-offset:3px}`
const page = ({ lang, url, alt, title, description, body, data, type = 'article' }) => {
  const t = T[lang]
  const [en, uz] = lang === 'en' ? [url, alt] : [alt, url]
  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${url}">
<link rel="alternate" hreflang="en" href="${SITE}${en}">
<link rel="alternate" hreflang="uz" href="${SITE}${uz}">
<link rel="alternate" hreflang="x-default" href="${SITE}${en}">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" type="image/svg+xml" href="/icons/quark-neuro.svg" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Quark Neuro">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<style>${CSS}</style>
${ld(data)}
</head>
<body>
<header><div class="w"><a class="b" href="/"><img src="/icons/quark-neuro.svg" width="28" height="28" alt="">Quark Neuro</a><a href="${at(lang)}">${t.all}</a><a href="${alt}" hreflang="${lang === 'en' ? 'uz' : 'en'}">${t.other}</a></div></header>
<main class="w">
${body}
</main>
<footer><div class="w"><span>${esc(t.note)}</span><a href="https://github.com/QuarkSci/neuro-atlas">GitHub</a></div></footer>
</body>
</html>
`
  const dir = path.join(dist, url)
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'index.html'), html)
  urls.push({ url, en, uz })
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
    const kin = items.filter((k) => k !== x && k.system === x.system)
    // Neighbours in the list, wrapping round, so every page is linked from several others.
    const from = items.filter((k) => k.system === x.system).indexOf(x)
    const near = kin.length <= 8 ? kin : Array.from({ length: 8 }, (_, n) => kin[(from + n) % kin.length])
    page({
      lang, url, alt: at(other, x.slug), title: t.title(x.name[lang]), description: cut(text('description'), 155),
      data: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', '@id': SITE + url, url: SITE + url, name: x.name[lang], inLanguage: lang, isPartOf: { '@id': `${SITE}/#website` }, publisher: { '@id': `${SITE}/#organization` }, about: { '@type': 'AnatomicalStructure', name: x.name[lang], alternateName: [x.la, x.name[other]].filter(Boolean) }, citation: e.sources.map((s) => s.url) },
          crumbs(lang, x.name[lang], url),
        ],
      },
      body: `<h1>${esc(x.name[lang])}</h1>
<p class="m">${t.latin}: <i lang="la">${esc(x.la)}</i> · ${esc(SYSTEMS[x.system][i])}</p>
<p><a class="o" href="/?s=${encodeURIComponent(x.concept)}&amp;lang=${lang}" rel="nofollow">${t.open}</a></p>
${sec(t.what, 'description')}${sec(t.role, 'role')}${sec(t.clinical, 'clinical')}${sec(t.expert, 'expert')}${pos.length ? `<h2>${t.where}</h2>\n<ul>${pos.join('')}</ul>\n` : ''}<h2>${t.sources}</h2>
<ul>${e.sources.map((s) => `<li><a href="${esc(s.url)}">${esc(s.title)}</a></li>`).join('')}</ul>
${near.length ? `<h2>${t.related}</h2>\n<ul class="g">${near.map(link).join('')}</ul>` : ''}`,
    })
  }
  const groups = Object.keys(SYSTEMS).map((s) => [SYSTEMS[s][i], items.filter((x) => x.system === s).sort((a, b) => a.name[lang].localeCompare(b.name[lang]))]).filter(([, l]) => l.length)
  const list = groups.map(([h, l]) => `<h2>${esc(h)}</h2>\n<ul class="g">${l.map(link).join('')}</ul>`).join('\n')
  page({
    lang, url: at(lang), alt: at(other), type: 'website', title: t.indexTitle, description: t.indexLead(items.length),
    data: { '@context': 'https://schema.org', '@graph': [{ '@type': 'CollectionPage', url: SITE + at(lang), name: t.indexH, inLanguage: lang, isPartOf: { '@id': `${SITE}/#website` } }, crumbs(lang)] },
    body: `<h1>${t.indexH}</h1>\n<p>${t.indexLead(items.length)}</p>\n${list}`,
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

const entry = ({ url, en, uz }) => `<url><loc>${SITE}${url}</loc><xhtml:link rel="alternate" hreflang="en" href="${SITE}${en}"/><xhtml:link rel="alternate" hreflang="uz" href="${SITE}${uz}"/></url>`
writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map(entry).join('\n')}\n</urlset>\n`)
writeFileSync(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(`${items.length} structures, ${urls.length} addresses in sitemap.xml`)
