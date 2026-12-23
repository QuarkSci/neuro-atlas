import * as T from 'three'
import type { SkinUniforms } from './skin'

/**
 * Single hairs as geometry (RL-B3): tapered, bent ribbons that always face the camera, one instanced draw. They make every edge that is seen
 * against bare skin (the hairline, the eyebrows, the lashes). A hair is thinner than a pixel at most distances, so a ribbon is never drawn
 * narrower than one pixel: it is widened and made as much more transparent instead. Blended without writing depth; all hairs have nearly the
 * same colour, so the order does not matter.
 */
export interface Strand {
  root: T.Vector3
  normal: T.Vector3
  /** The way it lies (unit, tangent to the skin unless it is a lash). */
  comb: T.Vector3
  len: number
  /** Full width at the root, mm. */
  width: number
  /** 0..1, own shade. */
  tone: number
  /** Rise off the skin as a share of the length. */
  rise: number
}

const SEGMENTS = 2
export const TRIANGLES_PER_STRAND = SEGMENTS * 2 - 1

export function random(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

function ribbon() {
  const p: number[] = []
  const idx: number[] = []
  // x = side (-1 / 1), y = 0 at the root, 1 at the tip.
  for (let j = 0; j < SEGMENTS; j++) p.push(-1, j / SEGMENTS, 0, 1, j / SEGMENTS, 0)
  p.push(0, 1, 0)
  for (let j = 0; j < SEGMENTS - 1; j++) idx.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 2, j * 2 + 1, j * 2 + 3)
  const k = (SEGMENTS - 1) * 2
  idx.push(k, k + 1, k + 2)
  return { position: new T.Float32BufferAttribute(p, 3), index: idx }
}

export function strandMesh(strands: Strand[], skin: SkinUniforms, name: string) {
  const g = new T.InstancedBufferGeometry()
  const r = ribbon()
  g.setAttribute('position', r.position)
  g.setIndex(r.index)
  const n = strands.length
  const root = new Float32Array(n * 3),
    normal = new Float32Array(n * 3),
    comb = new Float32Array(n * 3),
    par = new Float32Array(n * 4)
  strands.forEach((s, i) => {
    s.root.toArray(root, i * 3)
    s.normal.toArray(normal, i * 3)
    s.comb.toArray(comb, i * 3)
    par.set([s.len, s.width, s.tone, s.rise], i * 4)
  })
  // `normal` per strand: the standard shader lights the hair with the normal of the skin it grows from.
  g.setAttribute('normal', new T.InstancedBufferAttribute(normal, 3))
  g.setAttribute('iRoot', new T.InstancedBufferAttribute(root, 3))
  g.setAttribute('iComb', new T.InstancedBufferAttribute(comb, 3))
  g.setAttribute('iPar', new T.InstancedBufferAttribute(par, 4))
  g.instanceCount = n

  const uHeight = { value: 1 }
  const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, transparent: true, depthWrite: false, side: T.DoubleSide })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uShave: skin.uShave, uHair: skin.uHair, uHeight })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 iRoot; attribute vec3 iComb; attribute vec4 iPar;
uniform float uHeight; uniform vec4 uShave;
varying vec3 vHair; // side in half-widths, share of the length, tone
varying float vThin;`,
      )
      .replace(
        '#include <begin_vertex>',
        `float hairT = position.y;
