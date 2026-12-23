import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SkinUniforms } from './skin'
import { lidSlit, lidStrip } from './lids'
import { random, scatter, strandMesh, TRIANGLES_PER_STRAND, type Strand } from './strands'

/**
 * Short hair, eyebrows and lashes (RL-B3). The body of the hair is made of shells: the hairy triangles of the head are drawn again `SHELLS`
 * times, each copy a little farther from the skin and combed away from the crown; a small tileable texture says where a strand is, so a copy
 * keeps only the dots its strands still reach. Dots read as hair only where they are dense, so the shells end inside the hairline and single
 * hairs (`strands.ts`) thin out over the skin there; the eyebrows and lashes are single hairs altogether. The cost is in `info`.
 */
const SHELLS = 11

export interface HairInfo {
  hairTriangles: number
  browTriangles: number
  /** Single hairs: scalp, eyebrows with lashes. */
  strands: [number, number]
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

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const tangent = (d: T.Vector3, n: T.Vector3) => d.addScaledVector(n, -d.dot(n)).normalize()

/** Single hairs over the scalp: all of the hairline, and a loose layer on top of the shells. */
function scalpStrands(head: T.BufferGeometry, crown: T.Vector3): Strand[] {
  const { points, rnd } = scatter(head, 0, 11, (m) => (m < 0.97 ? 1.2 * smooth(0.22, 0.85, m) : 0.16))
  return points.map(({ p, n, mask }) => {
    const comb = p
      .clone()
      .sub(crown)
      .add(new T.Vector3(0, 0, 14))
      .normalize()
    comb.add(new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.75))
    // Finer and shorter towards the bare skin.
    const k = smooth(0.25, 0.95, mask)
    return { root: p, normal: n, comb: tangent(comb, n), len: (2.6 + 5 * k) * (0.7 + 0.6 * rnd()), width: 0.085 + 0.075 * k, tone: rnd(), rise: 0.45 + 0.3 * rnd() }
  })
}

/** Eyebrow hairs: upright at the inner end, then lying outwards and slightly down along the arch. */
function browStrands(head: T.BufferGeometry): Strand[] {
  const { points, rnd } = scatter(head, 1, 23, (m) => 1.5 * smooth(0.08, 0.75, m))
  return points.map(({ p, n, mask }) => {
    const s = Math.sign(p.x),
      out = smooth(12, 32, Math.abs(p.x))
    const comb = new T.Vector3(s * (0.35 + 0.65 * out), 0.95 - 1.0 * out, -0.35 * out)
    comb.add(new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.55))
    const k = smooth(0.1, 0.8, mask)
    return { root: p, normal: n, comb: tangent(comb, n), len: (3.6 + 4.2 * k) * (0.75 + 0.5 * rnd()), width: 0.08 + 0.06 * k, tone: rnd() * 0.8, rise: 0.1 + 0.14 * rnd() }
  })
}

/** Lashes of the closed upper lid: down and forwards over the slit. */
function lashStrands(line: { x: number; y: number; z: number }[], seed: number): Strand[] {
  const rnd = random(seed)
  const out: Strand[] = []
  const n = new T.Vector3(0, 0.35, 0.94)
  for (let i = 2; i < line.length - 2; i++)
    for (let k = 0; k < 2; k++) {
      const p = line[i],
        f = i / (line.length - 1)
      // The line runs from the nose outwards: outer lashes are longer and lean outwards.
      const lean = Math.sign(p.x) * (-0.25 + 0.95 * f)
      const comb = new T.Vector3(lean + (rnd() - 0.5) * 0.4, -0.6, 0.8 + 0.3 * rnd()).normalize()
      out.push({
        root: new T.Vector3(p.x + (rnd() - 0.5) * 0.4, p.y + 0.35, p.z - 0.2),
        normal: n,
        comb,
        len: (2.6 + 2.6 * f) * (0.8 + 0.4 * rnd()),
        width: 0.11,
        tone: rnd() * 0.3,
        rise: 0.18,
      })
    }
  return out
}

export class HeadHair {
  readonly group = new T.Group()
  readonly info: HairInfo
  /** Shells and single hairs of the scalp (shown and hidden together). */
  readonly hair = new T.Group()
  /** Eyebrows and lashes. */
  readonly brows: T.Mesh
  /** Closes the slit between the eyelids. */
  readonly lids: T.Mesh
  private shells: T.Mesh
  private tex = strandTexture()
  private own: { dispose: () => void }[] = []

