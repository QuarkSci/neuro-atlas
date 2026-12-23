import * as T from 'three'
import type { SkinUniforms } from './skin'

/**
 * Volumetric short hair and eyebrows (RL-B3) as shells: the hairy triangles of the head are drawn again `SHELLS` times, each copy a little
 * farther from the skin and combed away from the crown; a small tileable texture says where a strand is, so a copy keeps only the dots its
 * strands still reach. One instanced draw per part, no sorting (alpha test), and no strand is geometry: the cost is in `info`.
 */
const SHELLS = 14
const BROW_SHELLS = 8

export interface HairInfo {
  hairTriangles: number
  browTriangles: number
}

/** Strand map, tileable: R = closeness to a strand's axis, G = its length, B = its tone. */
function strandTexture(size = 256, cells = 40) {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const pts = Array.from({ length: cells * cells }, (_, i) => [(i % cells) + 0.15 + 0.7 * rnd(), Math.floor(i / cells) + 0.15 + 0.7 * rnd(), 0.45 + 0.55 * rnd(), rnd()])
  const d = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * cells,
        v = ((y + 0.5) / size) * cells
      let best = 9,
        who = pts[0]
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(u) + i,
            cy = Math.floor(v) + j
          const p = pts[((cy + cells) % cells) * cells + ((cx + cells) % cells)]
          const q = Math.hypot(u - (p[0] - ((cx + cells) % cells) + cx), v - (p[1] - ((cy + cells) % cells) + cy))
          if (q < best) {
            best = q
            who = p
          }
        }
      const k = (y * size + x) * 4
      d[k] = 255 * Math.max(0, 1 - best / 0.75)
      d[k + 1] = 255 * who[2]
      d[k + 2] = 255 * who[3]
      d[k + 3] = 255
    }
  const t = new T.DataTexture(d, size, size, T.RGBAFormat, T.UnsignedByteType)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

/** The triangles whose mask (A: r = hair, g = brow) passes `min`, sharing the head's vertex buffers. */
function subset(head: T.BufferGeometry, channel: 0 | 1, min: number, shells: number) {
  const idx = head.index!.array
  const mask = head.getAttribute('maskA').array as Uint8Array
  const keep: number[] = []
  for (let i = 0; i < idx.length; i += 3) {
    const m = Math.max(mask[idx[i] * 4 + channel], mask[idx[i + 1] * 4 + channel], mask[idx[i + 2] * 4 + channel])
    if (m > min * 255) keep.push(idx[i], idx[i + 1], idx[i + 2])
  }
  const g = new T.InstancedBufferGeometry()
  for (const k of ['position', 'normal', 'maskA', 'maskB']) g.setAttribute(k, head.getAttribute(k))
  g.setIndex(keep)
  g.instanceCount = shells
  g.setAttribute(
    'shell',
    new T.InstancedBufferAttribute(
      Float32Array.from({ length: shells }, (_, i) => (i + 1) / shells),
      1,
    ),
  )
  g.boundingSphere = head.boundingSphere
  return { geometry: g, triangles: (keep.length / 3) * shells }
}

export class HeadHair {
  readonly group = new T.Group()
  readonly info: HairInfo
  readonly hair: T.Mesh
  readonly brows: T.Mesh
  private tex = strandTexture()

  constructor(head: T.BufferGeometry, skin: SkinUniforms, crown: T.Vector3) {
    this.group.name = 'head-hair'
    const a = subset(head, 0, 0.42, SHELLS)
    const b = subset(head, 1, 0.12, BROW_SHELLS)
    this.hair = new T.Mesh(a.geometry, this.material(skin, crown, 'hair'))
    this.brows = new T.Mesh(b.geometry, this.material(skin, crown, 'brow'))
    this.info = { hairTriangles: a.triangles, browTriangles: b.triangles }
    for (const m of [this.hair, this.brows]) {
      m.raycast = () => {}
      m.receiveShadow = true
      this.group.add(m)
    }
  }

