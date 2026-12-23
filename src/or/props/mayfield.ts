import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, createBrushedMetalTexture, makePropHandle } from './utils'

export interface MayfieldOptions {
  /** Distance between single-pin tip and double-pin plane in mm (adult typical: 155–185 mm). */
  openingMm?: number
  /** Clamping pressure shown on the torque screw gauge (20, 40, 60, or 80 lbs). */
  torqueLbs?: 20 | 40 | 60 | 80
  /** Rocker arm swivel angle around the X axis in radians (default 0). */
  rockerTiltRad?: number
}

const SPEC: PropSpec = {
  id: 'mayfield-clamp',
  name: { en: 'Mayfield 3-Pin Skull Clamp', uz: 'Mayfield 3-shtiftli bosh qisqichi' },
  dimensionsMm: {
    openingDefault: 170,
    clampDepth: 135,
    rockerPinSpan: 52,
    pinLength: 32,
    pinDiameter: 5.5,
    starburstDiameter: 38,
    totalHeight: 265,
  },
  sources: [
    {
      title: 'Rhea et al. (1986), J Neurosurg — Intraoperative cervical spine stabilization using the halo ring and the Mayfield three-pin skull clamp',
      url: 'https://doi.org/10.3171/jns.1986.64.1.0157',
    },
    {
      title: 'Mohcine et al. (2015), Pan Afr Med J — Depressed skull fracture secondary to the Mayfield three-pin skull clamp',
      url: 'https://doi.org/10.11604/pamj.2015.20.262.6492',
    },
  ],
}

/**
 * Builds a single adult reusable stainless-steel skull pin (32 mm long, 5.5 mm shaft, 60° conical tip).
 * Local frame: tip at (0,0,0), shaft extends along +X.
 */
function buildSkullPin(steel: T.Material, dark: T.Material): T.Group {
  const g = new T.Group()
  g.name = 'skull-pin'
  // 60-degree conical tip: radius 2.75 mm -> height = 2.75 / tan(30°) ≈ 4.76 mm
  const tipH = 4.8
  const tip = addMesh(g, new T.ConeGeometry(2.75, tipH, 16), steel, [tipH / 2, 0, 0], [0, 0, Math.PI / 2])
  tip.name = 'pin-tip'
  // Smooth sterile shoulder + shaft (22 mm)
  addMesh(g, new T.CylinderGeometry(2.75, 2.75, 22, 16), steel, [tipH + 11, 0, 0], [0, 0, Math.PI / 2])
  // Retaining O-ring groove + rear seating flange (5.2 mm)
  addMesh(g, new T.TorusGeometry(2.85, 0.45, 8, 16), dark, [tipH + 22, 0, 0], [0, Math.PI / 2, 0])
  addMesh(g, new T.CylinderGeometry(4.2, 4.2, 5.2, 16), steel, [tipH + 24.6, 0, 0], [0, 0, Math.PI / 2])
  return g
}

/**
 * Builds a toothed starburst locking rosette (characteristic of Mayfield A1059 / A2000 adapters).
 * Local axis: +Z.
 */
function buildStarburst(aluminum: T.Material, dark: T.Material, radius = 19, thickness = 14): T.Group {
  const g = new T.Group()
  g.name = 'starburst-joint'
  addMesh(g, new T.CylinderGeometry(radius, radius, thickness, 28), aluminum, [0, 0, 0], [Math.PI / 2, 0, 0])
  // Radial serration teeth on the outer face
  const teeth = 24
  const toothGeo = new T.BoxGeometry(1.4, radius * 0.72, 2.2)
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2
    const m = addMesh(g, toothGeo, aluminum, [Math.cos(a) * radius * 0.55, Math.sin(a) * radius * 0.55, thickness / 2 + 0.6], [0, 0, a - Math.PI / 2])
    m.castShadow = false
  }
  // Centre locking T-knob
  addMesh(g, new T.CylinderGeometry(8.5, 9.5, 16, 18), dark, [0, 0, thickness / 2 + 8], [Math.PI / 2, 0, 0])
  addMesh(g, new RoundedBoxGeometry(36, 9, 10, 2, 3), dark, [0, 0, thickness / 2 + 16])
  return g
}

