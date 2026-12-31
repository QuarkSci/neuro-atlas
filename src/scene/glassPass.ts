import * as T from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { liquids, morphs, stepMorphs } from '@/ui/morph'
import { isPhone } from '@/ui/phone'

/**
 * Liquid Glass drawn by the scene itself.
 *
 * Only Blink can bend a backdrop from CSS; Safari and Firefox parse
 * `backdrop-filter: url()` and draw nothing. But what lies behind the controls
 * is our own canvas, so the bend can be drawn there instead: the finished
 * frame is copied into a texture and, under every `.glass` element, drawn
 * again through a slab of glass. The element on top stays transparent and only
 * adds its label and rim, and the result is the same in every browser.
 *
 * The copy is kept, so a control that slides or springs over a still model
 * costs one screen-sized quad and not a second render of the brain.
 */

// Sheets that lie over a dimmed page or over other panels keep the CSS frost: the canvas is not what they cover.
const SELECTOR = '.glass:not(.sv-card, .about-panel, .poured, .glass .glass)'

const LABELS = '.part-labels, .section-markers, .lesson-labels'

const VERT = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }'

const COPY = /* glsl */ `
uniform sampler2D tFrame; uniform vec2 uRes;
void main() { gl_FragColor = vec4(texture2D(tFrame, gl_FragCoord.xy / uRes).rgb, 1.0); }`

/** The frame at a quarter of its size, every pixel counted: a blur that skipped some would draw thin vessels as streaks. */
const SHRUNK = /* glsl */ `
uniform sampler2D tFrame; uniform vec2 uRes, uFull;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, o = 1.0 / uFull;
  gl_FragColor = vec4(0.25 * (texture2D(tFrame, uv + o).rgb + texture2D(tFrame, uv - o).rgb + texture2D(tFrame, uv + vec2(o.x, -o.y)).rgb + texture2D(tFrame, uv + vec2(-o.x, o.y)).rgb), 1.0);
}`

/** One axis of a Gaussian over the quarter-size frame; neighbouring texels are fetched in pairs. */
const BLUR = /* glsl */ `
uniform sampler2D tFrame; uniform vec2 uRes, uStep; uniform float uSigma;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture2D(tFrame, uv).rgb;
  float sum = 1.0;
  for (int i = 0; i < 10; i++) {
    float d = float(i) * 2.0 + 1.5;
    float w = 2.0 * exp(-0.5 * d * d / (uSigma * uSigma));
    c += w * (texture2D(tFrame, uv + uStep * d).rgb + texture2D(tFrame, uv - uStep * d).rgb);
    sum += 2.0 * w;
  }
  gl_FragColor = vec4(c / sum, 1.0);
}`

