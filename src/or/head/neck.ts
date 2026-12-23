import * as T from 'three'
import type { MeshBVH } from 'three-mesh-bvh'

/**
 * Turning the head on the body. The atlas fixes the head, so the skin of the neck is what moves: nothing above the skull base line, the whole
 * turn below `NECK_FULL`, a smooth twist between. The line runs from the occiput under the ears to under the chin, so the jaw stays rigid.
 */
export const HEAD_TURN = 45
/** The choices in the panel; the usual range is approximate. */
export const HEAD_TURNS = [0, 30, 45, 60] as const
/** The neck's vertical axis, scene z: a little behind the middle of the neck, through the cervical spine (measured on the head mesh, approximate). */
export const NECK_AXIS_Z = -58
/** From here down everything belongs to the body, scene y. */
const NECK_FULL = -262
/** The skull base line, scene y as a function of scene z: under the occiput, under the ears, under the chin. */
const LINE = { back: -72, front: 22, top: -58, slope: 1.32 }
const lineY = (z: number) => LINE.top - LINE.slope * (Math.min(LINE.front, Math.max(LINE.back, z)) - LINE.back)
/** Veins lie a millimetre or two under the skin: they are cut this far above the line, where the skin has not moved at all, mm. */
const NECK_CUT = 30
/** The cut for a shader. */
export const NECK_GLSL = (z: string) =>
  `(${(LINE.top + NECK_CUT).toFixed(1)} - ${LINE.slope.toFixed(3)} * (clamp(${z}, ${LINE.back.toFixed(1)}, ${LINE.front.toFixed(1)}) - (${LINE.back.toFixed(1)})))`

export class NeckTwist {
  private rest: Float32Array
  private weight: Float32Array
  private restNormal: Float32Array
  private axis: T.Vector2
  private geometry: T.BufferGeometry & { boundsTree?: MeshBVH }

  constructor(geometry: T.BufferGeometry) {
    this.geometry = geometry as NeckTwist['geometry']
    const p = geometry.getAttribute('position')
    this.rest = Float32Array.from(p.array)
    this.restNormal = Float32Array.from(geometry.getAttribute('normal').array)
    geometry.computeBoundingBox()
    const b = geometry.boundingBox!
    this.axis = new T.Vector2((b.min.x + b.max.x) / 2, NECK_AXIS_Z)
    this.weight = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      const top = lineY(this.rest[i * 3 + 2])
      const t = Math.min(1, Math.max(0, (top - this.rest[i * 3 + 1]) / (top - NECK_FULL)))
      this.weight[i] = t * t * (3 - 2 * t)
    }
  }

  /** The body under a head turned `deg` to its left: the skin follows from the neck down (scene axes, about scene y). */
  set(deg: number) {
    const g = this.geometry
    const p = g.getAttribute('position') as T.BufferAttribute
    const a = -T.MathUtils.degToRad(deg)
    for (let i = 0; i < p.count; i++) {
      const w = this.weight[i]
      const x = this.rest[i * 3] - this.axis.x,
        z = this.rest[i * 3 + 2] - this.axis.y
      const c = Math.cos(a * w),
        s = Math.sin(a * w)
      p.setXYZ(i, w ? this.axis.x + x * c + z * s : this.rest[i * 3], this.rest[i * 3 + 1], w ? this.axis.y - x * s + z * c : this.rest[i * 3 + 2])
    }
    p.needsUpdate = true
    if (deg) g.computeVertexNormals()
    else (g.getAttribute('normal') as T.BufferAttribute).copyArray(this.restNormal)
    g.getAttribute('normal').needsUpdate = true
    g.boundsTree?.refit()
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
}
