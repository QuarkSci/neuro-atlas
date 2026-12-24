#!/usr/bin/env node
/**
 * How far apart touching structures really look on screen: a grid of points
 * over the brain in 3D and in three cuts, each named by pick() and paired
 * with the colour the user sees there (a real screenshot, so light, tone
 * mapping and the cut's own shading are all in it).
 *
 *   NA_URL=http://localhost:3025/ node scripts/audit-colours.mjs [atlas,real] [dark,light] [basis,...] [--safe] [--cvd deut|prot] [--json out.json]
 *
 * Prints, per mode and view, how many neighbouring pairs lie under
 * CIEDE2000 5 and 10.
 */
import puppeteer from 'puppeteer-core'
import { writeFileSync } from 'node:fs'
const args = process.argv.slice(2)
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null)
const plain = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--json' && args[i - 1] !== '--cvd')
const modes = (plain[0] ?? 'atlas,real').split(','),
  themes = (plain[1] ?? 'dark').split(','),
  bases = (plain[2] ?? 'structure').split(',')
const safe = args.includes('--safe')
const sleep = (n) => new Promise((r) => setTimeout(r, n))
const W = 900,
  H = 700
const VIEWS = { side: ['lateral', null], sagittal: ['lateral', { sagittal: 2 }], coronal: ['front', { coronal: -8 }], axial: ['top', { axial: 4 }] }

const lin = (c) => ((c /= 255), c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
// Machado, Oliveira & Fernandes 2009, full deficiency, on linear RGB.
const CVD = {
  deut: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  prot: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
}[opt('--cvd')]
function lab([r, g, b]) {
  ;[r, g, b] = [lin(r), lin(g), lin(b)]
  if (CVD) [r, g, b] = CVD.map((m) => Math.min(1, Math.max(0, m[0] * r + m[1] * g + m[2] * b)))
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047),
    y = f(0.2126 * r + 0.7152 * g + 0.0722 * b),
    z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
function de(p, q) {
  const [L1, a, b1] = p,
    [L2, c, b2] = q,
    rad = Math.PI / 180
  const m = (Math.hypot(a, b1) + Math.hypot(c, b2)) / 2,
    G = 0.5 * (1 - Math.sqrt(m ** 7 / (m ** 7 + 25 ** 7)))
  const a1 = a * (1 + G),
    a2 = c * (1 + G),
    C1 = Math.hypot(a1, b1),
    C2 = Math.hypot(a2, b2)
  const h1 = (Math.atan2(b1, a1) / rad + 360) % 360,
    h2 = (Math.atan2(b2, a2) / rad + 360) % 360
  const dh = C1 * C2 ? ((h2 - h1 + 540) % 360) - 180 : 0,
    dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad)
  const L = (L1 + L2) / 2,
    C = (C1 + C2) / 2,
    h = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : ((h1 + h2 + 360) / 2) % 360
  const T = 1 - 0.17 * Math.cos((h - 30) * rad) + 0.24 * Math.cos(2 * h * rad) + 0.32 * Math.cos((3 * h + 6) * rad) - 0.2 * Math.cos((4 * h - 63) * rad)
  const l = (L2 - L1) / (1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2)),
    k = (C2 - C1) / (1 + 0.045 * C),
    n = dH / (1 + 0.015 * C * T)
  const R = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * rad)
  return Math.sqrt(Math.max(0, l * l + k * k + n * n + R * k * n))
}

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--no-sandbox', `--window-size=${W},${H}`],
})
const out = {}
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('page error', e.message))
  await page.setViewport({ width: W, height: H })
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 60000 })
  await page.addStyleTag({ content: '.glass, .part-hover, .quarksci { visibility: hidden !important }' })
  await sleep(1500)
  for (const theme of themes)
    for (const mode of modes)
      for (const basis of bases) {
        if (mode === 'real' && basis !== 'structure') continue
        for (const [name, [view, clip]] of Object.entries(VIEWS)) {
          await page.evaluate(
            (theme, mode, basis, safe, view, clip) => {
              const a = __atlas
              a.getState().setTheme(theme)
              a.getState().setColorMode(mode)
              a.getState().setColorBasis?.(basis)
              a.getState().setSafeColors?.(safe)
              a.setState({
                visible: a.getState().visible.filter((s) => !['skull', 'meninges', 'veins', 'arteries'].includes(s)),
                cutaway: !!clip,
                clip: Object.fromEntries(
                  Object.entries(a.getState().clip).map(([k, c]) => [k, { ...c, enabled: clip?.[k] !== undefined, mm: clip?.[k] ?? 0, flip: k !== 'sagittal' }]),
                ),
              })
              a.getState().setView(view)
            },
            theme,
            mode,
            basis,
            safe,
            view,
            clip,
          )
          await sleep(2000)
          const shot = await page.screenshot({ encoding: 'base64' })
          const cells = await page.evaluate(
            async (src, W, H) => {
              const img = new Image()
              img.src = 'data:image/png;base64,' + src
              await img.decode()
              const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d')
              c.drawImage(img, 0, 0, W, H)
              const px = c.getImageData(0, 0, W, H).data,
                rows = []
              for (let y = 70; y < 640; y += 5) {
                const row = []
                for (let x = 130; x < 780; x += 5) {
                  const id = __scene.pick(x, y),
                    o = (y * W + x) * 4
                  row.push(
                    id && [
                      id
                        .replace(/^g-/, '')
                        .replace(/\b(left|right)-?/g, '')
                        .replace('of-of', 'of'),
                      px[o],
                      px[o + 1],
                      px[o + 2],
                    ],
                  )
                }
                rows.push(row)
              }
              return rows
            },
            shot,
            W,
            H,
          )
          // Median colour per structure; neighbours are cells next to each other on the grid.
          const by = new Map(),
            touch = new Map()
          cells.forEach((row, j) =>
            row.forEach((c, i) => {
              if (!c) return
              if (!by.has(c[0])) by.set(c[0], [])
              by.get(c[0]).push(c.slice(1))
              for (const n of [row[i + 1], cells[j + 1]?.[i]])
                if (n && n[0] !== c[0]) {
                  const k = [c[0], n[0]].sort().join(' | ')
                  touch.set(k, (touch.get(k) ?? 0) + 1)
                }
            }),
          )
          const mid = (v, k) => v.map((c) => c[k]).sort((a, b) => a - b)[v.length >> 1]
          const tone = new Map([...by].filter(([, v]) => v.length >= 8).map(([k, v]) => [k, lab([mid(v, 0), mid(v, 1), mid(v, 2)])]))
          const pairs = [...touch]
            .filter(([k, n]) => n >= 3 && k.split(' | ').every((x) => tone.has(x) && !/sulcus|fissure|nerve/.test(x)))
            .map(([k]) => [de(...k.split(' | ').map((x) => tone.get(x))), k])
            .sort((a, b) => a[0] - b[0])
          const key = `${theme}-${mode}-${basis}${safe ? '-safe' : ''}-${name}`
          out[key] = pairs
          console.log(
            key.padEnd(34),
            `pairs ${pairs.length}`,
            `<5: ${pairs.filter((p) => p[0] < 5).length}`,
            `<10: ${pairs.filter((p) => p[0] < 10).length}`,
            `median ${pairs[pairs.length >> 1]?.[0].toFixed(1)}`,
            '|',
            pairs
              .slice(0, 4)
              .map((p) => `${p[0].toFixed(1)} ${p[1]}`)
              .join('; '),
          )
        }
      }
} finally {
  await browser.close()
}
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify(out))