const LENS = /* glsl */ `
uniform sampler2D tFrame, tFrost;
uniform vec2 uRes;     // drawing buffer, px
uniform vec4 uRect;    // centre and half size, px, y up
uniform float uRadius, uDpr, uOpacity, uDeep;
// The body a panel is pouring out of: the two are one shape while uNeck > 0.
uniform vec4 uRect2; uniform float uRadius2, uNeck; uniform vec4 uTone2;
uniform vec4 uTone;    // pull, lift, chroma, rim light
uniform vec4 uLine;    // hairline just outside the outline: colour and strength

#ifdef DROPS
uniform vec4 uDrop[DROPS]; uniform float uDropR[DROPS];
#endif

const float IOR = 1.5;
const float BODY = 0.9;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 frame(vec2 px) { return texture2D(tFrame, clamp(px, vec2(1.0), uRes - 1.0) / uRes).rgb; }

// A breath of frost: nine taps, so single-pixel vessels do not shimmer under text.
vec3 soft(vec2 px) {
  float r = 1.1 * uDpr;
#ifdef LEAN
  // The same 1-2-1 kernel in four fetches: each lands between texels and lets the sampler do the averaging.
  float q = 0.5 * r;
  return 0.25 * (frame(px + vec2(q, q)) + frame(px - vec2(q, q)) + frame(px + vec2(q, -q)) + frame(px + vec2(-q, q)));
#endif
  vec3 c = frame(px) * 4.0;
  c += (frame(px + vec2(r, 0.0)) + frame(px - vec2(r, 0.0)) + frame(px + vec2(0.0, r)) + frame(px - vec2(0.0, r))) * 2.0;
  c += frame(px + vec2(r, r)) + frame(px - vec2(r, r)) + frame(px + vec2(r, -r)) + frame(px + vec2(-r, r));
  return c / 16.0;
}

// Signed distance to a rounded rectangle and the outward normal there.
vec3 slab(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - (b - r);
  vec2 sgn = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  float len = length(max(q, 0.0));
  vec2 n = (q.x > 0.0 && q.y > 0.0) ? q / max(len, 1e-3) * sgn : (q.x > q.y ? vec2(sgn.x, 0.0) : vec2(0.0, sgn.y));
  return vec3(len + min(max(q.x, q.y), 0.0) - r, n);
}

void main() {
  vec2 px = gl_FragCoord.xy;
  vec3 one = slab(px - uRect.xy, uRect.zw, uRadius);
  float sd = one.x;
  vec2 n = one.yz;
  float half_ = min(uRect.z, uRect.w);
  float deep = uDeep;
  vec4 tone = uTone;
#ifdef DROPS
  // Several shapes in one body, joined one after another.
  for (int i = 0; i < DROPS; i++) {
    if (uDropR[i] < 0.5) continue;
    vec3 two = slab(px - uDrop[i].xy, uDrop[i].zw, uDropR[i]);
    float h = clamp(0.5 + 0.5 * (two.x - sd) / uNeck, 0.0, 1.0);
    sd = mix(two.x, sd, h) - uNeck * h * (1.0 - h);
    n = mix(two.yz, n, h);
    half_ = mix(min(uDrop[i].z, uDrop[i].w), half_, h);
  }
  n /= max(length(n), 0.15);
#else
  if (uNeck > 0.0) {
    // Smooth union: where both surfaces are near, they bulge towards each other and meet in a neck.
    vec3 two = slab(px - uRect2.xy, uRect2.zw, uRadius2);
    float h = clamp(0.5 + 0.5 * (two.x - one.x) / uNeck, 0.0, 1.0);
    sd = mix(two.x, one.x, h) - uNeck * h * (1.0 - h);
    n = mix(two.yz, one.yz, h);
    n /= max(length(n), 0.15);
    half_ = mix(min(uRect2.z, uRect2.w), half_, h);
    deep *= h;
    tone = mix(uTone2, uTone, h);
  }
#endif
  if (sd > 1.0) {
    if (uLine.a <= 0.0 || sd > 1.0 + uDpr) discard;
    gl_FragColor = vec4(mix(frame(px), uLine.rgb, uLine.a * uOpacity * clamp(0.5 + 0.75 * uDpr - sd, 0.0, 1.0)), 1.0);
    return;
  }

  // Round shoulder y = sqrt(1 - u^2), bent by Snell's law, then the ray crosses the body.
  float bezel = min(half_ * 0.95, 26.0 * uDpr);
  float t = clamp(-sd / bezel, 0.0, 1.0);
  float u = 1.0 - t;
  float y = sqrt(max(1.0 - u * u, 1e-5));
  float incidence = atan(u / y);
  float bent = tan(incidence - asin(sin(incidence) / IOR)) * (y + BODY) * bezel;
  bent = min(bent, half_ * 1.5);

  // Blue bends more than red: the fringe of a thick edge.
  vec3 c;
#ifdef LEAN
  // A phone pays per fetch: nothing sharp shows through a frosted body, and where the bend is slight there is no fringe.
  if (deep > 0.99 && t >= 0.6) c = vec3(0.0);
  else {
    c = soft(px - n * bent);
    if (bent > 6.0) c = vec3(soft(px - n * bent * 0.96).r, c.g, soft(px - n * bent * 1.04).b);
  }
#else
  c = vec3(soft(px - n * bent * 0.96).r, soft(px - n * bent).g, soft(px - n * bent * 1.04).b);
#endif

  // Panels carry paragraphs: clear at the rim, where the bend shows, frosted under the text.
  if (deep > 0.0) c = mix(c, texture2D(tFrost, clamp(px - n * bent, vec2(1.0), uRes - 1.0) / uRes).rgb, deep * smoothstep(0.05, 0.6, t));

  float l = dot(c, LUMA);
  c = (c - l) * tone.z + l * (1.0 - tone.x) + tone.y;

  // The rim catches the light at two opposite corners, as a rounded edge does.
  float facing = abs(dot(n, normalize(vec2(-0.55, 0.83))));
  float edge = exp(-max(-sd, 0.0) / (1.3 * uDpr));
  float glow = exp(-max(-sd, 0.0) / (5.0 * uDpr));
  // A body on the move has no CSS rim: its outline changes every frame, so the light draws it here.
  if (uNeck > 0.0) c += 0.3 * tone.w * edge;
  c += tone.w * (edge * pow(facing, 3.0) + 0.22 * glow * facing);

  float cover = clamp(0.5 - sd, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(mix(mix(frame(px), uLine.rgb, uLine.a * uOpacity), c, cover), 1.0);
}`

