import * as T from 'three'

/**
 * Biological tissue presets for real-time wet-surface and subsurface shading (RL-A A-5 / AG-23).
 *
 * Design invariants (AI.md section 2):
 *  - `clearcoat` is strictly 0 everywhere: Three.js's clearcoat pass ignores `clippingPlanes`.
 *    Instead, a dual-lobe Schlick-Fresnel wet specular film is evaluated inside `onBeforeCompile`
 *    strictly AFTER `#include <clipping_planes_fragment>`.
 *  - `material.clippingPlanes` is passed once at construction and never reassigned.
 *  - Micro-relief uses UV-free 3D object-space procedural noise + Mikkelsen screen-space bump
 *    derivatives so atlas meshes without UVs still show organic micro-texture.
 */
export type WetTissuePreset = 'cortex' | 'pia' | 'vessel' | 'dura' | 'skin' | 'fascia'

export interface WetTissueConfig {
  /** Base sRGB albedo hex. */
  color: string
  /** Underlying tissue roughness (0..1). */
  roughness: number
  /** Fluid film coverage (0 = dry, 1 = fully glistening). */
  wetness: number
  /** Roughness of the liquid-film specular lobe (smaller = sharper highlights). */
  wetRoughness: number
  /** Refractive index of the surface film / tissue (water/CSF ≈ 1.34, collagen ≈ 1.38, skin ≈ 1.40). */
  ior: number
  /** Warm hemoglobin / tissue subsurface scatter tint. */
  sssColor: string
  /** Subsurface wrap + translucency intensity (0..1). */
  sssStrength: number
  /** Diffuse wrap factor (0..1) softening the light terminator. */
  sssWrap: number
  /** 3D procedural micro-relief frequency in object-space units (mm^-1 for MNI meshes). */
  microScale: number
  /** Normal perturbation amplitude (0..0.35). */
  microStrength: number
  /** Grazing-angle ambient moisture sheen multiplier. */
  fresnelRim: number
  /** Subtle arterial/CSF shimmer amplitude driven by `uTime`. */
  pulseAmp: number
  /** Environment reflection intensity. */
  envMapIntensity: number
  /** Optional translucency (used by `pia` membrane). */
  transparent?: boolean
  opacity?: number
  depthWrite?: boolean
  side?: T.Side
}

export const WET_TISSUE_PRESETS: Record<WetTissuePreset, WetTissueConfig> = {
  // Cortical grey matter beneath a thin CSF/pial fluid film (Yaroslavsky 2002; Jacques 2013).
  cortex: {
    color: '#a8746b',
    roughness: 0.34,
    wetness: 0.88,
    wetRoughness: 0.055,
    ior: 1.34,
    sssColor: '#d4402c',
    sssStrength: 0.42,
    sssWrap: 0.55,
    microScale: 0.35,
    microStrength: 0.045,
    fresnelRim: 0.55,
    pulseAmp: 0.12,
    envMapIntensity: 0.55,
  },
  // Pia mater: ultra-thin glistening translucent membrane hugging the cortex.
  pia: {
    color: '#e2d2cc',
    roughness: 0.08,
    wetness: 0.98,
    wetRoughness: 0.035,
    ior: 1.34,
    sssColor: '#e88878',
    sssStrength: 0.28,
    sssWrap: 0.65,
    microScale: 0.5,
    microStrength: 0.015,
    fresnelRim: 0.95,
    pulseAmp: 0.18,
    envMapIntensity: 0.85,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: T.FrontSide,
  },
  // Pial/cortical blood vessel (arterial default; pass `vesselKind: 'vein'` for venous blue-purple).
  vessel: {
    color: '#8c1615',
    roughness: 0.22,
    wetness: 0.95,
    wetRoughness: 0.045,
    ior: 1.36,
    sssColor: '#e82a1a',
    sssStrength: 0.48,
    sssWrap: 0.5,
    microScale: 0.4,
    microStrength: 0.025,
    fresnelRim: 0.65,
    pulseAmp: 0.22,
    envMapIntensity: 0.65,
  },
  // Dura mater: dense pearly-ivory collagenous membrane with fibrous micro-relief.
  dura: {
    color: '#c2b6a4',
    roughness: 0.44,
    wetness: 0.48,
    wetRoughness: 0.11,
    ior: 1.38,
    sssColor: '#d9ad8c',
    sssStrength: 0.24,
    sssWrap: 0.42,
    microScale: 0.3,
    microStrength: 0.065,
    fresnelRim: 0.35,
    pulseAmp: 0.04,
    envMapIntensity: 0.45,
  },
  // Human scalp/facial skin: strong dermal SSS (Bashkatov 2005), low surface wetness.
  skin: {
    color: '#c99176',
    roughness: 0.48,
    wetness: 0.22,
    wetRoughness: 0.16,
    ior: 1.4,
    sssColor: '#d95035',
    sssStrength: 0.5,
    sssWrap: 0.65,
    microScale: 0.55,
    microStrength: 0.032,
    fresnelRim: 0.2,
    pulseAmp: 0.0,
    envMapIntensity: 0.35,
  },
  // Underside of a scalp flap: temporal fascia, galea and muscle, moist but not flooded.
  fascia: {
    color: '#b5746a',
    roughness: 0.36,
    wetness: 0.6,
    wetRoughness: 0.1,
    ior: 1.38,
    sssColor: '#c8402c',
    sssStrength: 0.2,
    sssWrap: 0.45,
    microScale: 0.45,
    microStrength: 0.05,
    fresnelRim: 0.1,
    pulseAmp: 0,
    envMapIntensity: 0.45,
  },
}

