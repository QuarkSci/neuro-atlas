import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, createBrushedMetalTexture, makePropHandle } from './utils'

export interface DrillAttachmentOptions {
  /** Mount the attachment onto a procedural high-speed surgical drill handpiece (default true). */
  withHandpiece?: boolean
}

export interface PerforatorOptions extends DrillAttachmentOptions {
  /** Outer burr-hole diameter in mm: 14 (adult standard, blue ring) or 11 (pediatric/small, green ring). */
  outerDiameterMm?: 14 | 11
}

const PERFORATOR_SPEC: PropSpec = {
  id: 'cranial-perforator',
  name: { en: 'Auto-Stop Cranial Perforator (14/11 mm)', uz: 'Avtomatik toʻxtovchi kranial perforator (14/11 mm)' },
  dimensionsMm: {
    outerCutDiameter: 14,
    innerPilotDiameter: 11,
    attachmentLength: 78,
    handpieceLength: 135,
    totalLengthWithHandpiece: 213,
  },
  sources: [
    {
      title: 'Houten et al. (2021), Cureus — Dural Tear During Thoracic Laminectomy Using Craniotome With Footplate Attachment',
      url: 'https://doi.org/10.7759/cureus.14893',
    },
    {
      title: 'Moningi (2018), CRC Press — Cranial burr hole',
      url: 'https://doi.org/10.1201/9781315166742-41',
    },
  ],
}

const CRANIOTOME_SPEC: PropSpec = {
  id: 'craniotome',
  name: { en: 'Craniotome Attachment with Dura Footplate', uz: 'Dura himoya oyoqchali kraniotom uchligi' },
  dimensionsMm: {
    footplateLength: 13,
    footplateThickness: 2.2,
    routerBurrDiameter: 2.0,
    routerCutLength: 11,
    attachmentLength: 72,
    handpieceLength: 135,
    totalLengthWithHandpiece: 207,
  },
  sources: [
    {
      title: 'Houten et al. (2021), Cureus — Dural Tear During Thoracic Laminectomy Using Craniotome With Footplate Attachment',
      url: 'https://doi.org/10.7759/cureus.14893',
    },
  ],
}

/**
 * Reusable high-speed neurosurgical drill handpiece (Midas Rex / Anspach style).
 * Local frame: chuck interface at Y = 0, body extends along +Y to +135 mm.
 */
function buildHandpieceGroup(steel: T.Material, dark: T.Material, gold: T.Material): T.Group {
  const g = new T.Group()
  g.name = 'drill-handpiece'

  // Quick-lock stainless collet collar (0..18 mm)
  addMesh(g, new T.CylinderGeometry(8.5, 7.2, 18, 24), steel, [0, 9, 0])
  addMesh(g, new T.TorusGeometry(8.7, 0.7, 8, 24), gold, [0, 16, 0], [Math.PI / 2, 0, 0])

  // Tapered ergonomic dark-anodized grip barrel (18..116 mm, Ø 22–25 mm)
  addMesh(g, new T.CylinderGeometry(11.8, 9.2, 24, 24), dark, [0, 30, 0])
  addMesh(g, new T.CylinderGeometry(12.4, 11.8, 56, 24), dark, [0, 70, 0])
  addMesh(g, new T.CylinderGeometry(10.5, 12.4, 18, 24), dark, [0, 107, 0])

  // Grip flutes / machined anti-slip rings
  for (let i = 0; i < 6; i++) {
    addMesh(g, new T.TorusGeometry(12.3, 0.55, 8, 24), steel, [0, 48 + i * 7.5, 0], [Math.PI / 2, 0, 0])
  }

  // Rear pneumatic/electric hose strain relief & swivel coupling (116..135 mm)
  addMesh(g, new T.CylinderGeometry(7.2, 9.5, 14, 20), steel, [0, 123, 0])
  addMesh(g, new T.CylinderGeometry(5.5, 6.2, 12, 16), dark, [0, 134, 0])

  return g
}

/**
 * Procedural auto-stop cranial perforator (Codman 14/11 mm architecture).
 *
 * Local frame (mm, matches `src/or/tools/models.ts` convention):
 * - Origin `(0, 0, 0)`: cutting tip of the inner pilot drill.
 * - `+Y`: shank & automatic clutch housing (and optional drill handpiece).
 */