vec3 transformed = iRoot + iPar.x * (iComb * hairT + normal * iPar.w * hairT * (1.6 - 0.9 * hairT));
vec3 hairTan = iComb + normal * iPar.w * (1.6 - 1.8 * hairT);
vHair = vec3(position.x, hairT, iPar.z);`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
{
  vec3 along = (modelViewMatrix * vec4(hairTan, 0.0)).xyz;
  vec3 across = normalize(cross(along, mvPosition.xyz) + 1e-6);
  float pixel = -mvPosition.z * 2.0 / (projectionMatrix[1][1] * uHeight);
  float w = iPar.y * (1.0 - 0.75 * hairT);
  float drawn = max(w, 1.3 * pixel);
  vThin = w / drawn;
  bool shaved = uShave.w > 0.0 && distance(iRoot, uShave.xyz) < uShave.w + 3.0 * (iPar.z - 0.5);
  mvPosition.xyz += across * position.x * (shaved ? 0.0 : 0.5 * drawn);
  if (shaved) mvPosition = modelViewMatrix * vec4(iRoot, 1.0);
}
gl_Position = projectionMatrix * mvPosition;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHair; varying float vThin; uniform vec3 uHair;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb = uHair * mix(0.7, 1.7, vHair.z) * mix(0.8, 1.35, vHair.y);
diffuseColor.a = min(1.0, vThin * 1.15) * (1.0 - 0.55 * vHair.x * vHair.x) * (1.0 - smoothstep(0.6, 1.0, vHair.y) * 0.7);`,
      )
      // The sky-blue sheen of the room at grazing angles does not belong on a matt hair.
      .replace('#include <opaque_fragment>', 'outgoingLight -= totalSpecular * 0.8;\n#include <opaque_fragment>')
      // A ribbon seen from behind is still the same hair.
      .replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace(/faceDirection/g, '1.0').replace('float 1.0 =', 'float faceDirection ='))
  }
  m.customProgramCacheKey = () => 'hair-strand-b3b'
  const mesh = new T.Mesh(g, m)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  mesh.receiveShadow = true
  mesh.raycast = () => {}
  const size = new T.Vector2()
  mesh.onBeforeRender = (renderer) => {
    uHeight.value = renderer.getDrawingBufferSize(size).y
  }
  return { mesh, triangles: n * TRIANGLES_PER_STRAND }
}

/** Points on the head where `density(mask, position)` hairs per mm² grow, with the interpolated normal and mask. */
export function scatter(head: T.BufferGeometry, channel: 0 | 1, seed: number, density: (mask: number, p: T.Vector3) => number) {
  const rnd = random(seed)
  const idx = head.index!.array
  const pos = head.getAttribute('position'),
    nor = head.getAttribute('normal')
  const mask = head.getAttribute('maskA').array as Uint8Array
  const out: { p: T.Vector3; n: T.Vector3; mask: number }[] = []
  const v = [0, 1, 2].map(() => new T.Vector3()),
    nn = [0, 1, 2].map(() => new T.Vector3())
  const e = new T.Vector3(),
    f = new T.Vector3()
  for (let i = 0; i < idx.length; i += 3) {
    const m = [0, 1, 2].map((k) => mask[idx[i + k] * 4 + channel] / 255)
    if (m[0] + m[1] + m[2] < 0.05) continue
    for (let k = 0; k < 3; k++) {
      v[k].fromBufferAttribute(pos, idx[i + k])
      nn[k].fromBufferAttribute(nor, idx[i + k])
    }
    const area = e.subVectors(v[1], v[0]).cross(f.subVectors(v[2], v[0])).length() / 2
    // Rejection against the densest hair used anywhere (3 per mm²) keeps the gradient smooth inside a triangle.
    const tries = Math.floor(area * 3 + rnd())
    for (let k = 0; k < tries; k++) {
      let a = rnd(),
        b = rnd()
      if (a + b > 1) ((a = 1 - a), (b = 1 - b))
      const c = 1 - a - b
      const q = m[0] * c + m[1] * a + m[2] * b
      const p = new T.Vector3().addScaledVector(v[0], c).addScaledVector(v[1], a).addScaledVector(v[2], b)
      if (rnd() * 3 > density(q, p)) continue
      out.push({ p, n: new T.Vector3().addScaledVector(nn[0], c).addScaledVector(nn[1], a).addScaledVector(nn[2], b).normalize(), mask: q })
    }
  }
  return { points: out, rnd }
}
