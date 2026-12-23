import * as T from 'three'
import { bounds, unionSdf, type Shape } from './exposure'
import { FIELD_HALF, type FieldFrame } from './fieldGrid'
import { NECK_GLSL } from '../head/neck'

/**
 * The openings as two RGBA textures of signed distances over the patch (0.5 = the edge, ±4 mm range), and the shader patch
 * that cuts a material by one channel. Materials that already exist (scalp, atlas skull, membranes) are tested through the
 * radial projection of the world position; the field's own sheets carry their patch coordinates in `aUv`, so a folded flap
 * keeps its holes. Smooth edges at any zoom, no geometry is ever rebuilt for the opening itself.
 */
const SIZE = 460
const RANGE = 4

export type MaskChannel = 'skin' | 'periost' | 'bone' | 'dura' | 'burrs' | 'drape' | 'arach' | 'footprint'
const SLOT: Record<MaskChannel, [0 | 1, 'r' | 'g' | 'b' | 'a']> = {
  skin: [0, 'r'],
  periost: [0, 'g'],
  bone: [0, 'b'],
  dura: [0, 'a'],
  burrs: [1, 'r'],
  drape: [1, 'g'],
  arach: [1, 'b'],
  footprint: [1, 'a'],
}
const CH = { r: 0, g: 1, b: 2, a: 3 }

/** Counts the masks of this page, see `customProgramCacheKey` in `patch`. */
let masks = 0

export class FieldMask {
  private id = ++masks
  private data = [new Uint8Array(SIZE * SIZE * 4).fill(255), new Uint8Array(SIZE * SIZE * 4).fill(255)]
  private tex = this.data.map((d) => {
    const t = new T.DataTexture(d, SIZE, SIZE, T.RGBAFormat, T.UnsignedByteType)
    t.magFilter = t.minFilter = T.LinearFilter
    t.needsUpdate = true
    return t
  })
  private keys: Partial<Record<MaskChannel, string>> = {}
  readonly uniforms = {
    uMask0: { value: null as T.Texture | null },
    uMask1: { value: null as T.Texture | null },
    uMaskOn: { value: 0 },
    /** 1 while the drape is on: rules marked `cover` hide everything, not only the window. */
    uCover: { value: 0 },
    uFc: { value: new T.Vector3() },
    uFn: { value: new T.Vector3(0, 1, 0) },
    uFu: { value: new T.Vector3(1, 0, 0) },
    uFv: { value: new T.Vector3(0, 0, 1) },
    uFr: { value: 80 },
    /** 1 while the neck is twisted under the skin: what the atlas has below the skull base would stand out of it. */
    uNeck: { value: 0 },
  }
  private restore: (() => void)[] = []
  private patched = new WeakSet<T.Material>()

  constructor() {
    this.uniforms.uMask0.value = this.tex[0]
    this.uniforms.uMask1.value = this.tex[1]
  }

  setFrame(f: FieldFrame) {
    const u = this.uniforms
    u.uFc.value.copy(f.c)
    u.uFn.value.copy(f.n)
    u.uFu.value.copy(f.u)
    u.uFv.value.copy(f.v)
    u.uFr.value = f.R
  }
  setOn(on: boolean) {
    this.uniforms.uMaskOn.value = on ? 1 : 0
  }

  /** Rasterize the union of `shapes` into a channel (skipped when nothing changed). */
  set(channel: MaskChannel, shapes: Shape[]) {
    const key = JSON.stringify(shapes)
    if (this.keys[channel] === key) return
    this.keys[channel] = key
    this.draw(channel, shapes, false)
  }

  private draw(channel: MaskChannel, shapes: Shape[], add: boolean) {
    const [t, c] = SLOT[channel]
    const d = this.data[t]
    const off = CH[c]
    if (!add) for (let i = off; i < d.length; i += 4) d[i] = 255
    const b = bounds(shapes)
    if (b) {
      const px = (x: number) => ((x + FIELD_HALF) / (2 * FIELD_HALF)) * SIZE - 0.5
      const i0 = Math.max(0, Math.floor(px(b.u0 - RANGE))),
        i1 = Math.min(SIZE - 1, Math.ceil(px(b.u1 + RANGE))),
        j0 = Math.max(0, Math.floor(px(b.v0 - RANGE))),
        j1 = Math.min(SIZE - 1, Math.ceil(px(b.v1 + RANGE)))
      for (let j = j0; j <= j1; j++) {
        const v = ((j + 0.5) / SIZE) * 2 * FIELD_HALF - FIELD_HALF
        for (let i = i0; i <= i1; i++) {
          const u = ((i + 0.5) / SIZE) * 2 * FIELD_HALF - FIELD_HALF
          const s = unionSdf(shapes, u, v)
          const k = (j * SIZE + i) * 4 + off
          d[k] = Math.min(add ? d[k] : 255, Math.max(0, Math.min(255, Math.round(127.5 + (s / RANGE) * 127.5))))
        }
      }
    }
    this.tex[t].needsUpdate = true
  }