  private material(skin: SkinUniforms, crown: T.Vector3, part: 'hair' | 'brow') {
    const brow = part === 'brow'
    const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0, alphaToCoverage: true })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, skin, { uStrands: { value: this.tex }, uCrown: { value: crown }, uLen: { value: brow ? 4.2 : 8 } })
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute vec4 maskA; attribute float shell;
uniform vec3 uCrown; uniform float uLen;
varying vec3 vRoot; varying vec3 vRootN; varying float vH; varying float vDense; varying vec3 vComb;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
{
  vRoot = position; vRootN = normal; vH = shell; vDense = maskA.${brow ? 'g' : 'r'};
  // Combed away from the crown (brows: outwards and a little up), lying down towards the tip.
  vec3 dir = ${brow ? 'vec3(sign(position.x), 0.35, -0.2)' : 'position - uCrown + vec3(0.0, 0.0, 14.0)'};
  vec3 comb = normalize(dir - normal * dot(dir, normal) + 1e-4);
  vComb = comb;
  float len = uLen * ${brow ? 'smoothstep(0.2, 0.8, vDense)' : '(0.35 + 0.65 * smoothstep(0.5, 1.0, vDense))'};
  transformed += normal * shell * len * ${brow ? '0.3' : '0.6'} + comb * shell * shell * len * ${brow ? '1.15' : '1.0'};
}`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vRoot; varying vec3 vRootN; varying float vH; varying float vDense; varying vec3 vComb;
uniform sampler2D uStrands; uniform vec4 uShave; uniform vec3 uHair; uniform float uShaved;
vec4 strandAt() {
  vec3 a = abs(vRootN); vec2 uv = a.y > a.x && a.y > a.z ? vRoot.xz : a.x > a.z ? vRoot.zy : vRoot.xy;
  return texture2D(uStrands, uv / ${brow ? '19.0' : '32.0'});
}`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
  vec4 strand = strandAt();
  float reach = strand.g * ${brow ? 'smoothstep(0.4, 1.0, vDense + (strand.b - 0.5) * 0.7)' : 'smoothstep(0.46, 0.86, vDense + (strand.b - 0.5) * 0.42)'};
  ${brow ? '' : 'if (uShaved > 0.5 || (uShave.w > 0.0 && distance(vRoot, uShave.xyz) < uShave.w + 1.5 * (strand.b - 0.5))) discard;'}
  // A strand narrows towards its tip; far away the map blurs to its mean, so the cut-off follows the pixel size.
  float pix = clamp(length(fwidth(vRoot)) * 0.8, 0.0, 1.0);
  float cut = mix(${brow ? '0.50' : '0.2'} + 0.5 * vH / max(reach, 0.01), ${brow ? '0.44' : '0.30'} + 0.12 * vH, pix);
  // Multisampled edge (alpha to coverage): a strand thinner than a pixel covers only part of it.
  float soft = max(fwidth(strand.r), 0.02);
  float cover = clamp((strand.r - cut) / soft + 0.5, 0.0, 1.0) * clamp((reach - vH) / max(fwidth(reach), 0.04) + 0.5, 0.0, 1.0);
  if (cover < 0.06) discard;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  // Roots sit in the shade of the others; every strand has its own tone, with a soft sheen across the lie of the hair.
  diffuseColor.rgb = uHair * mix(0.5, ${brow ? '1.6' : '2.6'}, vH) * mix(0.65, 1.5, strand.b);
  diffuseColor.a = cover;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
  normal = normalize(normal + (viewMatrix * vec4(cross(vRootN, vComb) * (strand.b - 0.5) * 1.1 - vComb * 0.35, 0.0)).xyz);`,
        )
    }
    m.customProgramCacheKey = () => `hair-b3c-${part}`
    return m
  }

  dispose() {
    for (const m of [this.hair, this.brows]) {
      // The vertex buffers belong to the head; only the index and the shell attribute are ours.
      m.geometry.dispose()
      ;(m.material as T.Material).dispose()
    }
    this.tex.dispose()
    this.group.removeFromParent()
  }
}
