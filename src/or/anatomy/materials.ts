import * as T from 'three'
import type { LayerKind } from './shells'

/**
 * Dura: opaque, slightly glossy, off-white. Its opening is made by the operative field (`operativeField.ts`): the global shell is cut
 * away over the field's footprint by the mask and replaced there by the field's own dura. `material.clippingPlanes` is the scene's
 * shared array and is never reassigned.
 */
export function duraMaterial(planes: T.Plane[]): T.MeshStandardMaterial {
  return new T.MeshStandardMaterial({ color: 0xd9d0c0, roughness: 0.5, metalness: 0, side: T.FrontSide, clippingPlanes: planes })
}

/** Arachnoid: a thin, faintly milky film that lets the cortex show through. */
export function arachnoidMaterial(planes: T.Plane[]): T.MeshPhysicalMaterial {
  return new T.MeshPhysicalMaterial({
    color: 0xe8edf0,
    roughness: 0.22,
    metalness: 0,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: T.FrontSide,
    clippingPlanes: planes,
    clearcoat: 0,
  })
}

/**
 * CSF: clear water over the cortex. Nearly invisible face-on, bright and glassy at grazing angles (Fresnel), with a slow
 * pulsation of the sheen (`uTime` ~ arterial pulse; the real flow is A-6). No refraction pass: a transmissive material would cost a
 * second scene render, the budget is ≤ 6 ms for all layers.
 */
export function csfMaterial(planes: T.Plane[], time: { value: number }): T.MeshPhysicalMaterial {
  const m = new T.MeshPhysicalMaterial({
    color: 0xbfe2ea,
    roughness: 0.03,
    metalness: 0,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: T.FrontSide,
    clippingPlanes: planes,
    clearcoat: 0,
    ior: 1.34,
    specularIntensity: 1,
  })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <opaque_fragment>',
      `float fr = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
float pulse = 0.5 + 0.5 * sin(uTime * 7.5);
gl_FragColor = vec4(outgoingLight + vec3(0.05, 0.08, 0.1) * fr * (0.8 + 0.4 * pulse), diffuseColor.a * (0.7 + 2.2 * fr));`,
    )
  }
  m.customProgramCacheKey = () => 'csf-fresnel'
  return m
}

export const LAYER_ORDER: Record<LayerKind, number> = { dura: 2, arachnoid: 5, csf: 6 }
