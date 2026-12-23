import * as T from 'three'

/**
 * Skin of the patient's head (RL-B B-2): a MeshPhysicalMaterial (clearcoat 0, project rule) patched in `onBeforeCompile`, everything
 * procedural in object space (the head lives in scene millimetres), so there is no texture to download:
 *  - albedo: base tone with low-frequency mottling, redness (cheeks, nose, ears), venous blue under the eyes and at the temples, lips,
 *    beard shadow with stubble dots, eyebrows as strands, short hair with a shaved surgical field (`uShave`), the closed-lid lash line;
 *  - normal: pores (≈0.5 mm), fine skin grain and forehead / crow's-feet lines as a bump through screen-space derivatives, faded with
 *    distance so it never aliases;
 *  - roughness: oily T-zone (forehead, nose, chin) glossier, hair duller;
 *  - light: wrap lighting tinted red at the terminator (a cheap subsurface look), baked ambient occlusion on indirect light and part of
 *    the direct light (ear, nostrils, the inner canthus, the lid line).
 * The chain stays open: HeadLayers adds its slot test after this patch (`onBeforeCompile` chaining, `#include <clipping_planes_fragment>`
 * is kept), and the material is never replaced afterwards.
 */
export interface SkinUniforms {
  /** Shaved field: centre (scene mm) and radius, mm; radius 0 = no shaving. */
  uShave: { value: T.Vector4 }
  uHair: { value: T.Color }
  /** 1 = the whole head is shaved for the operation. */
  uShaved: { value: number }
  /** 1 = full skin detail; the ghost layer turns it down. */
  uDetail: { value: number }
}

const NOISE = /* glsl */ `
float nhash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(nhash(i), nhash(i + vec3(1,0,0)), f.x), mix(nhash(i + vec3(0,1,0)), nhash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(nhash(i + vec3(0,0,1)), nhash(i + vec3(1,0,1)), f.x), mix(nhash(i + vec3(0,1,1)), nhash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3(vec3 p){ return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 7.1) + 0.2 * vnoise(p * 4.07 + 3.3); }
// Cellular-ish pores: distance to a jittered lattice point (one cell + neighbours along the dominant axes).
float pores(vec3 p){ vec3 i = floor(p); vec3 f = fract(p); float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z)); vec3 o = vec3(nhash(i + g), nhash(i + g + 11.3), nhash(i + g + 27.1));
    d = min(d, length(g + o - f)); }
  return d; }
`