/**
 * Procedural Mayfield 3-pin neurosurgical skull clamp (Integra A1059 geometry).
 *
 * Local coordinate frame (in mm):
 * - Origin `(0, 0, 0)`: centre of the skull fixation plane between the single pin (+X) and rocker-arm pins (-X).
 * - `+X`: single-pin side with calibrated torque screw (20/40/60/80 lb).
 * - `-X`: dual-pin 360° rocker arm side (52 mm pin spacing along Z).
 * - `-Y`: ratcheting base bar, starburst connector, and table swivel post.
 */
export function createMayfieldClamp(opts: MayfieldOptions = {}): PropHandle {
  const opening = T.MathUtils.clamp(opts.openingMm ?? 170, 115, 220)
  const torqueLbs = opts.torqueLbs ?? 60
  const rockerTilt = opts.rockerTiltRad ?? 0

  const root = new T.Group()
  root.name = 'prop-mayfield-clamp'

  const brushed = createBrushedMetalTexture(101)
  const aluminum = MAT.aluminum(brushed)
  const steel = MAT.steel(brushed)
  const dark = MAT.darkAnodized()
  const gold = MAT.goldAccent()
  const gaugeRed = new T.MeshStandardMaterial({ color: '#c9382b', metalness: 0.15, roughness: 0.45 })

  const half = opening / 2
  const dropY = -135
  const armXRight = half + 46
  const armXLeft = -(half + 42)

  // 1. Bottom sliding ratcheting base bar (two telescoping halves)
  const baseWidth = armXRight - armXLeft + 24
  const baseMidX = (armXRight + armXLeft) / 2
  addMesh(root, new RoundedBoxGeometry(baseWidth * 0.56, 22, 26, 2, 4), aluminum, [armXRight - baseWidth * 0.25, dropY, 0])
  addMesh(root, new RoundedBoxGeometry(baseWidth * 0.52, 16, 18, 2, 3), steel, [armXLeft + baseWidth * 0.24, dropY, 0])

  // Ratchet teeth along the sliding bar
  const ratchetGeo = new T.BoxGeometry(2.2, 2.5, 16)
  for (let x = armXLeft + 20; x < baseMidX + 12; x += 6) {
    addMesh(root, ratchetGeo, steel, [x, dropY + 9, 0])
  }
  // Quick-release plunger latch at the centre junction
  addMesh(root, new RoundedBoxGeometry(26, 28, 30, 2, 4), aluminum, [baseMidX + 8, dropY, 0])
  addMesh(root, new T.CylinderGeometry(7.5, 7.5, 14, 16), dark, [baseMidX + 8, dropY - 17, 0])

  // 2. Right upright C-arm (single-pin side, +X)
  const rightArmH = Math.abs(dropY) + 18
  addMesh(root, new RoundedBoxGeometry(22, rightArmH, 24, 2, 5), aluminum, [armXRight, dropY / 2 + 5, 0])
  // Rounded corner gusset
  addMesh(root, new T.CylinderGeometry(14, 14, 24, 16), aluminum, [armXRight - 4, dropY + 4, 0], [Math.PI / 2, 0, 0])
  // Single-pin torque housing boss at Y = 0
  addMesh(root, new T.CylinderGeometry(16, 16, 30, 20), aluminum, [armXRight, 0, 0], [0, 0, Math.PI / 2])

  // Torque screw assembly (+X extending outward, pin pointing inward along -X)
  const singlePin = buildSkullPin(steel, dark)
  singlePin.position.set(half, 0, 0)
  root.add(singlePin)

  // Threaded torque shaft & graduated pressure gauge rings (20, 40, 60, 80 lbs)
  const shaftLen = 68
  addMesh(root, new T.CylinderGeometry(6.8, 6.8, shaftLen, 16), steel, [armXRight + shaftLen / 2, 0, 0], [0, 0, Math.PI / 2])
  const ringCount = torqueLbs / 20
  for (let i = 1; i <= 4; i++) {
    const mat = i <= ringCount ? (i === 4 ? gaugeRed : gold) : dark
    addMesh(root, new T.TorusGeometry(7.1, 0.65, 8, 18), mat, [armXRight + 14 + i * 6.5, 0, 0], [0, Math.PI / 2, 0])
  }
  // Knurled torque knob at the outer end
  const knobX = armXRight + shaftLen + 10
  addMesh(root, new T.CylinderGeometry(16.5, 15.5, 22, 24), dark, [knobX, 0, 0], [0, 0, Math.PI / 2])
  const ribGeo = new T.BoxGeometry(19, 2.2, 2.2)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    addMesh(root, ribGeo, dark, [knobX, Math.cos(a) * 16.2, Math.sin(a) * 16.2], [a, 0, 0])
  }

  // 3. Left upright C-arm (double-pin rocker arm side, -X)
  addMesh(root, new RoundedBoxGeometry(22, rightArmH, 24, 2, 5), aluminum, [armXLeft, dropY / 2 + 5, 0])
  addMesh(root, new T.CylinderGeometry(14, 14, 24, 16), aluminum, [armXLeft + 4, dropY + 4, 0], [Math.PI / 2, 0, 0])
  // Rocker-arm swivel boss & 60° index lock knob
  addMesh(root, new T.CylinderGeometry(15, 15, 26, 20), aluminum, [armXLeft, 0, 0], [0, 0, Math.PI / 2])
  addMesh(root, new T.CylinderGeometry(11, 11, 16, 18), dark, [armXLeft - 18, 0, 0], [0, 0, Math.PI / 2])
  addMesh(root, new RoundedBoxGeometry(8, 28, 9, 2, 2), dark, [armXLeft - 25, 0, 0])

  // 360° pivoting rocker arm holding two pins (52 mm spacing along Z)
  const rocker = new T.Group()
  rocker.name = 'rocker-arm'
  rocker.position.set(armXLeft + 18, 0, 0)
  rocker.rotation.x = rockerTilt
  root.add(rocker)

  // Rocker yoke bar (72 mm long along Z, 18 mm tall, 14 mm thick)
  addMesh(rocker, new RoundedBoxGeometry(14, 18, 72, 2, 4), aluminum, [0, 0, 0])
  // Two pin receptacles + two skull pins pointing toward +X
  for (const sz of [-26, 26]) {
    addMesh(rocker, new T.CylinderGeometry(7.5, 7.5, 16, 16), aluminum, [6, 0, sz], [0, 0, Math.PI / 2])
    const p = buildSkullPin(steel, dark)
    p.rotation.y = Math.PI // tip faces +X
    p.position.set(half + armXLeft + 18 - (half + armXLeft + 18) + (Math.abs(armXLeft) - half - 18) + 32, 0, sz)
    // Exact placement: tip sits at local x = -(armXLeft + 18) - half = half - (armXLeft + 18) -> simplifies to:
    // world X of tip = -half => local X of tip = -half - (armXLeft + 18) = 42 - 18 = 24 mm
    p.position.set(-half - (armXLeft + 18), 0, sz)
    rocker.add(p)
  }

  // 4. Lower starburst joint & table mounting swivel adapter
  const sb = buildStarburst(aluminum, dark, 19, 14)
  sb.position.set(baseMidX, dropY - 26, 0)
  root.add(sb)

  // Short coupling post + swivel adapter flange to OR table base unit
  addMesh(root, new T.CylinderGeometry(11, 11, 56, 18), steel, [baseMidX, dropY - 62, 0])
  addMesh(root, new RoundedBoxGeometry(44, 24, 38, 2, 5), aluminum, [baseMidX, dropY - 96, 0])
  addMesh(root, new T.CylinderGeometry(8.5, 8.5, 28, 16), steel, [baseMidX, dropY - 118, 0])

  return makePropHandle(root, SPEC)
}
