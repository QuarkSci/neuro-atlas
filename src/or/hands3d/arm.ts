import * as T from 'three'

/** Arm lengths, mm: shoulder → elbow, elbow → wrist joint (an adult surgeon). */
export const UPPER = 305
export const LOWER = 262

/**
 * Two-bone arm. Shoulder fixed, wrist given; the elbow falls where an arm hangs: in the plane of the shoulder, wrist and
 * a pole direction (down and a little out), as a standing surgeon's elbow does.
 */
export function solveElbow(shoulder: T.Vector3, wrist: T.Vector3, pole: T.Vector3, out = new T.Vector3()): T.Vector3 {
  const d = wrist.clone().sub(shoulder)
  let len = d.length()
  const max = UPPER + LOWER - 0.5
  const dir = d.clone().divideScalar(len || 1)
  len = Math.min(len, max)
  len = Math.max(len, Math.abs(UPPER - LOWER) + 0.5)
  const a = (UPPER * UPPER - LOWER * LOWER + len * len) / (2 * len)
  const h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a))
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir))
  if (perp.lengthSq() < 1e-6) perp.set(0, 0, -1)
  perp.normalize()
  return out.copy(shoulder).addScaledVector(dir, a).addScaledVector(perp, h)
}

const RINGS = 44
const SIDES = 22
/** How far the sleeve reaches into the glove, mm. */
const INSIDE = 18

/** The gown sleeve from the glove cuff to the shoulder: a tube along cuff → elbow → shoulder, rebuilt when the hand moves. */
export class Sleeve {
  readonly mesh: T.Mesh
  private pos: Float32Array
  private geo = new T.BufferGeometry()

  constructor(material: T.Material) {
    this.pos = new Float32Array(RINGS * SIDES * 3)
    const gp = new Float32Array(RINGS * SIDES * 3)
    const idx: number[] = []
    for (let i = 0; i < RINGS; i++)
      for (let j = 0; j < SIDES; j++) {
        gp[(i * SIDES + j) * 3] = i * 12
        gp[(i * SIDES + j) * 3 + 1] = (j / SIDES) * 190
        if (i < RINGS - 1) {
          const a = i * SIDES + j,
            b = i * SIDES + ((j + 1) % SIDES),
            c = (i + 1) * SIDES + j,
            d = (i + 1) * SIDES + ((j + 1) % SIDES)
          idx.push(a, c, b, b, c, d)
        }
      }
    this.geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage))
    this.geo.setAttribute('gp', new T.BufferAttribute(gp, 3))
    this.geo.setIndex(idx)
    this.mesh = new T.Mesh(this.geo, material)
    this.mesh.frustumCulled = false
    this.mesh.raycast = () => {}
    this.mesh.name = 'gown-sleeve'
  }

  /**
   * `cuff`: middle of the glove's edge, `fwd`: direction of the gloved forearm there (elbow → wrist), `elbow`, `shoulder`: world mm. The
   * sleeve starts inside the glove, so that no skin shows between the two however the wrist is bent.
   */
  update(cuff: T.Vector3, fwd: T.Vector3, elbow: T.Vector3, shoulder: T.Vector3, cuffR: number) {
    const back = fwd.clone().negate()
    const curve = new T.CatmullRomCurve3(
      [
        cuff.clone().addScaledVector(back, -INSIDE),
        cuff.clone().addScaledVector(back, 22),
        elbow.clone().lerp(cuff, 0.12),
        elbow.clone(),
        elbow.clone().lerp(shoulder, 0.14),
        shoulder.clone(),
      ],
      false,
      'centripetal',
    )
    const pts = curve.getSpacedPoints(RINGS - 1)
    const total = curve.getLength()
    const tang = new T.Vector3(),
      n = new T.Vector3(),
      b = new T.Vector3()
    // Reference normal: perpendicular to the first tangent, parallel-transported.
    tang.copy(pts[1]).sub(pts[0]).normalize()
    n.set(0, 0, 1)
    if (Math.abs(n.dot(tang)) > 0.9) n.set(1, 0, 0)
    n.addScaledVector(tang, -n.dot(tang)).normalize()
    const prev = tang.clone()
    for (let i = 0; i < RINGS; i++) {
      const a = pts[Math.max(0, i - 1)],
        c = pts[Math.min(RINGS - 1, i + 1)]
      tang.copy(c).sub(a).normalize()
      const rot = new T.Quaternion().setFromUnitVectors(prev, tang)
      n.applyQuaternion(rot).addScaledVector(tang, -n.dot(tang)).normalize()
      prev.copy(tang)
      b.crossVectors(tang, n)
      const s = (i / (RINGS - 1)) * total
      // Radius: a snug cuff inside the glove, a loose forearm, a fuller upper arm, rounded off at the shoulder.
      const out = Math.max(0, s - INSIDE)
      let r = cuffR - 5 - Math.max(0, 1 - s / INSIDE) * 6 + Math.min(1, out / 14) * 3 + Math.min(1, out / 80) * 11.5 + Math.min(1, s / 300) * 4
      const toElbow = Math.abs(s - total * 0.46)
      r += Math.max(0, 1 - toElbow / 120) * 2
      const fromShoulder = total - s
      if (fromShoulder < 120) r *= 1 + Math.min(1, s / total) * 0.22
      if (fromShoulder < 20) r *= Math.sqrt(Math.max(0, fromShoulder / 20))
      for (let j = 0; j < SIDES; j++) {
        const ang = (j / SIDES) * Math.PI * 2
        // Soft drapery folds along the sleeve.
        const fold = 1 + 0.035 * Math.sin(s * 0.09 + ang * 3) * Math.min(1, s / 120) + 0.02 * Math.sin(s * 0.23 - ang * 5)
        const k = (i * SIDES + j) * 3
        this.pos[k] = pts[i].x + (n.x * Math.cos(ang) + b.x * Math.sin(ang)) * r * fold
        this.pos[k + 1] = pts[i].y + (n.y * Math.cos(ang) + b.y * Math.sin(ang)) * r * fold
        this.pos[k + 2] = pts[i].z + (n.z * Math.cos(ang) + b.z * Math.sin(ang)) * r * fold
      }
    }
    this.geo.attributes.position.needsUpdate = true
    this.geo.computeVertexNormals()
    this.geo.computeBoundingSphere()
  }

  dispose() {
    this.geo.dispose()
  }
}
