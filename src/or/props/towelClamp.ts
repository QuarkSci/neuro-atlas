import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, createBrushedMetalTexture, makePropHandle } from './utils'

export interface TowelClampOptions {
  /** 0 = locked closed (tips overlapping), 1 = open for engaging drape or scalp flap. */
  openRatio?: number
}

const SPEC: PropSpec = {
  id: 'towel-clamp',
  name: { en: 'Backhaus Towel Clamp (130 mm)', uz: 'Backhaus sochiq qisqichi (130 mm)' },
  dimensionsMm: {
    totalLength: 130,
    handleRingInnerDiameter: 24,
    jawLength: 34,
    jawCurveSpan: 22,
  },
  sources: [
    {
      title: 'B. Braun Aesculap Surgical Instruments — Backhaus Towel Forceps 130 mm (BF432R) standard dimension specification',
      url: 'https://www.bbraun.com/',
    },
    {
      title: 'Langford et al. (2009), J Neurosurg — Wound healing after craniotomy: a randomized trial comparing scalp clips to artery forceps for scalp hemostasis',
      url: 'https://doi.org/10.3171/2009.5.jns081481',
    },
  ],
}

/**
 * Builds one half of a Backhaus towel clamp (curved piercing jaw, box-lock shank,
 * 3-step ratchet bar, and finger ring).
 * Local frame: pivot at `(0, 0, 0)`, curved piercing tip at `-Z`, finger ring at `+Z`.
 */
function buildClampHalf(steel: T.Material, side: 1 | -1): T.Group {
  const half = new T.Group()

  // Handle shank from box lock (0) to finger ring (+78 mm)
  const shankCurve = new T.CatmullRomCurve3([new T.Vector3(0, 0, 0), new T.Vector3(side * 4.5, 0, 22), new T.Vector3(side * 9.0, 0, 52), new T.Vector3(side * 12.0, 0, 76)])
  addMesh(half, new T.TubeGeometry(shankCurve, 18, 2.2, 10, false), steel)

  // Finger ring (inner Ø 24 mm)
  const ring = addMesh(half, new T.TorusGeometry(13.8, 2.3, 12, 28), steel, [side * 20, 0, 88], [Math.PI / 2, 0, 0])
  ring.scale.set(0.9, 1.12, 1)

  // 3-step locking ratchet bar extending inward from the shank near the ring
  const ratchet = addMesh(half, new RoundedBoxGeometry(14, 2.8, 5.2, 1, 0.5), steel, [side * 6.5, side * 1.1, 69])
  ratchet.rotation.y = side * 0.08
  for (let i = 0; i < 3; i++) {
    addMesh(half, new T.BoxGeometry(1.5, 1.4, 4.6), steel, [side * (2.5 + i * 3.0), -side * 0.2, 69])
  }

  // Curved piercing jaw (arcs outward then curves sharply inward to an interlocking point)
  const jawCurve = new T.CatmullRomCurve3([
    new T.Vector3(0, 0, 0),
    new T.Vector3(-side * 8.5, 0, -12),
    new T.Vector3(-side * 11.5, 0, -24),
    new T.Vector3(-side * 6.5, 0, -32.5),
    new T.Vector3(side * 0.6, side * 0.5, -34.0),
  ])
  addMesh(half, new T.TubeGeometry(jawCurve, 22, 1.75, 10, false), steel)

  // Sharp tapered piercing tip at the distal end
  const tipDir = new T.Vector3(side * 1.0, 0, -0.18).normalize()
  const tip = addMesh(half, new T.ConeGeometry(1.55, 5.5, 12), steel, [side * 2.2, side * 0.5, -34.3])
  tip.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), tipDir)

  return half
}

/**
 * Procedural Backhaus towel clamp (130 mm stainless steel) used both for securing sterile
 * drapes and for retracting the turned scalp flap during trauma craniotomy (video ~23–27 s).
 *
 * Local frame (mm):
 * - Origin `(0, 0, 0)`: piercing tip engagement point.
 * - `+Z`: box-lock pivot (+34 mm) and finger rings (+130 mm).
 */
export function createTowelClamp(opts: TowelClampOptions = {}): PropHandle {
  const openRatio = T.MathUtils.clamp(opts.openRatio ?? 0.12, 0, 1)

  const root = new T.Group()
  root.name = 'prop-towel-clamp'

  const brushed = createBrushedMetalTexture(103)
  const steel = MAT.steel(brushed)

  const pivot = new T.Group()
  pivot.position.set(0, 0, 34)
  root.add(pivot)

  // Box-lock joint
  addMesh(pivot, new RoundedBoxGeometry(9.5, 6.2, 12, 2, 1.5), steel)
  addMesh(pivot, new T.CylinderGeometry(2.0, 2.0, 7.0, 12), steel)

  const swing = openRatio * 0.24
  const left = buildClampHalf(steel, -1)
  left.rotation.y = swing
  pivot.add(left)

  const right = buildClampHalf(steel, 1)
  right.rotation.y = -swing
  pivot.add(right)

  return makePropHandle(root, SPEC)
}