/** The one switch of all wet materials (`setWetTissue`): a shared uniform, so no program is rebuilt when it is turned. */
const uWetOn = { value: 1 }
export const setWetTissue = (on: boolean) => void (uWetOn.value = on ? 1 : 0)
export const wetTissueOn = () => uWetOn.value > 0.5

/** How many times a material has been patched, see `customProgramCacheKey` below. */
const patches = new WeakMap<T.Material, number>()

const VEIN_OVERRIDE: Partial<WetTissueConfig> = {
  color: '#2f2e66',
  sssColor: '#66327a',
  sssStrength: 0.35,
  pulseAmp: 0.06,
}

/** Live uniforms attached to `material.userData.wetUniforms` for animation and physiological controls. */
export interface WetTissueUniforms {
  uWetness: { value: number }
  uWetRoughness: { value: number }
  uWetF0: { value: number }
  uSssColor: { value: T.Color }
  uSssStrength: { value: number }
  uSssWrap: { value: number }
  uMicroScale: { value: number }
  uMicroStrength: { value: number }
  uFresnelRim: { value: number }
  uPulseAmp: { value: number }
  uTime: { value: number }
  /** Physiological perfusion shift in [-1, 1]: -1 ischemic/pale, 0 baseline, +1 hyperemic. */
  uPerfusion: { value: number }
}

export interface WetTissueOptions extends Partial<WetTissueConfig> {
  /** Shared scene clipping planes array (passed straight to Three.js, never reassigned). */
  clippingPlanes?: T.Plane[]
  /** Convenience variant for the `vessel` preset. */
  vesselKind?: 'artery' | 'vein'
  /** Optional scale multiplier for `microScale` when demoing on unit-radius geometry instead of mm meshes. */
  microScaleMultiplier?: number
  /** Initial perfusion offset in [-1, 1] (default 0). */
  perfusion?: number
  /**
   * Take the micro-relief from the `uv` attribute times this many mm instead of `position`: for sheets whose vertices are moved on the CPU (a folding
   * flap), where the position is not a rest position and the relief would swim.
   */
  restFromUvMm?: number
}

export interface WetTissueMaterial extends T.MeshPhysicalMaterial {
  userData: {
    wetPreset: WetTissuePreset
    wetUniforms: WetTissueUniforms
    [key: string]: unknown
  }
}

