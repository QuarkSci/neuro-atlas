import * as T from 'three'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, makePropHandle } from './utils'

export type PlateVariant = 'dogbone' | 'burr-cover' | 'y-plate'

export interface TitaniumPlateOptions {
  variant?: PlateVariant
  /** Populate every screw hole with a seated Ø 1.5 × 4 mm titanium micro-screw (default true). */
  withScrews?: boolean
  /** Anodized titanium tint (default natural brushed titanium `#c2cbd4`, or subtle gold `#cbb98a`). */
  color?: string
}

const PLATE_SPEC: PropSpec = {
  id: 'titanium-cranial-plate',
  name: { en: 'Titanium Cranial Fixation Plate & Micro-Screws', uz: 'Titan kranial plastinka va mikro-vintlar' },
  dimensionsMm: {
    plateThickness: 0.6,
    dogboneLength: 16,
    dogboneWidth: 5.2,
    burrCoverDiameter: 20,
    screwDiameter: 1.5,
    screwLength: 4.0,
    screwHeadDiameter: 2.6,
  },
  sources: [
    {
      title: 'Khanna et al. (2022), Oper Neurosurg — Dynamic Craniotomy With NuCrani Reversibly Expandable Cranial Bone Flap Fixation Plates: A Technical Report',
      url: 'https://doi.org/10.1227/ons.0000000000000438',
    },
  ],
}

const SCREW_SPEC: PropSpec = {
  id: 'titanium-micro-screw',
  name: { en: 'Titanium Self-Drilling Micro-Screw (1.5 × 4 mm)', uz: 'Titan mikro-vint (1.5 × 4 mm)' },
  dimensionsMm: {
    threadDiameter: 1.5,
    length: 4.0,
    headDiameter: 2.6,
    headHeight: 0.75,
  },
  sources: PLATE_SPEC.sources,
}

/**
 * Builds a single Ø 1.5 × 4.0 mm self-drilling titanium cranial micro-screw.
 * Local frame (mm): head underside at Y = 0, threaded shaft points along -Y (into bone),
 * low-profile cruciform head sits at Y = 0..+0.75 mm.
 */
export function buildMicroScrewGroup(ti: T.Material, darkSlot: T.Material): T.Group {
  const g = new T.Group()
  g.name = 'titanium-micro-screw'

  // Low-profile dome head (Ø 2.6 mm × 0.75 mm)
  const head = addMesh(g, new T.CylinderGeometry(1.28, 1.05, 0.65, 18), ti, [0, 0.32, 0])
  head.name = 'screw-head'
  // Cruciform / cross-drive recess on top of head
  addMesh(g, new T.BoxGeometry(1.5, 0.25, 0.34), darkSlot, [0, 0.6, 0])
  addMesh(g, new T.BoxGeometry(0.34, 0.25, 1.5), darkSlot, [0, 0.6, 0])

  // Core shaft (Ø 1.05 mm × 3.2 mm) + self-drilling conical tip (0.8 mm)
  addMesh(g, new T.CylinderGeometry(0.54, 0.5, 3.2, 14), ti, [0, -1.6, 0])
  addMesh(g, new T.ConeGeometry(0.5, 0.85, 14), ti, [0, -3.6, 0], [Math.PI, 0, 0])

  // Helical thread rings (6 turns, outer Ø 1.5 mm)
  const threadGeo = new T.TorusGeometry(0.64, 0.14, 6, 14)
  for (let i = 0; i < 6; i++) {
    addMesh(g, threadGeo, ti, [0, -0.55 - i * 0.48, 0], [Math.PI / 2 + 0.12, 0, 0])
  }

  return g
}

/** Standalone Ø 1.5 × 4.0 mm titanium cranial micro-screw. */
export function createTitaniumScrew(): PropHandle {
  const root = new T.Group()
  root.name = 'prop-titanium-screw'
  const ti = MAT.titanium('#c6cfd8')
  const dark = MAT.darkAnodized()
  root.add(buildMicroScrewGroup(ti, dark))
  return makePropHandle(root, SCREW_SPEC)
}

