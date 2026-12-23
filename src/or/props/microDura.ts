import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, createBrushedMetalTexture, makePropHandle } from './utils'

export interface DuraScissorsOptions {
  /** 0 = closed blades, 1 = open blades for cruciate dural incision (video ~47 s). */
  openRatio?: number
}

export interface DuraForcepsOptions {
  /** 0 = relaxed/open, 1 = pinched closed grasping the dura mater. */
  pinchRatio?: number
}

const SCISSORS_SPEC: PropSpec = {
  id: 'micro-dura-scissors',
  name: { en: 'Bayonet Micro-Dura Scissors (180 mm)', uz: 'Bayonet mikro-dura qaychisi (180 mm)' },
  dimensionsMm: {
    totalLength: 180,
    bladeLength: 16,
    bayonetOffset: 14,
  },
  sources: [
    {
      title: 'Carey et al. (2000), Neurosurgery — Modified Malis Bayonet Forceps Aids Application of the Cyberonics Vagus Nerve Stimulator Electrode: Technical Note',
      url: 'https://doi.org/10.1097/00006123-200010000-00042',
    },
  ],
}

const FORCEPS_SPEC: PropSpec = {
  id: 'micro-dura-forceps',
  name: { en: 'Gerald Bayonet Dura Forceps (180 mm)', uz: 'Gerald bayonet dura pinseti (180 mm)' },
  dimensionsMm: {
    totalLength: 180,
    tipWidth: 1.0,
    bayonetOffset: 14,
  },
  sources: SCISSORS_SPEC.sources,
}

/**
 * Procedural 180 mm spring-handled bayonet micro-dura scissors (Yasargil / Rhoton style)
 * for delicate cruciate dural opening without injuring the arachnoid/cortex (video ~47 s).
 *
 * Local frame (mm, matches `src/or/tools/models.ts` convention):
 * - Origin `(0, 0, 0)`: cutting blade tips.
 * - `+Y`: curved micro-blades, pivot (+18 mm), bayonet shaft, flat spring handle (+180 mm).
 */
export function createDuraScissors(opts: DuraScissorsOptions = {}): PropHandle {
  const open = T.MathUtils.clamp(opts.openRatio ?? 0.35, 0, 1)

  const root = new T.Group()
  root.name = 'prop-micro-dura-scissors'

  const brushed = createBrushedMetalTexture(108)
  const steel = MAT.steel(brushed)
  const gold = MAT.goldAccent()

  const pivotY = 17
  const bladeAngle = open * 0.24

  // 1. Pivot screw & delicate overlapping micro-blades (0..18 mm)
  addMesh(root, new T.CylinderGeometry(2.1, 2.1, 3.2, 14), gold, [0, pivotY, 0], [Math.PI / 2, 0, 0])

  for (const side of [-1, 1] as const) {
    const blade = new T.Group()
    blade.position.set(0, pivotY, side * 0.45)
    blade.rotation.z = side * bladeAngle
    root.add(blade)

    // Gently curved micro-scissors blade (17 mm long, tapered to a fine probe-safe tip)
    const bShape = new T.Shape()
    bShape.moveTo(0, 0)
    bShape.lineTo(side * 1.6, -2)
    bShape.quadraticCurveTo(side * 1.4, -10, side * 0.25, -17)
    bShape.lineTo(-side * 0.25, -17)
    bShape.quadraticCurveTo(-side * 0.1, -9, -side * 0.9, 0)
    bShape.closePath()
    const bGeo = new T.ExtrudeGeometry(bShape, { depth: 0.75, bevelEnabled: false, curveSegments: 14 })
    bGeo.translate(0, 0, -0.375)
    addMesh(blade, bGeo, steel)
  }

  // 2. Slim bayonet working shaft (Y = 17..92 mm, steps 14 mm along -Z at Y = 72..90 mm)
  const shaftCurve = new T.CatmullRomCurve3([new T.Vector3(0, 17, 0), new T.Vector3(0, 56, 0), new T.Vector3(0, 74, -2), new T.Vector3(0, 90, -14)])
  addMesh(root, new T.TubeGeometry(shaftCurve, 24, 1.85, 12, false), steel)

  // 3. Flat spring-action micro-surgical handles (Y = 90..180 mm, Z = -14 mm)
  const spread = T.MathUtils.lerp(4.5, 9.5, open)
  for (const side of [-1, 1] as const) {
    const handleCurve = new T.CatmullRomCurve3([
      new T.Vector3(side * 1.4, 90, -14),
      new T.Vector3(side * spread, 128, -14),
      new T.Vector3(side * (spread * 0.88), 156, -14),
      new T.Vector3(side * 1.2, 180, -14),
    ])
    addMesh(root, new T.TubeGeometry(handleCurve, 24, 2.2, 12, false), steel)

    // Circular grip bosses seated directly along the spring handle (Z = -14 mm)
    for (let i = 0; i < 4; i++) {
      addMesh(root, new T.CylinderGeometry(1.4, 1.4, 4.8, 12), gold, [side * (spread * 0.94), 118 + i * 9, -14], [0, 0, Math.PI / 2])
    }
  }

  // Rear leaf-spring tail weld (Z = -14 mm)
  addMesh(root, new RoundedBoxGeometry(5.8, 9, 5.4, 1, 1.0), steel, [0, 179, -14])

  return makePropHandle(root, SCISSORS_SPEC)
}

/**
 * Procedural 180 mm Gerald bayonet micro-toothed forceps for tenting and elevating
 * the dura mater during opening and suturing (video ~47–55 s).
 *
 * Local frame (mm, matches `src/or/tools/models.ts` convention):
 * - Origin `(0, 0, 0)`: forceps tip contact point.
 * - `+Y`: fine prongs, bayonet step (-Z offset 14 mm), fenestrated handle (+180 mm).
 */
export function createDuraForceps(opts: DuraForcepsOptions = {}): PropHandle {
  const pinch = T.MathUtils.clamp(opts.pinchRatio ?? 0.3, 0, 1)

  const root = new T.Group()
  root.name = 'prop-micro-dura-forceps'

  const brushed = createBrushedMetalTexture(109)
  const steel = MAT.steel(brushed)

  const tipGap = T.MathUtils.lerp(2.8, 0.35, pinch)

  for (const side of [-1, 1] as const) {
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(side * tipGap, 0, 0),
      new T.Vector3(side * (tipGap + 1.4), 24, 0),
      new T.Vector3(side * (tipGap + 3.2), 64, 0),
      new T.Vector3(side * (tipGap + 4.4), 84, -14),
      new T.Vector3(side * (tipGap + 5.8), 124, -14),
      new T.Vector3(side * (tipGap + 3.4), 158, -14),
      new T.Vector3(side * 1.4, 180, -14),
    ])
    addMesh(root, new T.TubeGeometry(curve, 32, 1.65, 12, false), steel)

    // Delicate 1×2 micro-tooth at the tip for atraumatic dural grasping
    addMesh(root, new T.ConeGeometry(0.45, 1.1, 8), steel, [side * (tipGap - 0.35), 0.4, 0], [0, 0, side * Math.PI * 0.5])
  }

  // Rear welded spring heel (Z = -14 mm)
  addMesh(root, new RoundedBoxGeometry(5.2, 10, 4.6, 1, 1.0), steel, [0, 178, -14])

  return makePropHandle(root, FORCEPS_SPEC)
}
