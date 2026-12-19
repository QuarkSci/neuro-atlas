import * as T from 'three'
import type { PropHandle, PropSpec } from './types'
import { addMesh, createDrapeFabricTextures, makePropHandle } from './utils'

export interface SterileDrapeOptions {
  /** Overall drape sheet width along X in mm (default 460 mm). */
  widthMm?: number
  /** Overall drape sheet length along Z in mm (default 520 mm). */
  lengthMm?: number
  /** Fenestration (operative window) width along X in mm (default 125 mm). */
  windowWidthMm?: number
  /** Fenestration (operative window) length along Z in mm (default 150 mm). */
  windowLengthMm?: number
  /** Approximate cranial dome radius in mm that the drape conforms over (default 105 mm). */
  domeRadiusMm?: number
}

const SPEC: PropSpec = {
  id: 'sterile-fenestrated-drape',
  name: { en: 'Fenestrated Sterile Craniotomy Drape', uz: 'Teshikli steril kraniotomiya choyshabi' },
  dimensionsMm: {
    sheetWidth: 460,
    sheetLength: 520,
    fenestrationWidth: 125,
    fenestrationLength: 150,
    reinforcementBorder: 36,
    domeRadius: 105,
  },
  sources: [
    {
      title: 'Zokaie et al. (2011), Contact Dermatitis — Allergic contact dermatitis caused by iodophor-impregnated surgical incise drape',
      url: 'https://doi.org/10.1111/j.1600-0536.2011.01965.x',
    },
  ],
}

/**
 * Evaluates a smooth draped height Y(x, z) over a cranial dome with gentle fabric folds
 * falling off towards the periphery of the sheet.
 */
function drapeHeight(x: number, z: number, domeR: number): number {
  const r2 = x * x + z * z
  const r = Math.sqrt(r2)
  // Gaussian cranial dome + peripheral gravity droop + subtle radial cloth folds
  const dome = domeR * 0.58 * Math.exp(-r2 / (2 * domeR * domeR))
  const droop = -Math.max(0, r - domeR * 0.9) * 0.32
  const angle = Math.atan2(z, x)
  const foldAmp = Math.min(1, Math.max(0, (r - domeR * 0.65) / 110)) * 5.5
  const folds = Math.sin(angle * 7 + 0.4) * foldAmp + Math.cos(angle * 11 - 0.8) * foldAmp * 0.45
  return dome + droop + folds
}

/**
 * Builds a subdivided 2D sheet with an elliptical central fenestration cut out,
 * then projects every vertex onto the 3D cranial drape surface `drapeHeight(x, z)`.
 */