/**
 * pull, lift, chroma, rim. A flat tint makes glass milky: it washes the colours out together with the contrast.
 * These move only the luminance of the backdrop, down under white labels and up under dark ones, and keep most of
 * the colour differences, so a vessel stays red while the text over it stays readable (scripts/audit-glass.mjs).
 */
const TONE = {
  dark: [0.64, 0.05, 0.85, 0.5],
  light: [0.46, 0.46, 0.95, 0.4],
  'dark-deep': [0.74, 0.07, 0.62, 0.4],
  'light-deep': [0.64, 0.64, 0.8, 0.35],
} as const
const DARK_LINE = [0, 0, 0, 0.3] as const
const LIGHT_LINE = [0.11, 0.16, 0.27, 0.2] as const
/** Frost of the panels, CSS px, as `--lg-frost`. */
const FROST = 14
/** The frost is computed at a quarter of the frame. */
const SHRINK = 4

interface Pane {
  x: number
  y: number
  w: number
  h: number
  r: number
  o: number
  deep: boolean
  /** The glass this one is growing out of, drawn together with it. */
  source?: Pane
  neck?: number
  /** Draw the hairline around the outline that a single element gets from CSS. */
  line?: boolean
  /** The other shapes of a liquid body; the pane itself is the first. */
  drops?: { x: number; y: number; w: number; h: number; r: number }[]
}
/** The most shapes a liquid body has besides its first. */
const DROPS = 6

export class GlassPass {
  private frame: T.FramebufferTexture | null = null
  private size = new T.Vector2()
  private panes: Pane[] = []
  private key = ''
  private nodes: HTMLElement[] = []
  private stale = true
  /** The frost and the copy were drawn once: a phone does it while it loads, or the first panel to open would wait for their programs. */
  private primed = !isPhone()
  /** Whether the frost was already computed from the kept copy. */
  private frosted = false
  private watch: MutationObserver
  private theme: 'dark' | 'light' = 'dark'
  private frost = [0, 1].map(() => new T.WebGLRenderTarget(1, 1, { depthBuffer: false }))
  private blur: T.ShaderMaterial
  private shrunk: T.ShaderMaterial
  private small = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  private copy: T.ShaderMaterial
  private lens: T.ShaderMaterial
  private pool: T.ShaderMaterial
  private quad: FullScreenQuad

  private renderer: T.WebGLRenderer
  private host: HTMLElement

