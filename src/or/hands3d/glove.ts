import * as T from 'three'

/**
 * Materials of the operating-room hands.
 *
 * Glove: a cream sterile surgical glove (polyisoprene / latex). Cream, not blue: blue nitrile is an examination glove,
 * a surgical glove is almost always straw-white (some surgeons double-glove, a green indicator pair under it). Semi-matte
 * with a soft sheen, transverse wrinkles over every joint (a bump built from the per-vertex joint-crease data baked by
 * pipeline/tools/surgeon_hand.py), a fine surface grain, and the fingertip a little lighter and warmer where the latex is
 * stretched thin. `uWet` / `uBlood` (0..1) are left for A-6: wet gloss and blood staining.
 * `clearcoat` stays 0 (CLAUDE.md).
 */

export interface FadeCone {
  /** World position of the camera and of the instrument tip: hands are faded inside a cone around this line of sight. */
  cam: T.Vector3
  tip: T.Vector3
  /** Radius (mm) of the clear core and of the soft edge; 0 = off. */
  core: { value: number }
  edge: { value: number }
  min: { value: number }
}

export const fade: FadeCone = { cam: new T.Vector3(), tip: new T.Vector3(), core: { value: 0 }, edge: { value: 1 }, min: { value: 0.16 } }

const PERTURB = /* glsl */ `
vec3 hPerturb(vec3 sp, vec3 sn, vec2 dH, float fd) {
  vec3 sx = dFdx(sp); vec3 sy = dFdy(sp);
  vec3 r1 = cross(sy, sn); vec3 r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * sn - g);
}
float hHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hHash(i), hHash(i + vec3(1,0,0)), f.x), mix(hHash(i + vec3(0,1,0)), hHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hHash(i + vec3(0,0,1)), hHash(i + vec3(1,0,1)), f.x), mix(hHash(i + vec3(0,1,1)), hHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`

const FADE_PARS = /* glsl */ `
varying vec3 vWP;
uniform vec3 uFadeCam; uniform vec3 uFadeTip; uniform float uFadeCore; uniform float uFadeEdge; uniform float uFadeMin;
float fadeAlpha() {
  if (uFadeCore <= 0.0) return 1.0;
  vec3 ax = uFadeTip - uFadeCam; float L = length(ax); ax /= L;
  vec3 d = vWP - uFadeCam; float t = dot(d, ax);
  if (t < 0.0 || t > L + 120.0) return 1.0;
  float r = length(d - ax * t);
  return mix(uFadeMin, 1.0, smoothstep(uFadeCore, uFadeCore + uFadeEdge, r));
}
`

