import * as T from 'three'

/**
 * The surgeon's gloved hand: a skinned mesh (MakeHuman base mesh, CC0, see docs/research/hand-assets.md) cut and rigged by
 * pipeline/tools/surgeon_hand.py. Frame (mm): origin = wrist joint, +X towards the middle finger, +Y dorsal, +Z ulnar (right hand).
 * The left hand is the mirror image (z → −z, winding flipped, pose quaternions (x,y,z,w) → (−x,−y,z,w)).
 */

/** Where the edge of the glove lies along the forearm, mm from the wrist joint (negative = towards the elbow). */
export const GLOVE_END = -46

export interface BoneMeta {
  name: string
  parent: string | null
  head: number[]
  tail: number[]
  dir: number[]
  dorsal: number[]
  flex: number[]
  abd: number[]
  radius: number
}
interface HandMeta {
  verts: number
  tris: number
  layout: Record<string, [number, number]>
  bones: BoneMeta[]
  pads: Record<string, number[]>
  sections: { x: number; cy: number; cz: number; ry: number; rz: number }[]
}
export interface HandAsset {
  meta: HandMeta
  position: Float32Array
  crease: Float32Array
  skinIndex: Uint8Array
  skinWeight: Uint8Array
  index: Uint16Array
}

let asset: Promise<HandAsset> | null = null
/** Fetch the hand once (JSON header + one binary blob). */
export function loadHandAsset(): Promise<HandAsset> {
  if (!asset) {
    const base = `${import.meta.env.BASE_URL}or/hands/`
    asset = Promise.all([fetch(`${base}right-hand.json`).then((r) => r.json() as Promise<HandMeta>), fetch(`${base}right-hand.bin`).then((r) => r.arrayBuffer())]).then(
      ([meta, bin]) => {
        const L = meta.layout
        return {
          meta,
          position: new Float32Array(bin, L.position[0], L.position[1]),
          crease: new Float32Array(bin, L.crease[0], L.crease[1]),
          skinIndex: new Uint8Array(bin, L.skinIndex[0], L.skinIndex[1]),
          skinWeight: new Uint8Array(bin, L.skinWeight[0], L.skinWeight[1]),
          index: new Uint16Array(bin, L.index[0], L.index[1]),
        }
      },
    )
    asset.catch(() => (asset = null))
  }
  return asset
}

export type Quat4 = readonly [number, number, number, number]
const mirrorQ = (q: Quat4): Quat4 => [-q[0], -q[1], q[2], q[3]]

/** Resting pose of a relaxed hand (rad: flexion, abduction, twist per bone). */
export const REST_ANGLES: Record<string, number[]> = {
  thumb1: [0.25, 0.1, 0],
  thumb2: [0.3, 0, 0],
  thumb3: [0.1, 0, 0],
  index1: [0.55, 0, 0],
  index2: [0.7, 0, 0],
  index3: [0.2, 0, 0],
  middle1: [0.8, 0, 0],
  middle2: [0.9, 0, 0],
  middle3: [0.35, 0, 0],
  ring1: [1.0, 0, 0],
  ring2: [1.1, 0, 0],
  ring3: [0.5, 0, 0],
  pinky1: [1.1, 0, 0],
  pinky2: [1.1, 0, 0],
  pinky3: [0.5, 0, 0],
}

export class Hand {
  readonly root = new T.Group()
  readonly mesh: T.SkinnedMesh
  readonly bones = new Map<string, T.Bone>()
  readonly meta: HandMeta
  readonly mirrored: boolean
  /** Rest direction of the forearm (towards the wrist) in the hand frame. */
  readonly armDir = new T.Vector3()
  /** Middle of the glove's edge (the sleeve comes out of it), hand frame. */
  readonly cuffAt = new T.Vector3()
  private q = new T.Quaternion()
  private samples: number[] = []

