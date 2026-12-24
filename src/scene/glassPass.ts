import * as T from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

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
const SELECTOR = '.glass:not(.sv-card, .about-panel, .glass .glass)'

const LABELS = '.part-labels, .section-markers, .lesson-labels'

const VERT = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }'

const COPY = /* glsl */ `
uniform sampler2D tFrame; uniform vec2 uRes;
void main() { gl_FragColor = vec4(texture2D(tFrame, gl_FragCoord.xy / uRes).rgb, 1.0); }`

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
uniform vec4 uTone;    // pull, lift, chroma, rim light

const float IOR = 1.5;
const float BODY = 0.9;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 frame(vec2 px) { return texture2D(tFrame, clamp(px, vec2(1.0), uRes - 1.0) / uRes).rgb; }

// A breath of frost: nine taps, so single-pixel vessels do not shimmer under text.
vec3 soft(vec2 px) {
  float r = 1.1 * uDpr;
  vec3 c = frame(px) * 4.0;
  c += (frame(px + vec2(r, 0.0)) + frame(px - vec2(r, 0.0)) + frame(px + vec2(0.0, r)) + frame(px - vec2(0.0, r))) * 2.0;
  c += frame(px + vec2(r, r)) + frame(px - vec2(r, r)) + frame(px + vec2(r, -r)) + frame(px + vec2(-r, r));
  return c / 16.0;
}

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 p = px - uRect.xy;
  vec2 q = abs(p) - (uRect.zw - uRadius);
  vec2 sgn = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  float len = length(max(q, 0.0));
  float sd = len + min(max(q.x, q.y), 0.0) - uRadius;
  if (sd > 1.0) discard;
  vec2 n = (q.x > 0.0 && q.y > 0.0) ? q / max(len, 1e-3) * sgn : (q.x > q.y ? vec2(sgn.x, 0.0) : vec2(0.0, sgn.y));

  // Round shoulder y = sqrt(1 - u^2), bent by Snell's law, then the ray crosses the body.
  float half_ = min(uRect.z, uRect.w);
  float bezel = min(half_ * 0.95, 26.0 * uDpr);
  float t = clamp(-sd / bezel, 0.0, 1.0);
  float u = 1.0 - t;
  float y = sqrt(max(1.0 - u * u, 1e-5));
  float incidence = atan(u / y);
  float bent = tan(incidence - asin(sin(incidence) / IOR)) * (y + BODY) * bezel;
  bent = min(bent, half_ * 1.5);

  // Blue bends more than red: the fringe of a thick edge.
  vec3 c = vec3(soft(px - n * bent * 0.96).r, soft(px - n * bent).g, soft(px - n * bent * 1.04).b);

  // Panels carry paragraphs: clear at the rim, where the bend shows, frosted under the text.
  if (uDeep > 0.5) c = mix(c, texture2D(tFrost, clamp(px - n * bent, vec2(1.0), uRes - 1.0) / uRes).rgb, smoothstep(0.05, 0.6, t));

  float l = dot(c, LUMA);
  c = (c - l) * uTone.z + l * (1.0 - uTone.x) + uTone.y;

  // The rim catches the light at two opposite corners, as a rounded edge does.
  float facing = abs(dot(n, normalize(vec2(-0.55, 0.83))));
  float edge = exp(-max(-sd, 0.0) / (1.3 * uDpr));
  float glow = exp(-max(-sd, 0.0) / (5.0 * uDpr));
  c += uTone.w * (edge * pow(facing, 3.0) + 0.22 * glow * facing);

  float cover = clamp(0.5 - sd, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(mix(frame(px), c, cover), 1.0);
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
}

export class GlassPass {
  private frame: T.FramebufferTexture | null = null
  private size = new T.Vector2()
  private panes: Pane[] = []
  private key = ''
  private nodes: HTMLElement[] = []
  private stale = true
  /** Whether the frost was already computed from the kept copy. */
  private frosted = false
  private watch: MutationObserver
  private theme: 'dark' | 'light' = 'dark'
  private frost = [0, 1].map(() => new T.WebGLRenderTarget(1, 1, { depthBuffer: false }))
  private blur: T.ShaderMaterial
  private copy: T.ShaderMaterial
  private lens: T.ShaderMaterial
  private quad: FullScreenQuad