  /** Cut one more shape into a channel without re-rasterizing it: live kerfs and cuts follow the pointer at the cost of a few hundred texels. */
  stamp(channel: MaskChannel, shape: Shape) {
    this.keys[channel] = undefined
    this.draw(channel, [shape], true)
  }

  /**
   * Cut `m` by channel rules: `keep = 'outside'` discards inside the shapes (a hole), `'inside'` keeps only the inside. `rim` tints the kept
   * `'near'` acts only under the drape: nothing farther than 4 mm from the opening is drawn (what the cloth covers cannot glint through it).
   * side within 1.5 mm of the edge of the first `rim` rule (a blood-stained wound margin). `material.clippingPlanes` is not touched.
   */
  patch(m: T.Material, rules: { ch: MaskChannel; keep: 'inside' | 'outside' | 'near'; rim?: boolean; cover?: boolean }[], source: 'world' | 'attr', rim: T.Color | null = null) {
    if (this.patched.has(m)) return
    this.patched.add(m)
    const world = source === 'world'
    const prevCompile = m.onBeforeCompile
    const prevKey = m.customProgramCacheKey
    const own = { uRim: { value: rim ?? new T.Color() } }
    m.onBeforeCompile = (shader, renderer) => {
      prevCompile?.call(m, shader, renderer)
      Object.assign(shader.uniforms, this.uniforms, own)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', world ? '#include <common>\nvarying vec3 vFieldPos;' : '#include <common>\nattribute vec2 aUv;\nvarying vec2 vFieldUv;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${world ? 'vFieldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;' : 'vFieldUv = aUv;'}`)
      const lookup = world
        ? `vec3 fd = vFieldPos - uFc; float fk = dot(fd, uFn);
  vec2 fuv = vec2(-1.0); if (fk > 0.3 * length(fd) && length(fd) > uFr - 30.0) fuv = uFr * vec2(dot(fd, uFu), dot(fd, uFv)) / fk / ${(2 * FIELD_HALF).toFixed(1)} + 0.5;`
        : 'vec2 fuv = vFieldUv;'
      const test = rules
        .map((r, i) => {
          const [t, c] = SLOT[r.ch]
          if (r.keep === 'near')
            return `float fs${i} = 4.0; if (fuv.x > 0.0 && fuv.x < 1.0 && fuv.y > 0.0 && fuv.y < 1.0) fs${i} = (texture2D(uMask${t}, fuv).${c} - 0.5) * ${(2 * RANGE).toFixed(1)};
  if (uCover > 0.5 && fs${i} > 3.9) discard;`
          return `float fs${i} = 1.0; if (fuv.x > 0.0 && fuv.x < 1.0 && fuv.y > 0.0 && fuv.y < 1.0) fs${i} = (texture2D(uMask${t}, fuv).${c} - 0.5) * ${(2 * RANGE).toFixed(1)};
  if (${r.keep === 'outside' ? `fs${i} < 0.0` : `fs${i} > 0.0`}${r.cover ? ' || uCover > 0.5' : ''}) discard;${r.rim ? `\n  gFieldRim = 1.0 - smoothstep(0.2, 1.6, abs(fs${i}));` : ''}`
        })
        .join('\n  ')
      const neck = world && rules.some((r) => r.keep === 'near') ? `if (uNeck > 0.5 && vFieldPos.y < ${NECK_GLSL('vFieldPos.z')}) discard;\n` : ''
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${world ? 'varying vec3 vFieldPos;' : 'varying vec2 vFieldUv;'}\nuniform sampler2D uMask0, uMask1;\nuniform float uMaskOn, uFr, uCover, uNeck;\nuniform vec3 uFc, uFn, uFu, uFv, uRim;\nfloat gFieldRim = 0.0;`,
        )
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${neck}if (uMaskOn > 0.5) { ${lookup}\n  ${test} }`)
      if (rim)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uRim, gFieldRim * 0.85);',
        )
    }
    // The id: a material that outlives the visit would otherwise get its old program back, still bound to the disposed mask's uniforms.
    m.customProgramCacheKey = () =>
      (prevKey ? prevKey.call(m) : '') + `|field${this.id}:${rules.map((r) => r.ch + r.keep + (r.cover ? 'c' : '')).join('+')}:${source}:${rim ? 1 : 0}`
    m.needsUpdate = true
    this.restore.push(() => {
      m.onBeforeCompile = prevCompile
      m.customProgramCacheKey = prevKey
      m.needsUpdate = true
    })
  }

  /** Undo every patch (the atlas materials go back as they were). */
  dispose() {
    this.setOn(false)
    for (const r of this.restore.reverse()) r()
    this.restore = []
    for (const t of this.tex) t.dispose()
  }
}
