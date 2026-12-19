import * as T from 'three'
import type { PropHandle, PropSpec } from './types'
import { addMesh, makePropHandle } from './utils'

export interface InciseFilmOptions {
  /** Film width along X in mm (default 145 mm — covers the craniotomy fenestration). */
  widthMm?: number
  /** Film length along Z in mm (default 175 mm). */
  lengthMm?: number
  /** Cranial dome radius in mm that the adhesive film conforms to (default 105 mm). */
  domeRadiusMm?: number
  /** Draw a purple gentian-violet "question-mark" trauma craniotomy incision guide on the film (default true). */
  showIncisionGuide?: boolean
}

const SPEC: PropSpec = {
  id: 'antiseptic-incise-film',
  name: { en: 'Iodophor Antimicrobial Incise Film (Ioban-type)', uz: 'Antiseptik yodofor plyonka (Ioban turi)' },
  dimensionsMm: {
    width: 145,
    length: 175,
    filmThickness: 0.08,
    domeRadius: 105,
  },
  sources: [
    {
      title: 'Zokaie et al. (2011), Contact Dermatitis — Allergic contact dermatitis caused by iodophor-impregnated surgical incise drape',
      url: 'https://doi.org/10.1111/j.1600-0536.2011.01965.x',
    },
  ],
}

/** Matches `sterileDrape.ts` dome profile so the film layers cleanly inside/over the fenestration. */
function filmHeight(x: number, z: number, domeR: number): number {
  const r2 = x * x + z * z
  return domeR * 0.58 * Math.exp(-r2 / (2 * domeR * domeR)) + 1.6
}

/**
 * Builds a translucent amber iodophor-tinted canvas texture with subtle adhesive edge
 * borders and optional gentian-violet surgical skin-marker question-mark line.
 */
function createInciseFilmTexture(showGuide: boolean, size = 512): T.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) return null

  // Warm amber/orange povidone-iodine gradient (slightly richer at edges where film overlaps)
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.62)
  grad.addColorStop(0, 'rgba(218, 122, 26, 0.52)')
  grad.addColorStop(0.75, 'rgba(196, 98, 16, 0.62)')
  grad.addColorStop(1, 'rgba(176, 82, 12, 0.72)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)

  // Subtle white non-adhesive handling strips along left & right edges
  ctx.fillStyle = 'rgba(245, 248, 252, 0.78)'
  ctx.fillRect(0, 0, size * 0.055, size)
  ctx.fillRect(size * 0.945, 0, size * 0.055, size)

  // Thin printed guide border inside the handling tabs
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 6])
  ctx.strokeRect(size * 0.075, size * 0.04, size * 0.85, size * 0.92)
  ctx.setLineDash([])

  if (showGuide) {
    // Classic trauma decompressive craniotomy "reverse question-mark" skin marking (gentian violet)
    ctx.strokeStyle = 'rgba(72, 28, 128, 0.85)'
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(size * 0.48, size * 0.78) // pre-auricular start (1 cm anterior to tragus)
    ctx.bezierCurveTo(size * 0.34, size * 0.74, size * 0.24, size * 0.58, size * 0.28, size * 0.38) // curves posteriorly above pinna
    ctx.bezierCurveTo(size * 0.32, size * 0.2, size * 0.54, size * 0.16, size * 0.68, size * 0.28) // sweeps anteriorly to hairline/midline
    ctx.stroke()

    // Short cross-hatch alignment ticks for accurate skin closure
    const ticks: [number, number, number, number][] = [
      [0.37, 0.71, 0.41, 0.67],
      [0.25, 0.51, 0.3, 0.51],
      [0.34, 0.25, 0.37, 0.3],
      [0.54, 0.19, 0.54, 0.24],
    ]
    ctx.lineWidth = 3
    for (const [x1, y1, x2, y2] of ticks) {
      ctx.beginPath()
      ctx.moveTo(size * x1, size * y1)
      ctx.lineTo(size * x2, size * y2)
      ctx.stroke()
    }
  }

  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

/**
 * Procedural translucent amber antimicrobial incise drape (Ioban-style iodophor film)
 * conforming smoothly over the prepped cranial operative field (video ~12 s).
 *
 * Local frame (mm):
 * - Origin `(0, 0, 0)`: centre beneath the cranial dome (aligned with `createSterileDrape`).
 * - `+Y`: outward normal away from the scalp.
 */
export function createInciseFilm(opts: InciseFilmOptions = {}): PropHandle {
  const width = opts.widthMm ?? 145
  const length = opts.lengthMm ?? 175
  const domeR = opts.domeRadiusMm ?? 105
  const showGuide = opts.showIncisionGuide ?? true

  const root = new T.Group()
  root.name = 'prop-incise-film'

  const geo = new T.PlaneGeometry(width, length, 32, 32)
  geo.rotateX(-Math.PI / 2)

  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    // Slight natural lift along the outer handling tab edges
    const edgeFactor = Math.max(0, (Math.abs(x) / (width / 2) - 0.88) / 0.12)
    const lift = edgeFactor * edgeFactor * 2.4
    pos.setY(i, filmHeight(x, z, domeR) + lift)
  }
  geo.computeVertexNormals()

  const tex = createInciseFilmTexture(showGuide)

  // Strictly obey `clearcoat: 0` (AI.md section 2 rule #4)
  const mat = new T.MeshPhysicalMaterial({
    color: tex ? 0xffffff : '#cc6814',
    map: tex,
    transparent: true,
    opacity: tex ? 0.88 : 0.46,
    roughness: 0.22,
    metalness: 0.0,
    clearcoat: 0,
    side: T.DoubleSide,
    depthWrite: false,
  })

  const film = addMesh(root, geo, mat)
  film.castShadow = false
  film.name = 'iodophor-film'

  return makePropHandle(root, {
    ...SPEC,
    dimensionsMm: {
      ...SPEC.dimensionsMm,
      width,
      length,
      domeRadius: domeR,
    },
  })
}