function addFade(shader: { uniforms: Record<string, T.IUniform>; vertexShader: string; fragmentShader: string }) {
  shader.uniforms.uFadeCam = { value: fade.cam }
  shader.uniforms.uFadeTip = { value: fade.tip }
  shader.uniforms.uFadeCore = fade.core
  shader.uniforms.uFadeEdge = fade.edge
  shader.uniforms.uFadeMin = fade.min
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FADE_PARS}`)
}

/** Contact shapes the glove is pushed out of (tapered capsules in the hand frame): the soft pad flattens round the instrument. */
export const MAX_CAPS = 14
export interface GloveUniforms {
  uWet: { value: number }
  uBlood: { value: number }
  uCapA: { value: T.Vector3[] }
  uCapB: { value: T.Vector3[] }
  uCapR: { value: T.Vector2[] }
  uCapN: { value: number }
}

export type GloveMaterial = T.MeshPhysicalMaterial & { userData: { glove: GloveUniforms } }
export function gloveMaterial(): GloveMaterial {
  const m = new T.MeshPhysicalMaterial({
    color: '#efe3cb',
    roughness: 0.44,
    metalness: 0,
    clearcoat: 0,
    sheen: 0.55,
    sheenRoughness: 0.55,
    sheenColor: new T.Color('#f4e9d2'),
    ior: 1.42,
    specularIntensity: 0.6,
  })
  const u: GloveUniforms = {
    uWet: { value: 0 },
    uBlood: { value: 0 },
    uCapA: { value: Array.from({ length: MAX_CAPS }, () => new T.Vector3()) },
    uCapB: { value: Array.from({ length: MAX_CAPS }, () => new T.Vector3()) },
    uCapR: { value: Array.from({ length: MAX_CAPS }, () => new T.Vector2()) },
    uCapN: { value: 0 },
  }
  m.userData.glove = u
  m.onBeforeCompile = (s) => {
    s.uniforms.uWet = u.uWet
    s.uniforms.uBlood = u.uBlood
    s.uniforms.uCapA = u.uCapA
    s.uniforms.uCapB = u.uCapB
    s.uniforms.uCapR = u.uCapR
    s.uniforms.uCapN = u.uCapN
    addFade(s)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 crease; varying vec3 vCrease; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrease = crease; vRest = position;')
      .replace('#include <common>', `#include <common>\nuniform vec3 uCapA[${MAX_CAPS}]; uniform vec3 uCapB[${MAX_CAPS}]; uniform vec2 uCapR[${MAX_CAPS}]; uniform float uCapN;`)
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
        for (int i = 0; i < ${MAX_CAPS}; i++) {
          if (float(i) >= uCapN) break;
          vec3 ab = uCapB[i] - uCapA[i];
          float t = clamp(dot(transformed - uCapA[i], ab) / dot(ab, ab), 0.0, 1.0);
          vec3 c = uCapA[i] + ab * t;
          float r = mix(uCapR[i].x, uCapR[i].y, t) + 0.12;
          vec3 d = transformed - c; float dl = length(d);
          if (dl < r) transformed = c + (dl > 1e-5 ? d / dl : vec3(0.0, 1.0, 0.0)) * r;
        }`,
      )
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCrease; varying vec3 vRest; uniform float uWet; uniform float uBlood;\n${PERTURB}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.80, 0.66), vCrease.z * 0.30);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.10, 0.09), uBlood * 0.8);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.14, uWet);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // Footprint of a pixel on the glove (mm): wrinkles and grain fade out before they alias.
          float fp = length(dFdx(vViewPosition)) + length(dFdy(vViewPosition));
          float wr = 1.0 - smoothstep(0.9, 2.0, fp);
          float gr = 1.0 - smoothstep(0.18, 0.5, fp);
          float h = 0.36 * vCrease.y * (0.55 + 0.45 * cos(vCrease.x * 2.33)) * (0.75 + 0.5 * hNoise(vRest * 0.35)) * wr;
          h += 0.016 * (hNoise(vRest * 2.7) - 0.5) * gr;
          h += 0.008 * (hNoise(vRest * vec3(9.0, 9.0, 1.2)) - 0.5) * gr;
          normal = hPerturb(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)), faceDirection);
        }`,
      )
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= fadeAlpha();')
  }
  m.customProgramCacheKey = () => 'glove-v1'
  return m as GloveMaterial
}

/** Surgical gown sleeve: matte non-woven blue-green fabric with a weave grain. */
export function gownMaterial(): T.MeshStandardMaterial {
  const m = new T.MeshStandardMaterial({ color: '#3f7f99', roughness: 0.88, metalness: 0, side: T.DoubleSide })
  m.onBeforeCompile = (s) => {
    addFade(s)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 gp; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = gp;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${PERTURB}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float fp = length(dFdx(vViewPosition)) + length(dFdy(vViewPosition));
          float gr = 1.0 - smoothstep(0.3, 0.9, fp);
          float h = 0.06 * (hNoise(vRest * 1.7) - 0.5) * gr + 0.04 * sin(vRest.x * 5.0) * sin(vRest.y * 5.0) * gr;
          normal = hPerturb(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)), faceDirection);
        }`,
      )
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= fadeAlpha();')
  }
  m.customProgramCacheKey = () => 'gown-v1'
  return m
}

/**
 * Switch the line-of-sight fade on (microscope view: a ghost of the hands around the axis camera → tip) or off.
 * `needsUpdate` matters: an opaque program forces alpha = 1, so flipping `transparent` alone does nothing.
 */
export function setFade(on: boolean, mats: T.Material[]) {
  fade.core.value = on ? 32 : 0
  fade.edge.value = 55
  for (const m of mats)
    if (m.transparent !== on) {
      m.transparent = on
      m.needsUpdate = true
    }
}