  constructor(renderer: T.WebGLRenderer, host: HTMLElement) {
    this.renderer = renderer
    this.host = host
    const flat = { vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false }
    this.copy = new T.ShaderMaterial({ ...flat, fragmentShader: COPY, uniforms: { tFrame: { value: null }, uRes: { value: this.size } } })
    this.shrunk = new T.ShaderMaterial({
      uniforms: { tFrame: { value: null }, uRes: { value: new T.Vector2() }, uFull: { value: new T.Vector2() } },
      vertexShader: VERT,
      fragmentShader: SHRUNK,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    this.blur = new T.ShaderMaterial({
      ...flat,
      fragmentShader: BLUR,
      uniforms: { tFrame: { value: null }, uRes: { value: new T.Vector2() }, uStep: { value: new T.Vector2() }, uSigma: { value: 1 } },
    })
    this.lens = new T.ShaderMaterial({
      ...flat,
      defines: isPhone() ? { LEAN: '' } : {},
      fragmentShader: LENS,
      uniforms: {
        tFrame: { value: null },
        tFrost: { value: null },
        uDeep: { value: 0 },
        uRes: { value: this.size },
        uRect: { value: new T.Vector4() },
        uRadius: { value: 0 },
        uDpr: { value: 1 },
        uOpacity: { value: 1 },
        uTone: { value: new T.Vector4() },
        uRect2: { value: new T.Vector4() },
        uRadius2: { value: 0 },
        uNeck: { value: 0 },
        uTone2: { value: new T.Vector4() },
        uLine: { value: new T.Vector4() },
      },
    })
    // The same glass for a body of many shapes; every other uniform is shared with the lens.
    this.pool = new T.ShaderMaterial({ ...flat, defines: { ...this.lens.defines, DROPS }, fragmentShader: LENS })
    this.pool.uniforms = {
      ...this.lens.uniforms,
      uDrop: { value: Array.from({ length: DROPS }, () => new T.Vector4()) },
      uDropR: { value: Array.from({ length: DROPS }, () => 0) },
    }
    this.quad = new FullScreenQuad(this.lens)
    this.watch = new MutationObserver(() => (this.stale = true))
    this.watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    document.documentElement.classList.add('lg-gl')
  }

  /** Where the glass is now; true when anything moved since the last call. */
  measure(now: number): boolean {
    stepMorphs(now)
    if (this.stale) {
      this.stale = false
      this.nodes = [...document.querySelectorAll<HTMLElement>(SELECTOR)]
    }
    const at = this.host.getBoundingClientRect()
    this.panes = []
    const found: { node: HTMLElement; pane: Pane }[] = []
    // The operating room keeps its own dense panels.
    const root = document.documentElement.classList
    const off = root.contains('or-on') || !root.contains('lg-gl')
    for (const node of off ? [] : this.nodes) {
      const b = node.getBoundingClientRect()
      if (b.width < 8 || b.height < 8 || b.right < at.left || b.left > at.right || b.bottom < at.top || b.top > at.bottom) continue
      const style = getComputedStyle(node)
      const o = style.visibility === 'hidden' ? 0 : parseFloat(style.opacity)
      if (o < 0.01) continue
      const r = Math.min(parseFloat(style.borderTopLeftRadius) || 0, b.width / 2, b.height / 2)
      found.push({ node, pane: { x: b.left - at.left, y: b.top - at.top, w: b.width, h: b.height, r, o, deep: !node.classList.contains('lens') } })
    }
    // A menu that opens over a panel has text behind it, not only the scene: the one on top becomes a dense CSS sheet.
    const over = new Set<HTMLElement>()
    found.forEach(({ node: a, pane: p }, i) => {
      for (const { node: b, pane: q } of found.slice(i + 1)) {
        const l = Math.max(p.x, q.x)
        const t = Math.max(p.y, q.y)
        const w = Math.min(p.x + p.w, q.x + q.w) - l
        const h = Math.min(p.y + p.h, q.y + q.h) - t
        if (w < 1 || h < 1 || morphs.get(a)?.source === b || morphs.get(b)?.source === a) continue
        const top = document.elementFromPoint(at.left + l + w / 2, at.top + t + h / 2)
        over.add(a.contains(top) ? a : b)
      }
    })
    for (const { node, pane } of found) {
      if (node.classList.contains('lg-over') !== over.has(node)) node.classList.toggle('lg-over', over.has(node))
      if (!over.has(node)) this.panes.push(pane)
    }
    const joined = new Set<HTMLElement>()
    for (const [node, { source, neck, sink }] of morphs) {
      const pane = found.find((f) => f.node === node)?.pane
      const from = source && found.find((f) => f.node === source)?.pane
      if (!pane || !from || neck < 0.5 || over.has(node) || over.has(source) || !this.panes.includes(from)) continue
      if (sink) {
        // Slid down into its source there is nothing left of the bump; on its way there the flare shrinks with it.
        const out = from.y - pane.y
        joined.add(node)
        if (out < 1) {
          this.panes.splice(this.panes.indexOf(pane), 1)
          continue
        }
        pane.h += sink
        pane.neck = Math.min(neck, Math.max(0.5, out))
        pane.line = true
        joined.add(source)
      } else pane.neck = neck
      pane.source = from
      this.panes.splice(this.panes.indexOf(from), 1)
    }
    for (const l of off ? [] : liquids) {
      const drops = l.drops.map((d) => ({ ...d, x: d.x - at.left, y: d.y - at.top })).filter((d) => d.r > 0.5)
      if (drops.length) this.panes.push({ ...drops[0], o: 1, deep: true, neck: l.neck, line: true, drops: drops.slice(1, DROPS + 1) })
    }
    // One body has one outline, and the glass draws it: the rims of the two elements would show as a seam.
    for (const { node } of found) if (node.classList.contains('joined') !== joined.has(node)) node.classList.toggle('joined', joined.has(node))
    this.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    const key = this.theme + this.panes.map((p) => [p.x, p.y, p.w, p.h, p.r, p.o, p.neck ?? 0, ...(p.drops ?? []).flatMap((d) => [d.x, d.y, d.w, d.h, d.r])].map((v) => v.toFixed(2)).join()).join('|')
    if (key === this.key) return false
    this.key = key
    this.clipLabels(at.width, at.height)
    return true
  }

  /** Scene labels are HTML above the canvas: cut them away under the glass, or they would show through it sharp and unbent. */
  private clipLabels(w: number, h: number) {
    const holes = this.panes.flatMap((p) => [p, ...(p.drops ?? [])]).map((p) => {
      const a = (x: number, y: number) => `A${p.r} ${p.r} 0 0 1 ${x} ${y}`
      const [x1, y1] = [p.x + p.w, p.y + p.h]
      return `M${p.x + p.r} ${p.y}H${x1 - p.r}${a(x1, p.y + p.r)}V${y1 - p.r}${a(x1 - p.r, y1)}H${p.x + p.r}${a(p.x, y1 - p.r)}V${p.y + p.r}${a(p.x + p.r, p.y)}Z`
    })
    const clip = holes.length ? `path(evenodd, "M0 0H${w}V${h}H0Z${holes.join('')}")` : ''
    const mark = document.querySelector<HTMLElement>('.quarksci:not(.glass *)')
    if (mark) {
      const [m, at] = [mark.getBoundingClientRect(), this.host.getBoundingClientRect()]
      const covered = this.panes.some((p) => !p.drops && p.x + at.left < m.right && m.left < p.x + at.left + p.w && p.y + at.top < m.bottom && m.top < p.y + at.top + p.h)
      mark.style.visibility = covered ? 'hidden' : ''
    }
    for (const layer of this.host.querySelectorAll<HTMLElement>(LABELS)) layer.style.clipPath = clip
  }

  /** Whether the kept copy still fits the canvas, so that the glass can be drawn without a new frame. */
  get kept() {
    this.renderer.getDrawingBufferSize(this.size)
    return !!this.frame && this.frame.image.width === this.size.x && this.frame.image.height === this.size.y
  }

  /** Lay the glass over the frame. `fresh`: the frame was just drawn; otherwise the kept copy is put back first. */
  draw(fresh: boolean) {
    const r = this.renderer
    r.getDrawingBufferSize(this.size)
    if (!this.frame || this.frame.image.width !== this.size.x || this.frame.image.height !== this.size.y) {
      if (!fresh) return
      this.frame?.dispose()
      this.frame = new T.FramebufferTexture(this.size.x, this.size.y)
      this.frame.minFilter = this.frame.magFilter = T.LinearFilter
      this.copy.uniforms.tFrame.value = this.lens.uniforms.tFrame.value = this.frame
    }
    const auto = r.autoClear
    r.autoClear = false
    r.setRenderTarget(null)
    if (fresh) {
      r.copyFramebufferToTexture(this.frame)
      this.frosted = false
      if (!this.primed) {
        this.primed = true
        this.quad.material = this.copy
        this.quad.render(r)
        this.makeFrost()
        r.setScissorTest(true)
        r.setScissor(0, 0, 1, 1)
        this.quad.material = this.pool
        this.quad.render(r)
        r.setScissorTest(false)
      }
    } else {
      this.quad.material = this.copy
      this.quad.render(r)
    }
    if (!this.frosted && this.panes.some((p) => p.deep)) this.makeFrost()
    this.quad.material = this.lens
    const k = this.size.y / Math.max(1, this.host.clientHeight)
    const u = this.lens.uniforms
    u.uDpr.value = k
    r.setScissorTest(true)
    for (const p of this.panes) {
      const H = this.host.clientHeight
      const put = (to: T.Vector4, b: Pane) => to.set((b.x + b.w / 2) * k, (H - b.y - b.h / 2) * k, (b.w / 2) * k, (b.h / 2) * k)
      put(u.uRect.value, p)
      u.uRadius.value = p.r * k
      u.uOpacity.value = p.o
      u.uDeep.value = p.deep ? 1 : 0
      u.uTone.value.fromArray(TONE[p.deep ? (`${this.theme}-deep` as const) : this.theme])
      u.uLine.value.set(...(this.theme === 'dark' ? DARK_LINE : LIGHT_LINE))
      if (!p.line) u.uLine.value.w = 0
      const s = p.source ?? p
      u.uNeck.value = (p.neck ?? 0) * k
      put(u.uRect2.value, s)
      u.uRadius2.value = s.r * k
      u.uTone2.value.fromArray(TONE[s.deep ? (`${this.theme}-deep` as const) : this.theme])
      const pad = 1 + (p.neck ?? 0) / 4
      const all = [p, s, ...(p.drops ?? [])]
      const x = Math.min(...all.map((d) => d.x)) - pad
      const y = Math.min(...all.map((d) => d.y)) - pad
      const right = Math.max(...all.map((d) => d.x + d.w)) + pad
      const low = Math.max(...all.map((d) => d.y + d.h)) + pad
      this.quad.material = p.drops ? this.pool : this.lens
      if (p.drops)
        for (let i = 0; i < DROPS; i++) {
          const d = p.drops[i]
          this.pool.uniforms.uDropR.value[i] = d ? d.r * k : 0
          if (d) (this.pool.uniforms.uDrop.value[i] as T.Vector4).set((d.x + d.w / 2) * k, (H - d.y - d.h / 2) * k, (d.w / 2) * k, (d.h / 2) * k)
        }
      // setScissor takes CSS px measured from the bottom left.
      r.setScissor(x, H - low, right - x, low - y)
      this.quad.render(r)
    }
    r.setScissorTest(false)
    r.autoClear = auto
  }

  private makeFrost() {
    const w = Math.ceil(this.size.x / SHRINK)
    const h = Math.ceil(this.size.y / SHRINK)
    const u = this.blur.uniforms
    u.uRes.value.set(w, h)
    u.uSigma.value = (FROST * this.size.y) / Math.max(1, this.host.clientHeight) / SHRINK
    this.small.setSize(w, h)
    const first = this.shrunk.uniforms
    first.tFrame.value = this.frame
    first.uRes.value.set(w, h)
    first.uFull.value.copy(this.size)
    this.quad.material = this.shrunk
    this.renderer.setRenderTarget(this.small)
    this.quad.render(this.renderer)
    this.quad.material = this.blur
    let from: T.Texture = this.small.texture
    this.frost.forEach((target, i) => {
      target.setSize(w, h)
      u.tFrame.value = from
      u.uStep.value.set(i ? 0 : 1 / w, i ? 1 / h : 0)
      this.renderer.setRenderTarget(target)
      this.quad.render(this.renderer)
      from = target.texture
    })
    this.renderer.setRenderTarget(null)
    this.lens.uniforms.tFrost.value = from
    this.frosted = true
  }

  dispose() {
    this.watch.disconnect()
    document.documentElement.classList.remove('lg-gl')
    this.frame?.dispose()
    for (const t of this.frost) t.dispose()
    this.small.dispose()
    this.shrunk.dispose()
    this.blur.dispose()
    this.copy.dispose()
    this.lens.dispose()
    this.pool.dispose()
    this.quad.dispose()
  }
}