  constructor(a: HandAsset, mirrored: boolean, material: T.Material) {
    this.meta = a.meta
    this.mirrored = mirrored
    const z = mirrored ? -1 : 1
    const v3 = (v: number[]) => new T.Vector3(v[0], v[1], v[2] * z)

    const list: T.Bone[] = []
    for (const b of a.meta.bones) {
      const bone = new T.Bone()
      bone.name = b.name
      const head = v3(b.head)
      if (b.name === 'forearm' || b.name === 'wrist') {
        bone.position.set(0, 0, 0) // both pivot about the wrist joint
        this.root.add(bone)
      } else {
        const p = this.bones.get(b.parent!)!
        const ph = b.parent === 'wrist' ? new T.Vector3() : v3(a.meta.bones.find((x) => x.name === b.parent)!.head)
        bone.position.copy(head.sub(ph))
        p.add(bone)
      }
      this.bones.set(b.name, bone)
      list.push(bone)
    }
    const fa = a.meta.bones[0]
    this.armDir.copy(v3(fa.head)).negate().normalize()
    // The mesh runs on up the forearm; the glove ends just above the wrist (glove.ts cuts it off there) and the gown takes over.
    const s = a.meta.sections.find((q) => q.x < GLOVE_END)!
    const s0 = a.meta.sections[a.meta.sections.indexOf(s) - 1] ?? s
    const w = s0 === s ? 0 : (GLOVE_END - s0.x) / (s.x - s0.x)
    this.cuffAt.copy(v3([GLOVE_END, s0.cy + (s.cy - s0.cy) * w, s0.cz + (s.cz - s0.cz) * w]))

    const g = new T.BufferGeometry()
    const pos = new Float32Array(a.position)
    if (mirrored) for (let i = 2; i < pos.length; i += 3) pos[i] = -pos[i]
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('crease', new T.BufferAttribute(a.crease, 3))
    g.setAttribute('skinIndex', new T.BufferAttribute(a.skinIndex, 4))
    g.setAttribute('skinWeight', new T.BufferAttribute(a.skinWeight, 4, true))
    const idx = new Uint16Array(a.index)
    if (mirrored) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]
    g.setIndex(new T.BufferAttribute(idx, 1))
    g.computeVertexNormals()
    g.boundingSphere = new T.Sphere(new T.Vector3(60, 0, 0), 200)