  constructor(head: T.BufferGeometry, skin: SkinUniforms, crown: T.Vector3) {
    this.group.name = 'head-hair'
    const a = subset(head, 0, 0.6, SHELLS)
    this.shells = new T.Mesh(a.geometry, this.material(skin, crown))
    this.shells.raycast = () => {}
    this.shells.receiveShadow = true
    const loose = strandMesh(scalpStrands(head, crown), skin, 'head-strands')
    this.hair.add(this.shells, loose.mesh)

    const slits = ([1, -1] as const).map((s) => lidSlit(head, s))
    const brows = strandMesh([...browStrands(head), ...slits.flatMap((l, i) => lashStrands(l, 41 + i))], skin, 'head-brows')
    this.brows = brows.mesh
    const strip = mergeGeometries(slits.filter((l) => l.length > 1).map(lidStrip)) ?? new T.BufferGeometry()
    this.lids = new T.Mesh(strip, new T.MeshStandardMaterial({ color: '#3a211a', roughness: 0.7, metalness: 0, side: T.DoubleSide }))
    this.lids.name = 'head-lids'
    this.lids.raycast = () => {}
    this.lids.receiveShadow = true

    this.info = {
      hairTriangles: a.triangles + loose.triangles,
      browTriangles: brows.triangles,
      strands: [loose.triangles / TRIANGLES_PER_STRAND, brows.triangles / TRIANGLES_PER_STRAND],
    }
    for (const m of [this.shells, loose.mesh, this.brows, this.lids]) this.own.push(m.geometry, m.material as T.Material)
    this.group.add(this.hair, this.brows, this.lids)
  }

  private material(skin: SkinUniforms, crown: T.Vector3) {
    const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0, alphaToCoverage: true })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, skin, { uStrands: { value: this.tex }, uCrown: { value: crown }, uLen: { value: 8 } })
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
  vRoot = position; vRootN = normal; vH = shell; vDense = maskA.r;
  // Combed away from the crown, lying down towards the tip.
  vec3 dir = position - uCrown + vec3(0.0, 0.0, 14.0);
  vec3 comb = normalize(dir - normal * dot(dir, normal) + 1e-4);
  vComb = comb;
  float len = uLen * (0.2 + 0.8 * smoothstep(0.65, 1.0, vDense));
  transformed += normal * shell * len * 0.6 + comb * shell * shell * len * 1.0;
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
  return texture2D(uStrands, uv / 32.0);
}`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
  vec4 strand = strandAt();
  float reach = strand.g * smoothstep(0.66, 1.0, vDense + (strand.b - 0.5) * 0.3);
  if (uShaved > 0.5 || (uShave.w > 0.0 && distance(vRoot, uShave.xyz) < uShave.w + 1.5 * (strand.b - 0.5))) discard;
  // A strand narrows towards its tip; far away the map blurs to its mean, so the cut-off follows the pixel size.
  float pix = clamp(length(fwidth(vRoot)) * 0.8, 0.0, 1.0);
  float cut = mix(0.2 + 0.5 * vH / max(reach, 0.01), 0.30 + 0.12 * vH, pix);
  // Multisampled edge (alpha to coverage): a strand thinner than a pixel covers only part of it.
  float soft = max(fwidth(strand.r), 0.02);
  float cover = clamp((strand.r - cut) / soft + 0.5, 0.0, 1.0) * clamp((reach - vH) / max(fwidth(reach), 0.04) + 0.5, 0.0, 1.0);
  if (cover < 0.06) discard;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  // Roots sit in the shade of the others; every strand has its own tone, with a soft sheen across the lie of the hair.
  diffuseColor.rgb = uHair * mix(0.5, 2.6, vH) * mix(0.65, 1.5, strand.b);
  diffuseColor.a = cover;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
  normal = normalize(normal + (viewMatrix * vec4(cross(vRootN, vComb) * (strand.b - 0.5) * 1.1 - vComb * 0.35, 0.0)).xyz);`,
        )
    }
    m.customProgramCacheKey = () => 'hair-b3d'
    return m
  }

  dispose() {
    // The vertex buffers of the shells belong to the head; only the index and the shell attribute are ours.
    for (const d of this.own) d.dispose()
    this.tex.dispose()
    this.group.removeFromParent()
  }
}