function schlickF0(ior: number): number {
  const r = (ior - 1) / (ior + 1)
  return r * r
}

const WET_COMMON_GLSL = /* glsl */ `
varying vec3 vWetObjPos;
varying vec3 vWetBasisX;
varying vec3 vWetBasisY;
varying vec3 vWetBasisZ;
uniform float uWetOn;
uniform float uWetness;
uniform float uWetRoughness;
uniform float uWetF0;
uniform vec3 uSssColor;
uniform float uSssStrength;
uniform float uSssWrap;
uniform float uMicroScale;
uniform float uMicroStrength;
uniform float uFresnelRim;
uniform float uPulseAmp;
uniform float uTime;
uniform float uPerfusion;

float wetHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float wetNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = wetHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = wetHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = wetHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = wetHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = wetHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = wetHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = wetHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = wetHash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

float wetFbm(vec3 p) {
  float v = 0.68 * wetNoise3(p);
  v += 0.32 * wetNoise3(p * 2.07 + vec3(7.1, 13.7, 3.9));
  return v;
}

vec3 wetGrad3(vec3 p) {
  const float e = 0.08;
  float c = wetFbm(p);
  return vec3(
    wetFbm(p + vec3(e, 0.0, 0.0)) - c,
    wetFbm(p + vec3(0.0, e, 0.0)) - c,
    wetFbm(p + vec3(0.0, 0.0, e)) - c
  ) / e;
}

void wetEvalLight(
  vec3 L,
  vec3 lightCol,
  vec3 N,
  vec3 V,
  float wetExp,
  float wetNorm,
  float wetF0,
  float pulseMod,
  inout vec3 accSss,
  inout vec3 accSpec
) {
  float NdotL = dot(N, L);
  // Terminator-focused wrapped diffuse + backlit view-dependent translucency.
  float wrap = max(0.0, (NdotL + uSssWrap) / (1.0 + uSssWrap));
  float terminator = wrap * (1.0 - max(0.0, NdotL));
  vec3 Hsss = normalize(L + N * 0.45);
  float backTrans = pow(clamp(dot(V, -Hsss), 0.0, 1.0), 3.0);
  accSss += lightCol * uSssColor * uSssStrength * (0.42 * terminator + 0.28 * backTrans);

  // Dual-lobe liquid film specular (sharp Blinn-Phong lobe * Schlick Fresnel).
  if (NdotL > 0.0 && uWetness > 0.001) {
    vec3 H = normalize(L + V);
    float NdotH = max(0.0, dot(N, H));
    float VdotH = max(0.0, dot(V, H));
    float F = wetF0 + (1.0 - wetF0) * pow(1.0 - VdotH, 5.0);
    float spec = pow(NdotH, wetExp) * wetNorm * (0.35 + 1.6 * F) * NdotL;
    accSpec += lightCol * spec * uWetness * pulseMod;
  }
}
`

const WET_COLOR_GLSL = /* glsl */ `
#include <color_fragment>
if (uWetOn > 0.5) {
  // Subtle organic mottling and wet-film internal-reflection darkening (Jensen 1999).
  float wetMottle = wetFbm(vWetObjPos * (uMicroScale * 0.35));
  diffuseColor.rgb *= mix(0.92, 1.06, wetMottle);
  diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(1e-4)), vec3(1.0 + uWetness * 0.22));
  // Physiological perfusion shift: ischemia (-1) desaturates/pales, hyperemia (+1) deepens oxyhemoglobin red.
  float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  vec3 pale = mix(diffuseColor.rgb, vec3(luma) * vec3(1.02, 0.98, 0.96), 0.55);
  vec3 hyper = diffuseColor.rgb * vec3(1.25, 0.80, 0.76);
  diffuseColor.rgb = uPerfusion < 0.0
    ? mix(diffuseColor.rgb, pale, clamp(-uPerfusion, 0.0, 1.0))
    : mix(diffuseColor.rgb, hyper, clamp(uPerfusion, 0.0, 1.0));
}
`

