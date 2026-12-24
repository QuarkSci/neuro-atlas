/**
 * Liquid Glass refraction.
 *
 * CSS alone can frost and tint what is behind an element, but it cannot bend
 * it — and the bending at the rim is what makes Apple's material read as a
 * thick piece of glass rather than a blurred card. Chromium accepts an SVG
 * filter as a `backdrop-filter`, so for every `.glass` element we build a
 * displacement map that matches its exact size and corner radius and hand it
 * over through the `--lg-url` custom property. Other engines never get the
 * `lg-on` class and keep the plain frosted material from index.css.
 *
 * The map is flat in the middle and bends inwards across a bezel band. Only
 * top-level glass gets one: a filter on a child of filtered glass sees just
 * its parent's (mostly transparent) content and paints the bent copy over
 * the original, doubling it — so the selection lens enlarges its item with
 * a plain CSS scale instead (see `useLens.ts`).
 */

const SVG_NS = 'http://www.w3.org/2000/svg'
// The plate viewer and quiz cards are near-opaque sheets: nothing to refract.
const SELECTOR = '.glass:not(.sv-card)'

interface Entry {
  key: string
}

const supported = (): boolean => {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  // Blink only: WebKit and Gecko parse `backdrop-filter: url()` but render nothing.
  return /Chrome\//.test(ua) && !/Firefox\//.test(ua)
}

/** Signed distance to a rounded rectangle plus the outward normal at that point. */
function roundedRect(px: number, py: number, hw: number, hh: number, r: number): [number, number, number] {
  const qx = Math.abs(px) - (hw - r)
  const qy = Math.abs(py) - (hh - r)
  const sx = px < 0 ? -1 : 1
  const sy = py < 0 ? -1 : 1
  if (qx > 0 && qy > 0) {
    const len = Math.hypot(qx, qy) || 1
    return [len - r, (qx / len) * sx, (qy / len) * sy]
  }
  if (qx > qy) return [qx - r, sx, 0]
  return [qy - r, 0, sy]
}

/** Refractive index of the slab; crown glass. */
const IOR = 1.5
/** The map is painted denser than CSS pixels, so the bend stays smooth on retina screens. */
const MAP_DENSITY = 2

/**
 * How far a ray entering the bezel at `t` (0 rim → 1 flat) lands from where it
 * went in, in units of the bezel width. The surface is a round shoulder,
 * y = √(1 − (1−t)²): vertical at the rim, level where it meets the flat top. Snell's law bends the ray at the surface, then it crosses the body.
 */
function bend(t: number, body: number): number {
  const u = 1 - t
  const y = Math.sqrt(1 - u * u)
  const slope = y < 1e-4 ? 1e4 : u / y
  const incidence = Math.atan(slope)
  const refracted = Math.asin(Math.sin(incidence) / IOR)
  return Math.tan(incidence - refracted) * (y + body)
}

/**
 * Displacement map of the slab, and the shift in px that full scale stands
 * for. R carries the x offset, G the y offset, mid-grey is "no shift". The
 * offset points inwards: the rim shows content from deeper inside the shape.
 */
function buildMap(w: number, h: number, r: number): { href: string; shift: number } {
  const canvas = document.createElement('canvas')
  const W = Math.round(w * MAP_DENSITY)
  const H = Math.round(h * MAP_DENSITY)
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(W, H)
  const hw = w / 2
  const hh = h / 2
  const half = Math.min(hw, hh)
  const bezel = Math.max(6, Math.min(half * 0.85, 26))
  const LUT = 256
  const lut = Array.from({ length: LUT + 1 }, (_, i) => bend(i / LUT, 0.9))
  const peak = Math.max(...lut)
  // Only the bezel band bends; the rest is neutral, so a tall panel costs no more than its outline.
  new Uint32Array(img.data.buffer).fill(0xff808080)
  const band = Math.ceil(Math.max(bezel, r) * MAP_DENSITY)
  for (let y = 0; y < H; y++) {
    const edgeRow = y < band || y >= H - band
    for (let x = 0; x < W; x++) {
      if (!edgeRow && x === band && W > 2 * band) x = W - band
      const [sd, nx, ny] = roundedRect((x + 0.5) / MAP_DENSITY - hw, (y + 0.5) / MAP_DENSITY - hh, hw, hh, r)
      const t = Math.min(1, Math.max(0, -sd / bezel))
      if (t >= 1) continue
      const at = t * LUT
      const i0 = Math.min(LUT - 1, Math.floor(at))
      const mag = (lut[i0] + (lut[i0 + 1] - lut[i0]) * (at - i0)) / peak
      const i = (y * W + x) * 4
      img.data[i] = Math.round(128 - nx * mag * 127)
      img.data[i + 1] = Math.round(128 - ny * mag * 127)
    }
  }
  ctx.putImageData(img, 0, 0)
  return { href: canvas.toDataURL('image/png'), shift: Math.min(peak * bezel, half * 1.15) }
}

/**
 * Tone filters, two per theme. A flat tint makes glass milky: it washes the
 * colours out together with the contrast. These move only the luminance of
 * the backdrop — down under white labels, up under dark ones — and keep most
 * of the colour differences (`chroma`; all of them would glow, since the same
 * difference looks stronger on a darker ground), so a vessel stays red while the text over it
 * stays readable.
 */
