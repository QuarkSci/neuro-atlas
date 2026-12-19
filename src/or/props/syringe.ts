import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, makePropHandle } from './utils'

export interface SyringeOptions {
  /** Fluid fill / plunger extension ratio (0 = empty/depressed, 1 = 10 mL full, default 0.7). */
  plungerRatio?: number
}

const SPEC: PropSpec = {
  id: 'anesthetic-syringe-10ml',
  name: { en: '10 mL Luer-Lock Syringe + 25G Needle', uz: '10 mL lokal anestetik shpritsi + 25G igna' },
  dimensionsMm: {
    needleLength: 38,
    needleDiameter: 0.52,
    barrelLength: 82,
    barrelDiameter: 16.4,
    totalLengthFilled: 184,
  },
  sources: [
    {
      title:
        'Murthy et al. (2001), Anesth Analg — Cardiovascular Responses to Scalp Infiltration with Different Concentrations of Epinephrine With or Without Lidocaine During Craniotomy',
      url: 'https://doi.org/10.1097/00000539-200106000-00032',
    },
  ],
}

/**
 * Procedural 10 mL medical Luer-Lock syringe with 25G (38 mm) stainless needle and clear
 * local anesthetic solution (lidocaine + epinephrine scalp infiltration, video ~12 s).
 *
 * Local frame (mm, matches `src/or/tools/models.ts` convention):
 * - Origin `(0, 0, 0)`: bevelled needle tip.
 * - `+Y`: needle shaft (0..38 mm), orange 25G hub (38..52 mm), graduated barrel (52..134 mm), plunger.
 */
export function createSyringe(opts: SyringeOptions = {}): PropHandle {
  const fill = T.MathUtils.clamp(opts.plungerRatio ?? 0.7, 0, 1)

  const root = new T.Group()
  root.name = 'prop-anesthetic-syringe'

  const steel = MAT.steel()
  const hubOrange = new T.MeshStandardMaterial({ color: '#e66c1f', roughness: 0.36, metalness: 0.05 })
  const plungerWhite = new T.MeshStandardMaterial({ color: '#edf2f7', roughness: 0.42, metalness: 0.02 })
  const rubber = new T.MeshStandardMaterial({ color: '#1b1f26', roughness: 0.78, metalness: 0.0 })
  const tickMat = new T.MeshStandardMaterial({ color: '#1c2430', roughness: 0.6 })

  // Strictly obey clearcoat: 0
  const barrelMat = new T.MeshPhysicalMaterial({
    color: '#eef6fc',
    transparent: true,
    opacity: 0.34,
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 0,
    depthWrite: false,
    side: T.DoubleSide,
  })

  const fluidMat = new T.MeshPhysicalMaterial({
    color: '#d9eff8',
    transparent: true,
    opacity: 0.55,
    roughness: 0.12,
    metalness: 0.0,
    clearcoat: 0,
    depthWrite: false,
  })

  // 1. 25G stainless needle (0..38 mm, slightly boosted visual radius 0.42 mm so it reads cleanly)
  addMesh(root, new T.ConeGeometry(0.42, 3.2, 10), steel, [0, 1.6, 0], [Math.PI, 0, 0])
  addMesh(root, new T.CylinderGeometry(0.42, 0.42, 35, 10), steel, [0, 20.5, 0])

  // 2. ISO colour-coded orange 25G Luer-Lock hub (38..54 mm)
  addMesh(root, new T.CylinderGeometry(3.2, 2.2, 11, 16), hubOrange, [0, 43.5, 0])
  addMesh(root, new T.CylinderGeometry(4.6, 4.2, 5, 16), hubOrange, [0, 51, 0])
  // Luer-lock collar
  addMesh(root, new T.CylinderGeometry(5.6, 5.2, 6, 18), plungerWhite, [0, 55, 0])

  // 3. Graduated 10 mL polypropylene barrel (58..140 mm, outer Ø 16.4 mm)
  const barrelY0 = 58
  const barrelLen = 82
  addMesh(root, new T.CylinderGeometry(8.2, 8.2, barrelLen, 28, 1, true), barrelMat, [0, barrelY0 + barrelLen / 2, 0])
  // Barrel shoulder cone
  addMesh(root, new T.CylinderGeometry(8.2, 5.4, 4, 24), barrelMat, [0, barrelY0, 0])
  // Finger flange wings at barrel top (Y = 140 mm)
  addMesh(root, new RoundedBoxGeometry(34, 2.6, 19, 2, 1.0), plungerWhite, [0, barrelY0 + barrelLen, 0])

  // Volume graduation rings (2, 4, 6, 8, 10 mL)
  for (let i = 1; i <= 10; i++) {
    const major = i % 2 === 0
    const y = barrelY0 + 6 + i * 6.4
    addMesh(root, new T.TorusGeometry(8.25, major ? 0.28 : 0.16, 6, 20, major ? Math.PI * 0.65 : Math.PI * 0.35), tickMat, [0, y, 0], [Math.PI / 2, 0, -Math.PI * 0.25])
  }

  // 4. Local anesthetic fluid column + black elastomeric rubber stopper + X-cross plunger rod
  const travel = 64
  const stopperY = barrelY0 + 6 + fill * travel

  if (fill > 0.02) {
    const fluidH = Math.max(1, stopperY - barrelY0 - 4)
    addMesh(root, new T.CylinderGeometry(7.2, 7.2, fluidH, 24), fluidMat, [0, barrelY0 + fluidH / 2, 0])
  }

  // Double-ribbed black rubber piston stopper
  addMesh(root, new T.CylinderGeometry(7.5, 7.5, 7.5, 22), rubber, [0, stopperY, 0])
  addMesh(root, new T.TorusGeometry(7.55, 0.55, 8, 22), rubber, [0, stopperY - 2.4, 0], [Math.PI / 2, 0, 0])
  addMesh(root, new T.TorusGeometry(7.55, 0.55, 8, 22), rubber, [0, stopperY + 2.4, 0], [Math.PI / 2, 0, 0])

  // Cruciform white plunger shaft (78 mm long above stopper)
  const rodLen = 78
  const rodMidY = stopperY + 3.5 + rodLen / 2
  addMesh(root, new T.BoxGeometry(10.5, rodLen, 1.8), plungerWhite, [0, rodMidY, 0])
  addMesh(root, new T.BoxGeometry(1.8, rodLen, 10.5), plungerWhite, [0, rodMidY, 0])

  // Thumb flange disk at the top of the plunger
  addMesh(root, new T.CylinderGeometry(11.5, 11.5, 2.6, 24), plungerWhite, [0, stopperY + 3.5 + rodLen + 1.3, 0])

  return makePropHandle(root, SPEC)
}