const WET_NORMAL_GLSL = /* glsl */ `
#include <normal_fragment_maps>
if (uWetOn > 0.5 && uMicroStrength > 0.001) {
  // UV-free smooth 3D rest/object-space gradient transformed into view-space tangent plane.
  // Evaluating in rest-space prevents texture swimming on moving/folding flaps while avoiding 2x2 dFdx blockiness.
  vec3 og = wetGrad3(vWetObjPos * uMicroScale);
  vec3 vg = vWetBasisX * og.x + vWetBasisY * og.y + vWetBasisZ * og.z;
  vec3 tangGrad = vg - normal * dot(vg, normal);
  normal = normalize(normal - tangGrad * uMicroStrength);
}
`

const WET_LIGHTS_END_GLSL = /* glsl */ `
#include <lights_fragment_end>
if (uWetOn > 0.5) {
  vec3 wetN = normalize(normal);
  vec3 wetV = normalize(vViewPosition);
  vec3 wetGeomPos = -vViewPosition;
  float r = clamp(uWetRoughness, 0.03, 0.6);
  float wetExp = max(2.0, 2.0 / (r * r) - 2.0);
  float wetNorm = (wetExp + 8.0) / (8.0 * 3.14159265) * 0.22;
  float pulseMod = 1.0 + uPulseAmp * sin(uTime * 6.8 + vWetObjPos.y * 0.08);
  vec3 accSss = vec3(0.0);
  vec3 accSpec = vec3(0.0);
  float wetTotalVis = 0.0;
  float wetShadowVis = 0.0;
  float wetSh = 1.0;
  float wetLum = 0.0;
  IncidentLight wetDirect;

  #if NUM_DIR_LIGHTS > 0
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow wetDirShadow;
    #endif
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      getDirectionalLightInfo(directionalLights[i], wetDirect);
      wetSh = 1.0;
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
        wetDirShadow = directionalLightShadows[i];
        wetSh = (wetDirect.visible && receiveShadow)
          ? getShadow(directionalShadowMap[i], wetDirShadow.shadowMapSize, wetDirShadow.shadowIntensity, wetDirShadow.shadowBias, wetDirShadow.shadowRadius, vDirectionalShadowCoord[i])
          : 1.0;
      #endif
      wetLum = dot(wetDirect.color, vec3(0.299, 0.587, 0.114));
      wetTotalVis += wetLum;
      wetShadowVis += wetLum * wetSh;
      if (wetDirect.visible && wetSh > 0.001) {
        wetEvalLight(
          wetDirect.direction,
          wetDirect.color * wetSh,
          wetN, wetV, wetExp, wetNorm, uWetF0, pulseMod, accSss, accSpec
        );
      }
    }
    #pragma unroll_loop_end
  #endif

  #if NUM_SPOT_LIGHTS > 0
    #if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
      SpotLightShadow wetSpotShadow;
    #endif
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
      getSpotLightInfo(spotLights[i], wetGeomPos, wetDirect);
      wetSh = 1.0;
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
        wetSpotShadow = spotLightShadows[i];
        wetSh = (wetDirect.visible && receiveShadow)
          ? getShadow(spotShadowMap[i], wetSpotShadow.shadowMapSize, wetSpotShadow.shadowIntensity, wetSpotShadow.shadowBias, wetSpotShadow.shadowRadius, vSpotLightCoord[i])
          : 1.0;
      #endif
      wetLum = dot(wetDirect.color, vec3(0.299, 0.587, 0.114));
      wetTotalVis += wetLum;
      wetShadowVis += wetLum * wetSh;
      if (wetDirect.visible && wetSh > 0.001) {
        wetEvalLight(
          wetDirect.direction,
          wetDirect.color * wetSh,
          wetN, wetV, wetExp, wetNorm, uWetF0, pulseMod, accSss, accSpec
        );
      }
    }
    #pragma unroll_loop_end
  #endif

  #if NUM_POINT_LIGHTS > 0
    #if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
      PointLightShadow wetPointShadow;
    #endif
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      getPointLightInfo(pointLights[i], wetGeomPos, wetDirect);
      wetSh = 1.0;
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS ) && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
        wetPointShadow = pointLightShadows[i];
        wetSh = (wetDirect.visible && receiveShadow)
          ? getPointShadow(pointShadowMap[i], wetPointShadow.shadowMapSize, wetPointShadow.shadowIntensity, wetPointShadow.shadowBias, wetPointShadow.shadowRadius, vPointShadowCoord[i], wetPointShadow.shadowCameraNear, wetPointShadow.shadowCameraFar)
          : 1.0;
      #endif
      wetLum = dot(wetDirect.color, vec3(0.299, 0.587, 0.114));
      wetTotalVis += wetLum;
      wetShadowVis += wetLum * wetSh;
      if (wetDirect.visible && wetSh > 0.001) {
        wetEvalLight(
          wetDirect.direction,
          wetDirect.color * wetSh,
          wetN, wetV, wetExp, wetNorm, uWetF0, pulseMod, accSss, accSpec
        );
      }
    }
    #pragma unroll_loop_end
  #endif

  // Grazing-angle moisture Fresnel rim attenuated in shadowed cavities (e.g. inside burr holes).
  float shadowRimMask = wetTotalVis > 1e-4 ? mix(0.08, 1.0, clamp(wetShadowVis / wetTotalVis, 0.0, 1.0)) : 1.0;
  float NdotV = clamp(dot(wetN, wetV), 0.0, 1.0);
  float rimF = uWetF0 + (1.0 - uWetF0) * pow(1.0 - NdotV, 4.0);
  vec3 wetRim = vec3(0.88, 0.93, 1.0) * rimF * uFresnelRim * uWetness * shadowRimMask * (0.35 + 0.65 * clamp(wetN.y * 0.5 + 0.5, 0.0, 1.0));

  // Scattered light has passed through the tissue: it takes the local colour, so painted vessels keep their contrast (dura).
  reflectedLight.directDiffuse += accSss * mix(vec3(1.0), diffuseColor.rgb * 2.0, 0.85);
  reflectedLight.directSpecular += accSpec;
  reflectedLight.indirectSpecular += wetRim;
}
`