/** Creates an extruded flat titanium plate with countersunk screw holes, lying in the XZ plane (Y = 0..0.6 mm). */
function extrudePlate(shape: T.Shape, thickness = 0.6): T.BufferGeometry {
  const geo = new T.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 20,
  })
  // ExtrudeGeometry extrudes along +Z; rotate so the plate lies flat on XZ with thickness along +Y
  geo.rotateX(-Math.PI / 2)
  return geo
}

function addHole(shape: T.Shape, x: number, y: number, r = 0.92) {
  const hole = new T.Path()
  hole.absarc(x, y, r, 0, Math.PI * 2, true)
  shape.holes.push(hole)
}

/** Builds a 2-hole dog-bone cranial osteotomy bridge plate (16 × 5.2 × 0.6 mm). */
function buildDogboneShape(): { shape: T.Shape; holes: [number, number][] } {
  const s = new T.Shape()
  const dx = 5.4
  const rEnd = 2.6
  const wNeck = 1.25
  // Trace smooth dog-bone outline in 2D (mapped to XZ after rotateX(-PI/2))
  s.absarc(dx, 0, rEnd, -Math.PI * 0.72, Math.PI * 0.72, false)
  s.quadraticCurveTo(0, wNeck, -dx + rEnd * Math.cos(Math.PI * 0.28), rEnd * Math.sin(Math.PI * 0.28))
  s.absarc(-dx, 0, rEnd, Math.PI * 0.28, Math.PI * 1.72, false)
  s.quadraticCurveTo(0, -wNeck, dx - rEnd * Math.cos(Math.PI * 0.28), -rEnd * Math.sin(Math.PI * 0.28))

  const holes: [number, number][] = [
    [-dx, 0],
    [dx, 0],
  ]
  for (const [hx, hy] of holes) addHole(s, hx, hy)
  return { shape: s, holes }
}

/** Builds a 4-hole circular burr-hole cover plate (Ø 20 mm × 0.6 mm, with drainage fenestrations). */
function buildBurrCoverShape(): { shape: T.Shape; holes: [number, number][] } {
  const s = new T.Shape()
  const R = 10.0
  s.absarc(0, 0, R, 0, Math.PI * 2, false)

  // Central drainage fenestration + 4 radial slots
  addHole(s, 0, 0, 2.2)
  const holes: [number, number][] = []
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const hx = Math.cos(a) * 7.2
    const hy = Math.sin(a) * 7.2
    holes.push([hx, hy])
    addHole(s, hx, hy, 0.95)

    // Intervening weight-reduction / drainage fenestration
    const fa = (i * Math.PI) / 2
    addHole(s, Math.cos(fa) * 5.6, Math.sin(fa) * 5.6, 1.5)
  }
  return { shape: s, holes }
}

/** Builds a 4-hole Y-shaped cranial fixation plate (18 × 14 × 0.6 mm). */
function buildYPlateShape(): { shape: T.Shape; holes: [number, number][] } {
  const holes: [number, number][] = [
    [-6.5, 0],
    [-0.8, 0],
    [5.8, 4.6],
    [5.8, -4.6],
  ]
  // Build as a convex-blended outline around the Y skeleton
  const s = new T.Shape()
  s.moveTo(-6.5, 2.4)
  s.lineTo(-0.8, 2.2)
  s.lineTo(4.6, 6.8)
  s.absarc(5.8, 4.6, 2.4, Math.PI * 0.65, -Math.PI * 0.45, true)
  s.lineTo(2.4, 0)
  s.lineTo(7.0, -2.5)
  s.absarc(5.8, -4.6, 2.4, Math.PI * 0.45, -Math.PI * 0.65, true)
  s.lineTo(-0.8, -2.2)
  s.lineTo(-6.5, -2.4)
  s.absarc(-6.5, 0, 2.4, -Math.PI / 2, Math.PI / 2, true)

  for (const [hx, hy] of holes) addHole(s, hx, hy)
  return { shape: s, holes }
}