  private renderer: T.WebGLRenderer
  private host: HTMLElement

  constructor(renderer: T.WebGLRenderer, host: HTMLElement) {
    this.renderer = renderer
    this.host = host
    const flat = { vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false }
    this.copy = new T.ShaderMaterial({ ...flat, fragmentShader: COPY, uniforms: { tFrame: { value: null }, uRes: { value: this.size } } })
    this.blur = new T.ShaderMaterial({
      ...flat,
      fragmentShader: BLUR,
      uniforms: { tFrame: { value: null }, uRes: { value: new T.Vector2() }, uStep: { value: new T.Vector2() }, uSigma: { value: 1 } },
    })
    this.lens = new T.ShaderMaterial({
      ...flat,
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
      },
    })
    this.quad = new FullScreenQuad(this.lens)
    this.watch = new MutationObserver(() => (this.stale = true))
    this.watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    document.documentElement.classList.add('lg-gl')
  }

  /** Where the glass is now; true when anything moved since the last call. */
  measure(): boolean {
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
        if (w < 1 || h < 1) continue
        const top = document.elementFromPoint(at.left + l + w / 2, at.top + t + h / 2)
        over.add(a.contains(top) ? a : b)
      }
    })
    for (const { node, pane } of found) {
      if (node.classList.contains('lg-over') !== over.has(node)) node.classList.toggle('lg-over', over.has(node))
      if (!over.has(node)) this.panes.push(pane)
    }
    this.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    const key = this.theme + this.panes.map((p) => [p.x, p.y, p.w, p.h, p.r, p.o].map((v) => v.toFixed(2)).join()).join('|')
    if (key === this.key) return false
    this.key = key
    this.clipLabels(at.width, at.height)
    return true
  }

  /** Scene labels are HTML above the canvas: cut them away under the glass, or they would show through it sharp and unbent. */
  private clipLabels(w: number, h: number) {
    const holes = this.panes.map((p) => {
      const a = (x: number, y: number) => `A${p.r} ${p.r} 0 0 1 ${x} ${y}`
      const [x1, y1] = [p.x + p.w, p.y + p.h]
      return `M${p.x + p.r} ${p.y}H${x1 - p.r}${a(x1, p.y + p.r)}V${y1 - p.r}${a(x1 - p.r, y1)}H${p.x + p.r}${a(p.x, y1 - p.r)}V${p.y + p.r}${a(p.x + p.r, p.y)}Z`
    })
    const clip = holes.length ? `path(evenodd, "M0 0H${w}V${h}H0Z${holes.join('')}")` : ''
    const mark = document.querySelector<HTMLElement>('.quarksci:not(.glass *)')
    if (mark) {
      const [m, at] = [mark.getBoundingClientRect(), this.host.getBoundingClientRect()]
      const covered = this.panes.some((p) => p.x + at.left < m.right && m.left < p.x + at.left + p.w && p.y + at.top < m.bottom && m.top < p.y + at.top + p.h)
      mark.style.visibility = covered ? 'hidden' : ''
    }
    for (const layer of this.host.querySelectorAll<HTMLElement>(LABELS)) layer.style.clipPath = clip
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
      const bottom = this.host.clientHeight - p.y - p.h
      u.uRect.value.set((p.x + p.w / 2) * k, (bottom + p.h / 2) * k, (p.w / 2) * k, (p.h / 2) * k)
      u.uRadius.value = p.r * k
      u.uOpacity.value = p.o
      u.uDeep.value = p.deep ? 1 : 0
      u.uTone.value.fromArray(TONE[p.deep ? (`${this.theme}-deep` as const) : this.theme])
      // setScissor takes CSS px measured from the bottom left.
      r.setScissor(p.x - 1, bottom - 1, p.w + 2, p.h + 2)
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
    this.quad.material = this.blur
    let from: T.Texture = this.frame!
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
    this.blur.dispose()
    this.copy.dispose()
    this.lens.dispose()
    this.quad.dispose()
  }
}