function buildFenestratedSheetGeometry(
  outerW: number,
  outerL: number,
  winRx: number,
  winRz: number,
  domeR: number,
  yOffset = 0,
  radialRings = 18,
  angularSegs = 64,
): T.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const hw = outerW / 2
  const hl = outerL / 2

  for (let ri = 0; ri <= radialRings; ri++) {
    const t = ri / radialRings
    // Smooth radial progression (denser near the fenestration edge)
    const u = Math.pow(t, 1.25)

    for (let ai = 0; ai <= angularSegs; ai++) {
      const a = (ai / angularSegs) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)

      // Inner boundary: ellipse of semi-axes (winRx, winRz)
      const ix = ca * winRx
      const iz = sa * winRz

      // Outer boundary: rounded rectangle of half-extents (hw, hl)
      const tx = Math.abs(ca) > 1e-5 ? hw / Math.abs(ca) : 1e9
      const tz = Math.abs(sa) > 1e-5 ? hl / Math.abs(sa) : 1e9
      const sBox = Math.min(tx, tz)
      const ox = ca * sBox
      const oz = sa * sBox

      const x = ix + (ox - ix) * u
      const z = iz + (oz - iz) * u
      const y = drapeHeight(x, z, domeR) + yOffset

      positions.push(x, y, z)
      uvs.push((x + hw) / outerW, (z + hl) / outerL)
    }
  }

  const stride = angularSegs + 1
  for (let ri = 0; ri < radialRings; ri++) {
    for (let ai = 0; ai < angularSegs; ai++) {
      const a = ri * stride + ai
      const b = (ri + 1) * stride + ai
      const c = (ri + 1) * stride + ai + 1
      const d = ri * stride + ai + 1
      indices.push(a, c, b)
      indices.push(a, d, c)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Procedural fenestrated sterile blue SMS craniotomy drape with reinforced absorbent
 * fenestration zone and subtle fluid-collection pouch rim.
 *
 * Local frame (mm):
 * - Origin `(0, 0, 0)`: centre beneath the cranial dome.
 * - `+Y`: outward/superior (patient operative surface faces `+Y`).
 * - Central oval fenestration opens directly over `(0, domeTop, 0)`.
 */
export function createSterileDrape(opts: SterileDrapeOptions = {}): PropHandle {
  const width = opts.widthMm ?? 460
  const length = opts.lengthMm ?? 520
  const winW = opts.windowWidthMm ?? 125
  const winL = opts.windowLengthMm ?? 150
  const domeR = opts.domeRadiusMm ?? 105

  const root = new T.Group()
  root.name = 'prop-sterile-drape'

  const mainTex = createDrapeFabricTextures('#1d6f9a', 202)
  const reinfTex = createDrapeFabricTextures('#135075', 203)

  const mainMat = new T.MeshStandardMaterial({
    color: mainTex ? 0xffffff : '#1d6f9a',
    map: mainTex?.map ?? null,
    bumpMap: mainTex?.bump ?? null,
    bumpScale: 0.35,
    roughness: 0.92,
    metalness: 0.0,
    side: T.DoubleSide,
  })

  const reinfMat = new T.MeshStandardMaterial({
    color: reinfTex ? 0xffffff : '#135075',
    map: reinfTex?.map ?? null,
    bumpMap: reinfTex?.bump ?? null,
    bumpScale: 0.45,
    roughness: 0.88,
    metalness: 0.0,
    side: T.DoubleSide,
  })

  const pouchRimMat = new T.MeshStandardMaterial({
    color: '#2e88b8',
    roughness: 0.52,
    metalness: 0.05,
  })

  // 1. Primary blue SMS surgical drape sheet
  const sheetGeo = buildFenestratedSheetGeometry(width, length, winW / 2, winL / 2, domeR, 0, 18, 64)
  const sheet = addMesh(root, sheetGeo, mainMat)
  sheet.name = 'drape-sheet'

  // 2. Darker reinforced absorbent border around the operative fenestration (+38 mm wide)
  const reinfGeo = buildFenestratedSheetGeometry(winW + 76, winL + 76, winW / 2, winL / 2, domeR, 1.3, 10, 64)
  const reinf = addMesh(root, reinfGeo, reinfMat)
  reinf.name = 'drape-reinforcement'

  // 3. Raised malleable adhesive fenestration rim / fluid-pouch cuff along the window perimeter
  const rimPts: T.Vector3[] = []
  const segs = 48
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2
    const x = Math.cos(a) * (winW / 2 + 1.2)
    const z = Math.sin(a) * (winL / 2 + 1.2)
    rimPts.push(new T.Vector3(x, drapeHeight(x, z, domeR) + 1.4, z))
  }
  const rimCurve = new T.CatmullRomCurve3(rimPts, true)
  const rim = addMesh(root, new T.TubeGeometry(rimCurve, 64, 1.8, 8, true), pouchRimMat)
  rim.name = 'fenestration-rim'

  return makePropHandle(root, {
    ...SPEC,
    dimensionsMm: {
      ...SPEC.dimensionsMm,
      sheetWidth: width,
      sheetLength: length,
      fenestrationWidth: winW,
      fenestrationLength: winL,
      domeRadius: domeR,
    },
  })
}
