// The plain HTML page around every text page of the site (scripts/build-pages.mjs, scripts/privacy.mjs).
export const SITE = 'https://quarkneuro.com'
export const PRIVACY = { en: '/privacy/', uz: '/uz/privacy/' }
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`

const T = {
  en: { all: 'All structures', privacy: 'Privacy policy', other: "O'zbekcha" },
  uz: { all: 'Barcha tuzilmalar', privacy: 'Maxfiylik siyosati', other: 'English' },
}
/** Light by default, as in the app; dark when the reader chose it there. */
const THEME = `<script>try{if(localStorage.getItem('na:theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}</script>`
const CSS = `:root{color-scheme:light;--bg:#f6f8fb;--fg:#131a24;--mu:#566274;--ln:#d9e0ea;--ac:#0f766e}:root.dark{color-scheme:dark;--bg:#0b0e14;--fg:#e8ecf3;--mu:#9aa5b5;--ln:#232a36;--ac:#2dd4bf}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif}.w{max-width:760px;margin:0 auto;padding:0 20px}header .w,footer .w{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;padding-top:16px;padding-bottom:16px}header{border-bottom:1px solid var(--ln)}footer{border-top:1px solid var(--ln);margin-top:48px;font-size:14px;color:var(--mu)}.b{display:flex;align-items:center;gap:10px;font-weight:600;margin-right:auto;color:var(--fg);text-decoration:none}a{color:var(--ac);text-underline-offset:3px}h1{font-size:clamp(28px,5vw,40px);line-height:1.15;margin:36px 0 6px;letter-spacing:-.015em;text-wrap:balance}h2{font-size:20px;margin:32px 0 6px}p{margin:0 0 12px}.m{color:var(--mu)}.o{display:inline-block;margin:14px 0 4px;padding:11px 20px;border-radius:999px;background:var(--ac);color:var(--bg);font-weight:600;text-decoration:none}ul{padding-left:20px}.g{columns:2 240px;padding:0;list-style:none}.g li{padding:4px 0;break-inside:avoid}img{max-width:100%;height:auto;border-radius:14px}:focus-visible{outline:2px solid var(--ac);outline-offset:3px}`

/**
 * `url` and `alt` are the page's address in its own and in the other language; `css` is added to the shared styles.
 * `index`: offered to search engines. `twin`: the other language is offered too, so the pair is announced as one.
 */
export function shell({ lang, url, alt, title, description, body, data, note = 'Quark Neuro', css = '', type = 'article', index = true, twin = true, image = '/og.jpg' }) {
  const t = T[lang]
  const [en, uz] = lang === 'en' ? [url, alt] : [alt, url]
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${index ? 'max-image-preview:large' : 'noindex, follow'}">
<link rel="canonical" href="${SITE}${url}">${index && twin ? `
<link rel="alternate" hreflang="en" href="${SITE}${en}">
<link rel="alternate" hreflang="uz" href="${SITE}${uz}">
<link rel="alternate" hreflang="x-default" href="${SITE}${en}">` : ''}
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" type="image/svg+xml" href="/icons/quark-neuro.svg" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Quark Neuro">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}${image}">
<meta name="twitter:card" content="summary_large_image">
${THEME}
<style>${CSS}${css}</style>
${data ? ld(data) + '\n' : ''}</head>
<body>
<header><div class="w"><a class="b" href="/"><img src="/icons/quark-neuro.svg" width="28" height="28" alt="">Quark Neuro</a><a href="${lang === 'uz' ? '/uz' : ''}/structures/">${t.all}</a><a href="${alt}" hreflang="${lang === 'en' ? 'uz' : 'en'}">${t.other}</a></div></header>
<main class="w">
${body}
</main>
<footer><div class="w"><span>${esc(note)}</span><a href="${PRIVACY[lang]}">${t.privacy}</a><a href="https://github.com/QuarkSci/quark-neuro">GitHub</a></div></footer>
</body>
</html>
`
}