const LUMA = [0.2126, 0.7152, 0.0722]
const TONES: Record<string, { pull: number; lift: number; chroma: number }> = {
  // Controls: a few words each, over clear glass.
  dark: { pull: 0.6, lift: 0.05, chroma: 0.85 },
  light: { pull: 0.46, lift: 0.46, chroma: 0.95 },
  // Menus and panels: paragraphs of small text over a frosted body.
  'dark-deep': { pull: 0.74, lift: 0.07, chroma: 0.62 },
  'light-deep': { pull: 0.64, lift: 0.64, chroma: 0.8 },
}
function buildTone(name: string): SVGFilterElement {
  const { pull, lift, chroma } = TONES[name]
  const filter = el('filter', { id: `lg-tone-${name}`, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' })
  const row = (c: number) => LUMA.map((l, i) => (chroma * ((i === c ? 1 : 0) - l) + (1 - pull) * l).toFixed(4)).join(' ') + ` 0 ${lift}`
  filter.appendChild(el('feColorMatrix', { type: 'matrix', values: `${row(0)}  ${row(1)}  ${row(2)}  0 0 0 1 0` }))
  return filter
}

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  return node
}

/**
 * One filter per size: displace the backdrop three times with slightly
 * different strengths, keep one colour channel of each, and add them back
 * together. The mismatch between channels is the chromatic fringe at the rim.
 */
function buildFilter(id: string, w: number, h: number, r: number, fringe: boolean): SVGFilterElement {
  const map = buildMap(w, h, r)
  // feDisplacementMap moves by scale × (value − ½), so full scale is twice the shift.
  const scale = map.shift * 2
  // A hint of colour at the rim, not a rainbow.
  const spread = 0.015
  const filter = el('filter', { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })
  const image = el('feImage', { x: 0, y: 0, width: w, height: h, result: 'map', preserveAspectRatio: 'none' })
  image.setAttribute('href', map.href)
  filter.appendChild(image)
  if (!fringe) {
    filter.appendChild(el('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale, xChannelSelector: 'R', yChannelSelector: 'G' }))
    return filter
  }
  const channels: [string, number, string][] = [
    ['r', 1, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0'],
    ['g', 1 - spread, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0'],
    ['b', 1 - spread * 2, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'],
  ]
  for (const [name, k, matrix] of channels) {
    filter.appendChild(el('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: scale * k, xChannelSelector: 'R', yChannelSelector: 'G', result: `d${name}` }))
    filter.appendChild(el('feColorMatrix', { in: `d${name}`, type: 'matrix', values: matrix, result: name }))
  }
  filter.appendChild(el('feBlend', { in: 'r', in2: 'g', mode: 'screen', result: 'rg' }))
  filter.appendChild(el('feBlend', { in: 'rg', in2: 'b', mode: 'screen' }))
  return filter
}

/**
 * Displacement is the expensive stage: with two side panels open on a retina
 * screen it doubled the frame time (16 → 33 ms), while under their 14px frost
 * the bend is all but invisible. So clear controls get the full optics, small
 * frosted panels a single pass without the colour fringe, tall ones only the
 * frost and the tone.
 */
const MAX_BENT_AREA = 130_000

let installed = false

/** Start refracting every `.glass` element, now and as they mount. */
export function installLiquidGlass(): void {
  if (installed || typeof document === 'undefined' || !supported()) return
  installed = true

  const defs = el('svg', { width: 0, height: 0, 'aria-hidden': 'true' })
  defs.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none'
  for (const name of Object.keys(TONES)) defs.appendChild(buildTone(name))
  document.body.appendChild(defs)
  document.documentElement.classList.add('lg-on')

  const entries = new Map<Element, Entry>()
  const uses = new Map<string, number>()

  const release = (key: string) => {
    const n = (uses.get(key) ?? 1) - 1
    if (n > 0) return void uses.set(key, n)
    uses.delete(key)
    defs.querySelector(`#${key}`)?.remove()
  }

  const update = (node: HTMLElement) => {
    const w = node.offsetWidth
    const h = node.offsetHeight
    const entry = entries.get(node)
    if (!entry) return
    if (w < 8 || h < 8) return // hidden; keep whatever it had
    const r = Math.round(Math.min(parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0, w / 2, h / 2))
    const fringe = node.classList.contains('lens')
    if (!fringe && w * h > MAX_BENT_AREA) {
      if (entry.key) release(entry.key)
      entry.key = ''
      return void node.style.removeProperty('--lg-url')
    }
    const key = `lg-${w}x${h}r${r}${fringe ? 'f' : ''}`
    if (key === entry.key) return
    if (!uses.has(key)) defs.appendChild(buildFilter(key, w, h, r, fringe))
    uses.set(key, (uses.get(key) ?? 0) + 1)
    if (entry.key) release(entry.key)
    entry.key = key
    node.style.setProperty('--lg-url', `url(#${key})`)
  }

  const sizes = new ResizeObserver((records) => {
    for (const rec of records) update(rec.target as HTMLElement)
  })

  let queued = false
  const scan = () => {
    queued = false
    const live = new Set(document.querySelectorAll<HTMLElement>(SELECTOR))
    for (const node of live) {
      if (entries.has(node)) continue
      entries.set(node, { key: '' })
      sizes.observe(node)
      update(node)
    }
    for (const [node, entry] of entries) {
      if (live.has(node as HTMLElement)) continue
      sizes.unobserve(node)
      if (entry.key) release(entry.key)
      entries.delete(node)
    }
  }
  new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(scan)
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
  scan()
}
