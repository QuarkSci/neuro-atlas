import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, createBrushedMetalTexture, makePropHandle } from './utils'

export interface BipolarOptions {
  /** 0 = relaxed/open (tips ~6 mm apart), 1 = pinched closed for micro-coagulation. */
  pinchRatio?: number
  /** Insulation colour (classic Malis/neurosurgical blue `#145da0`). */
  insulationColor?: string
}

const SPEC: PropSpec = {
  id: 'bayonet-bipolar-forceps',
  name: { en: 'Neurosurgical Bayonet Bipolar Forceps (200 mm)', uz: 'Neyroxirurgik bayonet bipolyar pinset (200 mm)' },
  dimensionsMm: {
    totalLength: 200,
    tipWidth: 0.7,
    bayonetOffset: 16,
    workingShaftLength: 82,
  },
  sources: [
    {
      title: 'Carey et al. (2000), Neurosurgery — Modified Malis Bayonet Forceps Aids Application of the Cyberonics Vagus Nerve Stimulator Electrode: Technical Note',
      url: 'https://doi.org/10.1097/00006123-200010000-00042',
    },
    {
      title: 'Landolt et al. (1983), J Neurosurg — A new bipolar right-angled coagulation forceps for pituitary surgery',
      url: 'https://doi.org/10.3171/jns.1983.58.4.0614',
    },
  ],
}

/**
 * Procedural 200 mm Malis-style bayonet bipolar coagulation forceps with blue non-stick
 * insulation, gold-alloy 0.7 mm micro-tips, and rear 2-pin electrosurgical cord post.
 *
 * Local frame (mm, matches `src/or/tools/models.ts` convention):
 * - Origin `(0, 0, 0)`: coagulation point between the two micro-tips.
 * - `+Y`: working shaft (0..82 mm), bayonet step (-Z offset 16 mm), insulated grip handle, rear 2-pin plug (+200 mm).
 */
export function createBipolarForceps(opts: BipolarOptions = {}): PropHandle {
  const pinch = T.MathUtils.clamp(opts.pinchRatio ?? 0.35, 0, 1)

  const root = new T.Group()
  root.name = 'prop-bayonet-bipolar'

  const brushed = createBrushedMetalTexture(107)
  const steel = MAT.steel(brushed)
  const goldTip = MAT.goldAccent()
  const blueIns = MAT.medicalBlue(opts.insulationColor ?? '#145da0')
  const dark = MAT.darkAnodized()

  // Tip separation along ±X: 0.8 mm when pinched, 6.2 mm when relaxed
  const tipHalfGap = T.MathUtils.lerp(3.1, 0.4, pinch)

  for (const side of [-1, 1] as const) {
    // 1. Uninsulated non-stick gold-alloy micro-tip (Y = 0..14 mm)
    const tipCurve = new T.CatmullRomCurve3([
      new T.Vector3(side * tipHalfGap, 0, 0),
      new T.Vector3(side * (tipHalfGap + 0.9), 7, 0),
      new T.Vector3(side * (tipHalfGap + 1.8), 14, 0),
    ])
    addMesh(root, new T.TubeGeometry(tipCurve, 12, 0.58, 10, false), goldTip)

    // 2. Insulated tapered bayonet prong (Y = 14..186 mm) with classic 16 mm Z-offset step at Y = 78..96 mm
    const prongCurve = new T.CatmullRomCurve3([
      new T.Vector3(side * (tipHalfGap + 1.8), 14, 0),
      new T.Vector3(side * (tipHalfGap + 3.4), 48, 0),
      new T.Vector3(side * (tipHalfGap + 4.8), 76, 0),
      // Bayonet step drops the handle 16 mm out of the microscope line of sight (-Z)
      new T.Vector3(side * (tipHalfGap + 5.6), 94, -16),
      new T.Vector3(side * (tipHalfGap + 6.4), 132, -16),
      new T.Vector3(side * (tipHalfGap + 4.4), 166, -16),
      new T.Vector3(side * 3.8, 186, -16),
    ])
    addMesh(root, new T.TubeGeometry(prongCurve, 36, 2.0, 12, false), blueIns)

    // Knurled stainless finger-grip pad seated directly on the outer face of the handle (Y = 114..148 mm, Z = -16)
    addMesh(root, new RoundedBoxGeometry(1.6, 32, 5.2, 1, 0.5), steel, [side * (tipHalfGap + 7.4), 130, -16])
  }

  // 3. Insulated rear bridge + 2-pin European/US bipolar electrosurgical connector (Y = 184..200 mm, Z = -16 mm)
  addMesh(root, new RoundedBoxGeometry(13.0, 14, 6.8, 2, 1.6), dark, [0, 188, -16])
  for (const side of [-1, 1] as const) {
    addMesh(root, new T.CylinderGeometry(1.15, 1.15, 9, 12), steel, [side * 3.2, 198, -16])
  }

  return makePropHandle(root, SPEC)
}