export function createPerforator(opts: PerforatorOptions = {}): PropHandle {
  const outerDia = opts.outerDiameterMm ?? 14
  const innerDia = outerDia === 14 ? 11 : 7
  const withHandpiece = opts.withHandpiece ?? true

  const root = new T.Group()
  root.name = 'prop-cranial-perforator'

  const brushed = createBrushedMetalTexture(104)
  const steel = MAT.steel(brushed)
  const dark = MAT.darkAnodized()
  const gold = MAT.goldAccent()
  const codeRing = MAT.medicalBlue(outerDia === 14 ? '#1565c0' : '#1f8a5b')

  const rIn = innerDia / 2
  const rOut = outerDia / 2

  // 1. Inner pilot bit (0..6.5 mm): disengages automatically once inner skull table is breached
  addMesh(root, new T.CylinderGeometry(rIn, rIn * 0.45, 5.5, 18), steel, [0, 2.75, 0])
  // Three radial cutting flutes on inner pilot
  const fluteGeo = new T.BoxGeometry(1.4, 5.5, rIn * 1.9)
  for (let i = 0; i < 3; i++) {
    addMesh(root, fluteGeo, steel, [0, 3.0, 0], [0, (i * Math.PI) / 3, 0])
  }

  // 2. Stepped outer cutting crown (5.5..19 mm, Ø 14 mm)
  addMesh(root, new T.CylinderGeometry(rOut, rOut * 0.94, 13.5, 24), steel, [0, 12.25, 0])
  // Helical chip-evacuation ribs around the outer crown
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    const rib = addMesh(root, new T.BoxGeometry(1.5, 13.0, 2.2), dark, [Math.cos(a) * (rOut - 0.6), 12.2, Math.sin(a) * (rOut - 0.6)], [0, -a, 0.28])
    rib.castShadow = false
  }

  // 3. Automatic disengagement clutch housing (19..56 mm)
  addMesh(root, new T.CylinderGeometry(rOut * 0.86, rOut * 0.98, 6, 22), steel, [0, 22, 0])
  addMesh(root, new T.CylinderGeometry(6.8, 6.8, 30, 20), steel, [0, 40, 0])
  // Colour-coded size identification ring (blue = 14 mm adult)
  addMesh(root, new T.CylinderGeometry(7.2, 7.2, 5.5, 20), codeRing, [0, 36, 0])

  // 4. Hudson / high-speed drive shank (56..78 mm)
  addMesh(root, new T.CylinderGeometry(4.2, 4.2, 22, 16), steel, [0, 67, 0])

  if (withHandpiece) {
    const hp = buildHandpieceGroup(steel, dark, gold)
    hp.position.set(0, 78, 0)
    root.add(hp)
  }

  return makePropHandle(root, {
    ...PERFORATOR_SPEC,
    dimensionsMm: {
      ...PERFORATOR_SPEC.dimensionsMm,
      outerCutDiameter: outerDia,
      innerPilotDiameter: innerDia,
    },
  })
}

/**
 * Procedural neurosurgical craniotome attachment with curved dura-protecting footplate
 * and Ø 2.0 mm spiral routing burr.
 *
 * Local frame (mm, matches `src/or/tools/models.ts` convention):
 * - Origin `(0, 0, 0)`: underside of the protective footplate (glides over the dura mater).
 * - `+Z`: forward direction of bone cutting (footplate toe points toward `+Z`).
 * - `+Y`: guard post, sleeve, and optional high-speed handpiece.
 */
export function createCraniotome(opts: DrillAttachmentOptions = {}): PropHandle {
  const withHandpiece = opts.withHandpiece ?? true

  const root = new T.Group()
  root.name = 'prop-craniotome'

  const brushed = createBrushedMetalTexture(105)
  const steel = MAT.steel(brushed)
  const dark = MAT.darkAnodized()
  const gold = MAT.goldAccent()

  // 1. Protective dura footplate (curved shoe at Y = 0..2.2 mm, extending forward to +Z = 10 mm)
  const footCurve = new T.CatmullRomCurve3([new T.Vector3(0, 1.4, -3.5), new T.Vector3(0, 1.1, 2.5), new T.Vector3(0, 1.4, 7.5), new T.Vector3(0, 2.6, 10.5)])
  const foot = addMesh(root, new T.TubeGeometry(footCurve, 18, 1.35, 12, false), steel)
  foot.scale.set(1.85, 0.78, 1) // flattened protective ski (~5 mm wide × 2.1 mm thick)
  foot.name = 'dura-footplate'

  // Blunt rounded ski tip so it slides cleanly in the epidural plane
  const toe = addMesh(root, new T.SphereGeometry(1.35, 12, 10), steel, [0, 2.6, 10.5])
  toe.scale.set(1.85, 0.78, 1.1)

  // 2. Rear footplate guard strut rising behind the cutting burr (at Z = -3.8 mm, Y = 1..20 mm)
  addMesh(root, new RoundedBoxGeometry(3.4, 18, 2.6, 1, 0.6), steel, [0, 10.2, -3.8])

  // 3. Spiral routing burr (Ø 2.0 mm, cutting length 11 mm, sits just in front of the guard strut)
  const burrY0 = 2.4
  const burrLen = 12.5
  addMesh(root, new T.CylinderGeometry(1.0, 0.95, burrLen, 14), steel, [0, burrY0 + burrLen / 2, 0.4])
  // Spiral flute rings along the router burr
  for (let i = 0; i < 6; i++) {
    addMesh(root, new T.TorusGeometry(1.05, 0.22, 6, 12), dark, [0, burrY0 + 1.4 + i * 1.85, 0.4], [Math.PI / 2 + 0.3, 0, 0])
  }

  // 4. Angled/tapered craniotome attachment sleeve (Y = 17..72 mm)
  addMesh(root, new T.CylinderGeometry(5.8, 4.6, 14, 20), steel, [0, 24, -1.2])
  addMesh(root, new T.CylinderGeometry(7.0, 5.8, 36, 22), steel, [0, 49, -0.4])
  // Swivel orientation lock ring (gold accent)
  addMesh(root, new T.CylinderGeometry(7.6, 7.6, 5, 22), gold, [0, 68, 0])

  if (withHandpiece) {
    const hp = buildHandpieceGroup(steel, dark, gold)
    hp.position.set(0, 72, 0)
    root.add(hp)
  }

  return makePropHandle(root, CRANIOTOME_SPEC)
}