    this.mesh = new T.SkinnedMesh(g, material)
    this.mesh.frustumCulled = false
    this.mesh.raycast = () => {}
    this.mesh.name = mirrored ? 'hand-left' : 'hand-right'
    this.root.add(this.mesh)
    this.root.updateMatrixWorld(true)
    this.mesh.bind(new T.Skeleton(list))
    this.sampleSet()
  }

  /** The glove's edge at rest: where the mesh crosses the plane x = GLOVE_END, as a closed ring of points (hand frame). */
  cuffLoop(n = 40): T.Vector3[] {
    const p = this.mesh.geometry.attributes.position,
      ix = this.mesh.geometry.index!
    const c = this.cuffAt
    const hits: { a: number; r: number }[] = []
    for (let i = 0; i < ix.count; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = ix.getX(i + k),
          b = ix.getX(i + ((k + 1) % 3))
        const da = p.getX(a) - GLOVE_END,
          db = p.getX(b) - GLOVE_END
        if (da * db >= 0) continue
        const t = da / (da - db)
        const y = p.getY(a) + (p.getY(b) - p.getY(a)) * t - c.y,
          z = p.getZ(a) + (p.getZ(b) - p.getZ(a)) * t - c.z
        hits.push({ a: Math.atan2(z, y), r: Math.hypot(y, z) })
      }
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI
      const r = Math.max(...hits.filter((h) => Math.abs(Math.atan2(Math.sin(h.a - a), Math.cos(h.a - a))) < (Math.PI * 1.6) / n).map((h) => h.r), 20)
      return new T.Vector3(GLOVE_END + 1.4, c.y + r * Math.cos(a), c.z + r * Math.sin(a))
    })
  }

  /** Vertex ids used to test the hand against the head: pads, knuckles and an even spread of the rest. */
  private sampleSet() {
    const s = new Set<number>()
    for (const k of Object.keys(this.meta.pads)) for (const i of this.meta.pads[k]) s.add(i)
    const n = this.meta.verts
    for (let i = 0; i < n; i += 37) s.add(i)
    this.samples = [...s]
  }

  /** Apply a pose: per-bone quaternions (right-hand convention; mirrored here for the left hand). */
  setQuats(q: Record<string, Quat4>) {
    for (const [name, bone] of this.bones) {
      const r = q[name]
      if (!r) bone.quaternion.identity()
      else {
        const m = this.mirrored ? mirrorQ(r) : r
        bone.quaternion.set(m[0], m[1], m[2], m[3])
      }
    }
  }

  /** Quaternion for a joint from flexion / abduction / twist angles about the bone's own axes (right-hand convention). */
  quatFor(name: string, ang: number[], out = new T.Quaternion()): T.Quaternion {
    const b = this.meta.bones.find((x) => x.name === name)!
    const ax = (v: number[]) => new T.Vector3(v[0], v[1], v[2])
    out.setFromAxisAngle(ax(b.abd), ang[1] ?? 0)
    this.q.setFromAxisAngle(ax(b.flex), ang[0] ?? 0)
    out.multiply(this.q)
    this.q.setFromAxisAngle(ax(b.dir), ang[2] ?? 0)
    return out.multiply(this.q)
  }

  /** Pose from joint angles (right-hand convention). */
  setAngles(a: Record<string, number[]>) {
    const o: Record<string, Quat4> = {}
    const q = new T.Quaternion()
    for (const name of Object.keys(a)) {
      this.quatFor(name, a[name], q)
      o[name] = [q.x, q.y, q.z, q.w]
    }
    this.setQuats(o)
  }

  /** Forearm swing about the wrist (the hand's own frame): minimal rotation from the rest arm to `toward` (hand frame). */
  setForearm(toward: T.Vector3, maxRad = 1.2) {
    const f = this.bones.get('forearm')!
    f.quaternion.setFromUnitVectors(this.armDir, toward.clone().normalize())
    const ang = 2 * Math.acos(Math.min(1, Math.abs(f.quaternion.w)))
    if (ang > maxRad) f.quaternion.identity().slerp(new T.Quaternion().setFromUnitVectors(this.armDir, toward.clone().normalize()), maxRad / ang)
    return Math.min(ang, maxRad)
  }

  /** Posed positions of the sample vertices in the hand frame (call after the bones are set). */
  sampleLocal(out: T.Vector3[]) {
    this.root.updateMatrixWorld(true)
    this.mesh.skeleton.update()
    for (let i = 0; i < this.samples.length; i++) this.mesh.getVertexPosition(this.samples[i], out[i] ?? (out[i] = new T.Vector3()))
    out.length = this.samples.length
    return out
  }

  /** Posed positions of given vertices in the hand frame. */
  pointsLocal(ids: number[]) {
    this.root.updateMatrixWorld(true)
    this.mesh.skeleton.update()
    return ids.map((i) => this.mesh.getVertexPosition(i, new T.Vector3()))
  }

  /** The posed hand thinned to one point per `cell` mm (hand frame): what is tested against the field on every move. */
  spread(cell: number) {
    this.root.updateMatrixWorld(true)
    this.mesh.skeleton.update()
    const seen = new Map<string, T.Vector3>()
    const p = new T.Vector3()
    for (let i = 0; i < this.meta.verts; i += 5) {
      this.mesh.getVertexPosition(i, p)
      // The forearm is under the gown.
      if (p.x < -30) continue
      const k = `${Math.round(p.x / cell)},${Math.round(p.y / cell)},${Math.round(p.z / cell)}`
      if (!seen.has(k)) seen.set(k, p.clone())
    }
    return [...seen.values()]
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.skeleton.dispose()
  }
}
