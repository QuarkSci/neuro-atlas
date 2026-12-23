import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, createBrushedMetalTexture, makePropHandle } from './utils'

export interface RaneyClipOptions {
  /** 0 = closed (clamped on scalp edge), 1 = spread open by applier forceps. */
  openRatio?: number
  /** Medical polymer colour (default royal blue `#1565c0`). */
  color?: string
}

export interface RaneyApplierOptions {
  /** Jaw spread ratio 0..1 (0 = relaxed/closed, 1 = squeezing handles to open clip). */
  openRatio?: number
  /** Whether to mount a blue Raney clip onto the applier tips (default true). */
  withClip?: boolean
}

const CLIP_SPEC: PropSpec = {
  id: 'raney-clip',
  name: { en: 'Raney Scalp Hemostatic Clip (Blue)', uz: "Ko'k Raney bosh terisi klipsi" },
  dimensionsMm: {
    width: 16,
    length: 15,
    height: 10,
    jawLength: 10.5,
  },
  sources: [
    {
      title: 'Langford et al. (2009), J Neurosurg — Wound healing after craniotomy: a randomized trial comparing scalp clips to artery forceps for scalp hemostasis',
      url: 'https://doi.org/10.3171/2009.5.jns081481',
    },
  ],
}

const APPLIER_SPEC: PropSpec = {
  id: 'raney-applier',
  name: { en: 'Raney Scalp Clip Applier Forceps', uz: 'Raney klips qoʻygich pinseti' },
  dimensionsMm: {
    totalLength: 158,
    handleRingInnerDiameter: 23,
    jawLength: 32,
  },
  sources: [
    {
      title: 'Langford et al. (2009), J Neurosurg — Wound healing after craniotomy: a randomized trial comparing scalp clips to artery forceps for scalp hemostasis',
      url: 'https://doi.org/10.3171/2009.5.jns081481',
    },
  ],
}

/**
 * Builds the geometry of a single disposable royal-blue plastic Raney scalp clip.
 * Local frame (mm):
 * - Origin `(0, 0, 0)`: bite line between the interlocking serrated jaws.
 * - `+Z`: towards the rear C-spring spine and applier tabs.
 * - `±X`: clip width (16 mm, runs along the scalp incision edge).
 * - `±Y`: upper and lower jaws clamping the scalp flap thickness.
 */
export function buildRaneyClipGroup(mat: T.Material, openRatio = 0): T.Group {
  const g = new T.Group()
  g.name = 'raney-clip'
  const spread = T.MathUtils.clamp(openRatio, 0, 1) * 0.42 // up to ~24° spread per jaw

  // Rear C-shaped elastic hinge spine (at +Z)
  const spine = addMesh(g, new T.CylinderGeometry(3.6, 3.6, 15.6, 16, 1, false, -Math.PI * 0.6, Math.PI * 1.2), mat, [0, 0, 11.2], [0, 0, Math.PI / 2])
  spine.name = 'clip-spine'

  // Upper (+1) and lower (-1) hinged jaws
  for (const side of [1, -1] as const) {
    const jaw = new T.Group()
    jaw.position.set(0, side * 2.2, 9.5)
    jaw.rotation.x = -side * spread
    g.add(jaw)

    // Main paddle blade (16 mm wide × 2.1 mm thick × 10.5 mm long)
    addMesh(jaw, new RoundedBoxGeometry(16, 2.1, 10.5, 2, 0.7), mat, [0, side * 0.6, -5.2])

    // 5 atraumatic interlocking waved teeth along the leading clamping edge
    const teeth = side === 1 ? 5 : 4
    const pitch = 3.0
    const startX = -((teeth - 1) * pitch) / 2
    const toothGeo = new T.CylinderGeometry(0.95, 1.15, 2.2, 10)
    for (let i = 0; i < teeth; i++) {
      addMesh(jaw, toothGeo, mat, [startX + i * pitch, -side * 1.0, -9.2])
    }

    // Rear applier-engagement ear tabs (behind the hinge, so squeezing them spreads the jaws)
    addMesh(jaw, new RoundedBoxGeometry(12, 1.8, 4.4, 1, 0.5), mat, [0, side * 2.6, 2.2], [side * 0.35, 0, 0])
  }

  return g
}

/**
 * Creates a standalone disposable blue Raney scalp hemostatic clip.
 */
export function createRaneyClip(opts: RaneyClipOptions = {}): PropHandle {
  const root = new T.Group()
  root.name = 'prop-raney-clip'
  const blue = MAT.medicalBlue(opts.color ?? '#1565c0')
  root.add(buildRaneyClipGroup(blue, opts.openRatio ?? 0))
  return makePropHandle(root, CLIP_SPEC)
}

