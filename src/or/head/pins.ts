import * as T from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import { activeScene } from '@/scene/sceneRef'
import { SKULL_IDS } from '../scalp'

/**
 * The three pins of the skull clamp: sites, the bone under each, and what a surgeon checks before closing it.
 *
 * Sources (full text read):
 *  - force, depth: "Pin penetration depths in the neurocranium using a three-pin head fixation device", Sci Rep 2024,
 *    doi:10.1038/s41598-024-55227-x (8 heads, 270 N ≈ 60 lbf: single pin 1.23 ± 1.09 mm, paired pins 0.83 ± 0.97 and 0.47 ± 0.45 mm);
 *  - recommended force 60–80 lbf in adults, fracture / epidural haematoma with a thin skull: J Med Case Rep 2021, PMC8033709.
 * The distances to keep (bone, sinus, incision) are approximate teaching limits.
 */
export type PinSite = 'standard' | 'lateral'
export const PIN_LIMITS = { boneMm: 5, sinusMm: 15, incisionMm: 20 } as const

/** Scene directions from the head centre; the first pin is the single one, the other two sit on the rocker arm. */
export const PINS: Record<PinSite, T.Vector3[]> = {
  // Parietal bone above the ears: leaves both frontal convexities free (EVD, DBS, frontal flap).
  standard: [new T.Vector3(0.97, 0.14, 0.21), new T.Vector3(-0.77, 0.53, -0.34), new T.Vector3(-0.93, 0.19, 0.3)],
  // Right frontotemporal flap: single pin on the left forehead, the pair behind the flap on the occiput and the parietal corner. Found by a
  // search over the atlas skull: bone >= 5 mm, >= 15 mm from a dural sinus, >= 24 mm from the planned incision, squama avoided.
  lateral: [new T.Vector3(0.66, 0.34, 0.66), new T.Vector3(-0.23, 0.48, -0.84), new T.Vector3(-0.67, -0.02, -0.74)],
}

type Geo = T.BufferGeometry & { boundsTree?: MeshBVH }

/** The outer and inner table along a ray from the head centre (the outermost bone within 14 mm counts as one column). */
export function boneColumn(geos: { id?: string; geometry: T.BufferGeometry }[], centre: T.Vector3, dir: T.Vector3) {
  const ray = new T.Ray(centre, dir.clone().normalize())
  const hits: { r: number; id?: string; n: T.Vector3 }[] = []
  for (const g of geos) for (const h of (g.geometry as Geo).boundsTree?.raycast(ray, T.DoubleSide) ?? []) hits.push({ r: h.distance, id: g.id, n: h.face!.normal })
  if (!hits.length) return null
  hits.sort((a, b) => b.r - a.r)
  const outer = hits[0]
  const inner = Math.min(...hits.filter((h) => outer.r - h.r < 14).map((h) => h.r))
  const cos = Math.abs(outer.n.dot(ray.direction))
  return { point: ray.at(outer.r, new T.Vector3()), boneMm: (outer.r - inner) * Math.max(cos, 0.5), id: outer.id, radius: outer.r }
}

const SINUSES = ['g-superior-sagittal-sinus', 'g-sinus-confluence', 'g-right-transverse-sinus', 'g-left-transverse-sinus', 'g-right-sigmoid-sinus', 'g-left-sigmoid-sinus']

export interface PinReport {
  /** 0 = the single pin. */
  i: number
  bone: string
  boneMm: number
  scalpMm: number
  sinusMm: number
  sinus: string
  /** To the planned incision or bone window, mm; null when nothing is planned. */
  incisionMm: number | null
  /** MNI mm of the tip. */
  mni: [number, number, number]
  warn: ('thin' | 'squama' | 'sinus' | 'frontal' | 'incision')[]
}

/** Everything the panel shows about the pins of `site`. `plan`: scalp points of the planned incision (scene mm). */
export function pinReport(site: PinSite, centre: T.Vector3, surfaceAt: (d: T.Vector3) => T.Vector3, plan: T.Vector3[] | null): PinReport[] {
  const scene = activeScene()
  if (!scene) return []
  const part = (id: string) => ({ id, geometry: scene.partMesh(id)?.geometry as Geo | undefined })
  const skull = SKULL_IDS.map(part).filter((p): p is { id: string; geometry: Geo } => !!p.geometry)
  const sinuses = SINUSES.map(part).filter((p): p is { id: string; geometry: Geo } => !!p.geometry?.boundsTree)
  const nasion = part('g-left-nasal-bone').geometry
  nasion?.computeBoundingBox()
  return PINS[site].flatMap((dir, i) => {
    const c = boneColumn(skull, centre, dir)
    if (!c) return []
    let sinusMm = Infinity,
      sinus = ''
    for (const s of sinuses) {
      const d = s.geometry.boundsTree!.closestPointToPoint(c.point)?.distance ?? Infinity
      if (d < sinusMm) ((sinusMm = d), (sinus = s.id))
    }
    const incisionMm = plan?.length ? Math.min(...plan.map((q) => q.distanceTo(surfaceAt(dir)))) : null
    const warn: PinReport['warn'] = []
    if (c.boneMm < PIN_LIMITS.boneMm) warn.push('thin')
    if (c.id?.includes('temporal')) warn.push('squama')
    if (sinusMm < PIN_LIMITS.sinusMm) warn.push('sinus')
    // Frontal sinus: the atlas has none, so a zone stands for it (approximate): 25 mm either side of the midline, 30 mm up from the nasion.
    const top = nasion?.boundingBox?.max.y ?? -45
    if (c.point.z > 40 && Math.abs(c.point.x) < 25 && c.point.y < top + 30) warn.push('frontal')
    if (incisionMm !== null && incisionMm < PIN_LIMITS.incisionMm) warn.push('incision')
    const p = c.point
    return [{ i, bone: c.id ?? '', boneMm: c.boneMm, scalpMm: surfaceAt(dir).distanceTo(centre) - c.radius, sinusMm, sinus, incisionMm, mni: [-p.x, p.z, p.y], warn }]
  })
}