/**
 * Procedural low-profile titanium cranial fixation plate with optional seated micro-screws.
 *
 * Local frame (mm):
 * - Origin `(0, 0, 0)`: centre of the bone-facing underside of the plate.
 * - `+Y`: outward normal away from skull.
 */
export function createTitaniumPlate(opts: TitaniumPlateOptions = {}): PropHandle {
  const variant = opts.variant ?? 'dogbone'
  const withScrews = opts.withScrews ?? true

  const root = new T.Group()
  root.name = `prop-titanium-plate-${variant}`

  const ti = MAT.titanium(opts.color ?? '#c2cbd4')
  const screwTi = MAT.titanium('#d2dbe4')
  const dark = MAT.darkAnodized()

  const { shape, holes } = variant === 'burr-cover' ? buildBurrCoverShape() : variant === 'y-plate' ? buildYPlateShape() : buildDogboneShape()
  addMesh(root, extrudePlate(shape, 0.6), ti, [0, 0, 0])

  if (withScrews) {
    for (const [hx, hy] of holes) {
      const screw = buildMicroScrewGroup(screwTi, dark)
      // Shape Y maps to -Z after rotateX(-PI/2)
      screw.position.set(hx, 0.55, -hy)
      root.add(screw)
    }
  }

  return makePropHandle(root, {
    ...PLATE_SPEC,
    id: `titanium-plate-${variant}`,
  })
}

/**
 * Convenience cranial fixation showcase set: 1 burr-hole cover (Ø 20 mm), 1 dog-bone plate (16 mm),
 * 1 Y-plate, and 2 loose titanium micro-screws (Ø 1.5 × 4 mm).
 */
export function createPlateKit(): PropHandle {
  const root = new T.Group()
  root.name = 'prop-titanium-plate-kit'

  const ti = MAT.titanium('#c2cbd4')
  const screwTi = MAT.titanium('#d2dbe4')
  const goldTi = MAT.titanium('#cbb98a')
  const dark = MAT.darkAnodized()

  // 1. Burr-hole cover at (-14, 0, 0)
  const burr = buildBurrCoverShape()
  const burrGrp = new T.Group()
  burrGrp.position.set(-14, 0, 0)
  addMesh(burrGrp, extrudePlate(burr.shape, 0.6), ti)
  for (const [hx, hy] of burr.holes) {
    const sc = buildMicroScrewGroup(screwTi, dark)
    sc.position.set(hx, 0.55, -hy)
    burrGrp.add(sc)
  }
  root.add(burrGrp)

  // 2. Dog-bone plate at (+12, 0, -7)
  const dog = buildDogboneShape()
  const dogGrp = new T.Group()
  dogGrp.position.set(12, 0, -7)
  addMesh(dogGrp, extrudePlate(dog.shape, 0.6), goldTi)
  for (const [hx, hy] of dog.holes) {
    const sc = buildMicroScrewGroup(screwTi, dark)
    sc.position.set(hx, 0.55, -hy)
    dogGrp.add(sc)
  }
  root.add(dogGrp)

  // 3. Y-plate at (+12, 0, +8)
  const yp = buildYPlateShape()
  const yGrp = new T.Group()
  yGrp.position.set(12, 0, 8)
  addMesh(yGrp, extrudePlate(yp.shape, 0.6), ti)
  for (const [hx, hy] of yp.holes) {
    const sc = buildMicroScrewGroup(screwTi, dark)
    sc.position.set(hx, 0.55, -hy)
    yGrp.add(sc)
  }
  root.add(yGrp)

  // 4. Two loose upright/angled screws for close-up inspection
  const s1 = buildMicroScrewGroup(screwTi, dark)
  s1.position.set(-2, 4.0, 14)
  root.add(s1)

  const s2 = buildMicroScrewGroup(screwTi, dark)
  s2.position.set(4, 1.3, 14)
  s2.rotation.z = Math.PI / 2
  root.add(s2)

  return makePropHandle(root, PLATE_SPEC)
}