function resolveConfig(preset: WetTissuePreset, opts: WetTissueOptions = {}): WetTissueConfig {
  const base = WET_TISSUE_PRESETS[preset]
  const variant = preset === 'vessel' && opts.vesselKind === 'vein' ? VEIN_OVERRIDE : {}
  const merged: WetTissueConfig = { ...base, ...variant, ...opts }
  if (opts.microScaleMultiplier !== undefined) {
    merged.microScale = merged.microScale * opts.microScaleMultiplier
  }
  return merged
}

/**
 * Patches an existing Three.js physical or standard material with wet-tissue shading via `onBeforeCompile`.
 * Chains cleanly with any prior `onBeforeCompile` / `customProgramCacheKey` (e.g. `headLayers.ts` slotPatch).
 * Does NOT touch `material.clippingPlanes` and forces `clearcoat = 0` on physical materials.
 */
export function patchWetTissueMaterial<M extends T.MeshStandardMaterial>(
  material: M,
  preset: WetTissuePreset,
  opts: WetTissueOptions = {},
): M & { userData: { wetPreset: WetTissuePreset; wetUniforms: WetTissueUniforms; [key: string]: unknown } } {
  const cfg = resolveConfig(preset, opts)
  if ('clearcoat' in material) {
    ;(material as unknown as T.MeshPhysicalMaterial).clearcoat = 0
  }

  const uniforms: WetTissueUniforms = {
    uWetness: { value: cfg.wetness },
    uWetRoughness: { value: cfg.wetRoughness },
    uWetF0: { value: schlickF0(cfg.ior) },
    uSssColor: { value: new T.Color(cfg.sssColor) },
    uSssStrength: { value: cfg.sssStrength },
    uSssWrap: { value: cfg.sssWrap },
    uMicroScale: { value: cfg.microScale },
    uMicroStrength: { value: cfg.microStrength },
    uFresnelRim: { value: cfg.fresnelRim },
    uPulseAmp: { value: cfg.pulseAmp },
    uTime: { value: 0 },
    uPerfusion: { value: opts.perfusion ?? 0 },
  }

  const rest = opts.restFromUvMm ? `vec3(uv * ${opts.restFromUvMm.toFixed(1)}, 0.0)` : 'position'
  const prevCompile = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms, { uWetOn })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetObjPos;\nvarying vec3 vWetBasisX;\nvarying vec3 vWetBasisY;\nvarying vec3 vWetBasisZ;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvWetObjPos = ${rest};\nvWetBasisX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));\nvWetBasisY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));\nvWetBasisZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${WET_COMMON_GLSL}`)
      .replace('#include <color_fragment>', WET_COLOR_GLSL)
      .replace('#include <normal_fragment_maps>', WET_NORMAL_GLSL)
      .replace('#include <lights_fragment_end>', WET_LIGHTS_END_GLSL)
  }

  const prevKey = material.customProgramCacheKey?.bind(material)
  // Presets differ only in uniforms, so they share a program. The count: a material patched again (it outlived a visit to the operating room) would
  // otherwise get its old program back, bound to the old uniform objects.
  const n = (patches.get(material) ?? 0) + 1
  patches.set(material, n)
  const tag = `wet${n}:${opts.restFromUvMm ?? 0}`
  material.customProgramCacheKey = () => (prevKey ? `${prevKey()}|${tag}` : tag)
  material.userData.wetPreset = preset
  material.userData.wetUniforms = uniforms
  material.needsUpdate = true
  return material as M & { userData: { wetPreset: WetTissuePreset; wetUniforms: WetTissueUniforms; [key: string]: unknown } }
}

/**
 * Builds a ready-to-use `MeshPhysicalMaterial` configured for a biological tissue preset.
 * `clearcoat` is strictly 0 and `clippingPlanes` is passed directly without ever being reassigned.
 */
export function createWetTissueMaterial(preset: WetTissuePreset, opts: WetTissueOptions = {}): WetTissueMaterial {
  const cfg = resolveConfig(preset, opts)
  const mat = new T.MeshPhysicalMaterial({
    color: new T.Color(cfg.color),
    roughness: cfg.roughness,
    metalness: 0,
    ior: cfg.ior,
    specularIntensity: 0.85,
    clearcoat: 0,
    envMapIntensity: cfg.envMapIntensity,
    transparent: cfg.transparent ?? false,
    opacity: cfg.opacity ?? 1,
    depthWrite: cfg.depthWrite ?? !(cfg.transparent ?? false),
    side: cfg.side ?? T.FrontSide,
    ...(opts.clippingPlanes ? { clippingPlanes: opts.clippingPlanes } : {}),
  })
  return patchWetTissueMaterial(mat, preset, opts) as WetTissueMaterial
}

/** Advances the subtle arterial/CSF specular shimmer clock (seconds). */
export function updateWetTissueTime(mat: WetTissueMaterial, timeSec: number): void {
  if (mat.userData.wetUniforms) mat.userData.wetUniforms.uTime.value = timeSec
}

/** Live hydration control (0 = dry tissue, 1 = freshly irrigated). */
export function setWetTissueHydration(mat: WetTissueMaterial, wetness: number): void {
  if (mat.userData.wetUniforms) mat.userData.wetUniforms.uWetness.value = Math.max(0, Math.min(1, wetness))
}

/** Live perfusion control (-1 = ischemic/pale, 0 = normal, +1 = hyperemic). */
export function setWetTissuePerfusion(mat: WetTissueMaterial, perfusion: number): void {
  if (mat.userData.wetUniforms) mat.userData.wetUniforms.uPerfusion.value = Math.max(-1, Math.min(1, perfusion))
}