/**
 * Builds one half of a ring-handled surgical forceps (reused for Raney applier).
 * Local frame: pivot at `(0, 0, 0)`, tip towards `-Z`, finger ring towards `+Z`.
 */
function buildApplierHalf(steel: T.Material, side: 1 | -1): T.Group {
  const half = new T.Group()

  // Shank from pivot (+Z = 0) to finger ring (+Z = 104 mm)
  const shankCurve = new T.CatmullRomCurve3([new T.Vector3(0, 0, 0), new T.Vector3(side * 6.0, 0, 26), new T.Vector3(side * 12.0, 0, 68), new T.Vector3(side * 17.5, 0, 104)])
  addMesh(half, new T.TubeGeometry(shankCurve, 20, 2.4, 10, false), steel)

  // Finger ring (23 mm inner diameter, 2.5 mm wire radius)
  const ring = addMesh(half, new T.TorusGeometry(13.5, 2.5, 12, 28), steel, [side * 26.5, 0, 115], [Math.PI / 2, 0, 0])
  ring.scale.set(0.88, 1.15, 1)

  // Working jaw from pivot (0) to clip-holding tip (-Z = 32 mm)
  const jawCurve = new T.CatmullRomCurve3([new T.Vector3(0, 0, 0), new T.Vector3(-side * 2.5, 0, -14), new T.Vector3(-side * 5.2, 0, -28), new T.Vector3(-side * 4.0, 0, -34)])
  addMesh(half, new T.TubeGeometry(jawCurve, 14, 2.0, 10, false), steel)

  // Notched tip lug that seats into the Raney clip ear
  addMesh(half, new RoundedBoxGeometry(3.2, 5.2, 6.0, 1, 0.6), steel, [-side * 4.2, 0, -35.5])

  return half
}

/**
 * Procedural Raney scalp clip applier forceps (158 mm stainless steel) with optional mounted blue clip.
 * Local frame (mm):
 * - Origin `(0, 0, 0)`: tip working plane (clip bite line).
 * - `+Z`: handle / finger rings (extends to +158 mm).
 */
export function createRaneyApplier(opts: RaneyApplierOptions = {}): PropHandle {
  const openRatio = T.MathUtils.clamp(opts.openRatio ?? 0.35, 0, 1)
  const withClip = opts.withClip ?? true

  const root = new T.Group()
  root.name = 'prop-raney-applier'

  const brushed = createBrushedMetalTexture(102)
  const steel = MAT.steel(brushed)
  const blue = MAT.medicalBlue('#1565c0')

  const pivotZ = 36
  const body = new T.Group()
  body.position.set(0, 0, pivotZ)
  root.add(body)

  // Box-lock pivot joint
  addMesh(body, new T.CylinderGeometry(5.2, 5.2, 7.5, 16), steel, [0, 0, 0])
  addMesh(body, new T.CylinderGeometry(2.2, 2.2, 8.6, 12), steel, [0, 0, 0])

  const swing = 0.02 + openRatio * 0.06
  const left = buildApplierHalf(steel, -1)
  left.rotation.y = swing
  body.add(left)

  const right = buildApplierHalf(steel, 1)
  right.rotation.y = -swing
  body.add(right)

  if (withClip) {
    const clip = buildRaneyClipGroup(blue, openRatio)
    // Rotate clip so its jaws open along ±X (matching applier jaw motion)
    clip.rotation.z = Math.PI / 2
    clip.position.set(0, 0, -10)
    root.add(clip)
  }

  return makePropHandle(root, APPLIER_SPEC)
}

/**
 * Convenience assembly: Raney applier forceps alongside a row of 5 blue Raney clips
 * (as seen lining the trauma craniotomy scalp edge in video ~16 s).
 */
export function createRaneyRow(count = 5, spacingMm = 17.5): PropHandle {
  const root = new T.Group()
  root.name = 'prop-raney-row'
  const blue = MAT.medicalBlue('#1565c0')
  const startX = -((count - 1) * spacingMm) / 2
  for (let i = 0; i < count; i++) {
    const clip = buildRaneyClipGroup(blue, 0.08)
    clip.position.set(startX + i * spacingMm, 0, 0)
    root.add(clip)
  }
  return makePropHandle(root, {
    ...CLIP_SPEC,
    id: 'raney-clip-row',
    name: { en: `Raney Scalp Clips Row (×${count})`, uz: `Ko'k Raney klipslari qatori (×${count})` },
    dimensionsMm: { ...CLIP_SPEC.dimensionsMm, count, rowLength: (count - 1) * spacingMm + 16 },
  })
}
