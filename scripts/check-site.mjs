#!/usr/bin/env node
// Gate for the public site: run on the built folder before it is deployed.
//   node scripts/check-site.mjs [dist]
// Fails when a 3D model or volume the atlas loads is missing or empty, or when
// any part of the operating room or the camera features is in the bundle.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { packName, readPack } from './mesh-packs.mjs'

const dist = process.argv[2] ?? 'dist'
const bad = []
const need = (f, min = 1) => {
  const p = path.join(dist, f)
  if (!existsSync(p)) bad.push(`missing: ${f}`)
  else if (statSync(p).size < min) bad.push(`too small: ${f}`)
}

const meshes = new Set()
const walk = (o) => {
  if (!o || typeof o !== 'object') return
  if (typeof o.mesh === 'string') meshes.add(o.mesh)
  Object.values(o).forEach(walk)
}
walk(JSON.parse(readFileSync('src/data/parts.json', 'utf8')))
if (meshes.size < 1000) bad.push(`only ${meshes.size} meshes in the catalogue`)
for (const m of meshes) {
  need(`meshes/${m}`, 100)
  const p = path.join(dist, 'meshes', m)
  if (existsSync(p) && readFileSync(p).subarray(0, 4).toString() !== 'glTF') bad.push(`not a model: ${m}`)
}
need('meshes/volume/tissue.bin.gz', 100_000)

// The packs the atlas opens from hold every model, byte for byte, each in the pack the app looks in.
const packed = new Map()
const packDir = path.join(dist, 'packs')
for (const f of existsSync(packDir) ? readdirSync(packDir) : [])
  for (const { mesh, data } of readPack(path.join(packDir, f))) packed.set(mesh, { data, pack: f.replace(/-[0-9a-f]{10}\.bin$/, '') })
const leaf = (o) => {
  if (!o || typeof o !== 'object') return
  if (typeof o.mesh === 'string' && o.layer) {
    const p = path.join(dist, 'meshes', o.mesh)
    const got = packed.get(o.mesh)
    if (!got) bad.push(`not in a pack: ${o.mesh}`)
    else if (got.pack !== packName(o)) bad.push(`in the wrong pack: ${o.mesh}`)
    else if (existsSync(p) && !got.data.equals(readFileSync(p))) bad.push(`differs in its pack: ${o.mesh}`)
  }
  Object.values(o).forEach(leaf)
}
leaf(JSON.parse(readFileSync('src/data/parts.json', 'utf8')))
for (const f of existsSync(packDir) ? readdirSync(packDir) : [])
  if (f.startsWith('gross-1-') && !readFileSync(path.join(dist, 'index.html'), 'utf8').includes(f)) bad.push('index.html does not start the first pack')

// Everything tracked in public/ except what is left out on purpose.
const LEFT_OUT = ['or', 'models', 'meshes']
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]))
for (const top of readdirSync('public')) {
  if (LEFT_OUT.includes(top) || top.startsWith('.')) continue
  const p = path.join('public', top)
  for (const f of statSync(p).isDirectory() ? files(p) : [p]) need(path.relative('public', f))
}

// What search engines read (scripts/build-pages.mjs).
for (const f of ['robots.txt', 'sitemap.xml', 'og.jpg', 'structures/index.html', 'uz/index.html', 'uz/structures/index.html']) need(f, 50)
if (existsSync(path.join(dist, 'sitemap.xml'))) {
  const listed = [...readFileSync(path.join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/quarkneuro\.com(.*?)<\/loc>/g)].map((m) => m[1])
  const top = JSON.parse(readFileSync('scripts/search-top.json', 'utf8'))
  for (const x of top) if (!listed.includes(`/structures/${x.slug}/`)) bad.push(`not in sitemap.xml: ${x.slug}`)
  if (listed.length < top.length + 3) bad.push(`only ${listed.length} addresses in sitemap.xml`)
  for (const u of listed) {
    need(`${u.slice(1)}index.html`, 500)
    const p = path.join(dist, u, 'index.html')
    if (existsSync(p) && /name="robots" content="noindex/.test(readFileSync(p, 'utf8'))) bad.push(`noindex, but in sitemap.xml: ${u}`)
  }
  // Every structure keeps its page in both languages, offered to search engines or not.
  for (const d of ['structures', 'uz/structures']) if (existsSync(path.join(dist, d)) && readdirSync(path.join(dist, d)).length < 150) bad.push(`pages are missing in ${d}/`)
}

// The privacy policy must say who answers for the data.
for (const f of ['privacy/index.html', 'uz/privacy/index.html']) {
  need(f, 3000)
  const p = path.join(dist, f)
  if (existsSync(p) && readFileSync(p, 'utf8').includes('data-missing="contact"')) bad.push(`no contact in ${f}: fill CONTACT in scripts/privacy.mjs`)
}

for (const d of ['or', 'models']) if (existsSync(path.join(dist, d))) bad.push(`simulator files in the site: ${d}/`)
const MARKS = ['Operatsiya xonasi', 'Operating room', 'getUserMedia', 'hand_landmarker', 'or/hands/', 'or/head/', 'vision_wasm', 'pial-unified']
for (const f of files(path.join(dist, 'assets'))) {
  if (/vision_wasm|mediapipe/i.test(f)) bad.push(`camera code in the site: ${f}`)
  if (!/\.(js|html)$/.test(f)) continue
  const t = readFileSync(f, 'utf8')
  for (const m of MARKS) if (t.includes(m)) bad.push(`"${m}" found in ${path.basename(f)}`)
}

const total = files(dist).reduce((s, f) => s + statSync(f).size, 0) / 1e6
console.log(`${meshes.size} meshes, ${total.toFixed(1)} MB in all`)
if (total > 900) bad.push('over the 1 GB limit of GitHub Pages')
for (const b of bad.slice(0, 40)) console.log(`✗ ${b}`)
if (bad.length) {
  console.log(`${bad.length} problems: not deployed`)
  process.exit(1)
}
console.log('✓ the site is complete, without the operating room')