export function skinMaterial(): { material: T.MeshPhysicalMaterial; uniforms: SkinUniforms } {
  const material = new T.MeshPhysicalMaterial({
    color: new T.Color('#c99c87'),
    roughness: 0.52,
    metalness: 0,
    clearcoat: 0,
    sheen: 0.22,
    sheenColor: new T.Color('#ffd9c8'),
    sheenRoughness: 0.55,
    specularIntensity: 0.55,
    specularColor: new T.Color('#ffffff'),
    ior: 1.4,
    side: T.FrontSide,
  })
  const uniforms: SkinUniforms = {
    uShave: { value: new T.Vector4(0, 0, 0, 0) },
    uHair: { value: new T.Color('#2a1c13') },
    uShaved: { value: 0 },
    uDetail: { value: 1 },
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 maskA;\nattribute vec4 maskB;\nvarying vec4 vMaskA;\nvarying vec4 vMaskB;\nvarying vec3 vSkinPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMaskA = maskA;\nvMaskB = maskB;\nvSkinPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vMaskA; varying vec4 vMaskB; varying vec3 vSkinPos;
uniform vec4 uShave; uniform vec3 uHair; uniform float uDetail; uniform float uShaved;
float skinAO; float skinHair; float skinOil;
${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 p = vSkinPos;
  float hairD = vMaskA.r, brow = vMaskA.g, lips = vMaskA.b; skinOil = vMaskA.a;
  float red = vMaskB.r, beard = vMaskB.g, lash = vMaskB.b; skinAO = vMaskB.a;
  float far = clamp(length(fwidth(p)) * 1.2, 0.0, 1.0); // > 1 mm per pixel: detail fades
  vec3 c = diffuseColor.rgb;
  // Low-frequency mottling (melanin / haemoglobin), never flat.
  float m = fbm3(p * 0.045);
  c *= mix(vec3(0.92, 0.94, 0.96), vec3(1.07, 1.03, 1.0), smoothstep(0.25, 0.75, m));
  // Blotches and freckle-like speckle at two smaller scales.
  float m2 = fbm3(p * 0.17 + 9.0);
  c = mix(c, c * vec3(1.04, 0.90, 0.88), smoothstep(0.55, 0.75, m2) * 0.5);
  c *= 1.0 - 0.14 * smoothstep(0.68, 0.82, vnoise(p * 0.75 + 4.0)) * (1.0 - far);
  c = mix(c, c * vec3(1.06, 0.84, 0.82), red * 0.55 + (fbm3(p * 0.11 + 5.0) - 0.5) * 0.12);
  // Venous blue under the eyes: the thin lower-lid skin (just below the lash line).
  float under = smoothstep(0.0, 1.0, lash) * 0.0;
  c = mix(c, c * vec3(0.86, 0.84, 0.95), under);
  // Lips: the skin's own tone, redder and deeper (vermilion has no pigment of its own), with fine vertical creases.
  float crease = vnoise(vec3(p.x * 2.4, p.y * 0.3, p.z * 0.3));
  vec3 lipCol = c * vec3(0.86, 0.60, 0.58) * (0.90 + 0.14 * crease);
  c = mix(c, lipCol, smoothstep(0.0, 1.0, lips) * 0.85);
  // Beard shadow (shaved this morning): blue-grey tone plus stubble dots.
  float dots = smoothstep(0.55, 0.8, vnoise(p * 2.2)) * (1.0 - far);
  c = mix(c, c * vec3(0.80, 0.82, 0.86), beard * (0.45 + 0.35 * dots));
  // Hair: short (≈ 4 mm), irregular hairline that thins out over the skin (the single hairs there are in strands.ts); the shaved field
  // shows only stubble.
  float hl = hairD + (fbm3(p * 0.22) - 0.5) * 0.24 * (1.0 - smoothstep(0.9, 1.0, hairD));
  float hair = smoothstep(0.38, 1.0, hl);
  float sh = uShaved > 0.5 ? 1.0 : uShave.w > 0.0 ? 1.0 - smoothstep(uShave.w - 5.0, uShave.w + 3.0, distance(p, uShave.xyz)) : 0.0;
  float strands = vnoise(p * vec3(2.4, 1.1, 2.4)) * 0.6 + vnoise(p * 4.7) * 0.4;
  vec3 hairCol = uHair * (0.75 + 0.6 * strands);
  float cover = hair * (1.0 - sh) * (0.82 + 0.18 * strands);
  float stub = hair * sh * smoothstep(0.5, 0.75, vnoise(p * 2.6)) * (1.0 - far);
  // Clipped and shaved this morning: a faint grey-blue shade with pin-point stubble.
  c = mix(c, c * vec3(0.84, 0.87, 0.91), hair * sh * 0.5);
  c = mix(c, uHair, stub * 0.22);
  c = mix(c, hairCol, cover);
  // Eyebrows: strands along the brow, sparse at its ends.
  float bs = vnoise(vec3(p.x * 0.45, p.y * 2.2, p.z * 2.2)) * 0.65 + vnoise(p * 2.1) * 0.35;
  c = mix(c, c * vec3(0.62, 0.58, 0.56), smoothstep(0.1, 1.0, brow) * (0.3 + 0.2 * bs)); // the hairs themselves are in hair.ts
  // Closed eyes: the lash line.
  c = mix(c, mix(c * 0.35, uHair, 0.5), smoothstep(0.7, 1.0, lash) * (0.55 + 0.35 * vnoise(vec3(p.x * 3.2, p.y * 0.4, p.z * 0.4))));
  skinHair = max(cover, brow * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, c, uDetail);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, mix(0.56, 0.36, skinOil) + (vnoise(vSkinPos * 0.6) - 0.5) * 0.08, uDetail);
roughnessFactor = mix(roughnessFactor, 0.78, skinHair * uDetail);
roughnessFactor = mix(roughnessFactor, 0.40, vMaskA.b * uDetail);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec3 p = vSkinPos;
  float far = clamp(length(fwidth(p)) * 1.6, 0.0, 1.0);
  float h = 0.0;
  // Pores (≈0.45 mm cells) and grain; wrinkles where skin folds (forehead lines, crow's feet); hair texture.
  float pr = pores(p * 2.2);
  h += (1.0 - smoothstep(0.0, 0.42, pr)) * -0.55 * (1.0 - skinHair);
  h += (vnoise(p * 5.0) - 0.5) * 0.35;
  float forehead = smoothstep(0.35, 0.9, skinOil) * (1.0 - skinHair);
  h += sin(p.y * 1.35 + fbm3(p * 0.08) * 6.0) * 0.45 * forehead * smoothstep(-0.5, 0.6, fbm3(p * 0.05 + 2.0));
  h += (vnoise(p * vec3(1.2, 6.0, 1.2)) - 0.5) * 1.2 * skinHair;
  h += (vnoise(vec3(p.x * 2.4, p.y * 0.3, p.z * 0.3)) - 0.5) * 2.2 * vMaskA.b; // lip creases
  h *= (1.0 - far) * uDetail * 0.12;
  vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, normal), r2 = cross(normal, dpdx);
  float det = dot(dpdx, r1) * faceDirection;
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  normal = normalize(abs(det) * normal - grad);
}`,
      )
      .replace(
        '#include <lights_physical_pars_fragment>',
        T.ShaderChunk.lights_physical_pars_fragment.replace(
          'vec3 irradiance = dotNL * directLight.color;',
          `vec3 irradiance = dotNL * directLight.color;
  // Skin: light scatters under the surface past the terminator, reddened (wrap lighting), and cavities keep some of their darkness.
  float wNL = saturate((dot(geometryNormal, directLight.direction) + 0.5) / 1.5);
  reflectedLight.directDiffuse += max(wNL * wNL - dotNL, 0.0) * vec3(0.95, 0.38, 0.26) * 0.75 * directLight.color * BRDF_Lambert(material.diffuseColor);
  irradiance *= mix(0.55, 1.0, skinAO);`,
        ),
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
reflectedLight.indirectDiffuse *= mix(1.0, skinAO * skinAO, uDetail);
reflectedLight.indirectSpecular *= mix(1.0, skinAO, uDetail);`,
      )
  }
  const key = material.customProgramCacheKey.bind(material)
  material.customProgramCacheKey = () => key() + '|skin-b3d'
  return { material, uniforms }
}
