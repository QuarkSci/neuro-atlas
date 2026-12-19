import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Procedural consumables and instruments of the trauma craniotomy (no models, no downloads; sizes in mm, approximate trade sizes).
 * `CraniotomyProps` is the whole contract with the scene: a better set (Antigravity's `src/or/props/`) replaces `defaultProps` and nothing else.
 *
 * Local frames: clip: x along the skin edge, y outward (up), z into the tissue, origin on the skin edge. Plate / cover: y up, x across the
 * kerf, origin on the outer table. Instruments: tip at the origin, shaft along +y.
 */
export interface CraniotomyProps {
  raneyClip(): { geometry: T.BufferGeometry; material: T.Material; pitchMm: number }
  plate(): T.Object3D
  burrCover(): T.Object3D
  towelHook(): T.Object3D
  syringe(): T.Object3D
  scalpel(): T.Object3D
  perforator(): T.Object3D
  craniotome(): T.Object3D
}

const steel = () => new T.MeshPhysicalMaterial({ color: 0xd6dade, roughness: 0.3, metalness: 0.25, clearcoat: 0 })
const titanium = () => new T.MeshPhysicalMaterial({ color: 0xd3d6dc, roughness: 0.34, metalness: 0.2, clearcoat: 0 })
const plain = (color: number, roughness = 0.5) => new T.MeshPhysicalMaterial({ color, roughness, metalness: 0, clearcoat: 0 })

const cyl = (r0: number, r1: number, len: number, y: number, seg = 24) => {
  const g = new T.CylinderGeometry(r1, r0, len, seg)
  g.translate(0, y + len / 2, 0)
  return g
}
const group = (...m: [T.BufferGeometry, T.Material][]) => {
  const g = new T.Group()
  for (const [geo, mat] of m) g.add(new T.Mesh(geo, mat))
  return g
}

/** A flat bar or disc with countersunk holes, lying in xz with its top up. */
function flat(shape: T.Shape, holes: [number, number, number][], thick: number) {
  for (const [x, y, r] of holes) {
    const h = new T.Path()
    h.absarc(x, y, r, 0, Math.PI * 2, true)
    shape.holes.push(h)
  }
  const g = new T.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 20 })
  g.rotateX(-Math.PI / 2)
  return g
}
function screws(at: [number, number][], y: number): T.BufferGeometry[] {
  return at.flatMap(([x, z]) => {
    const head = new T.SphereGeometry(1.25, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    head.scale(1, 0.45, 1)
    head.translate(x, y, -z)
    return [head]
  })
}
/** The cross slot of a screw head, as dark bars. */
function slots(at: [number, number][], y: number) {
  return at.flatMap(([x, z], i) =>
    [0, 1].map((k) => {
      const b = new T.BoxGeometry(1.5, 0.12, 0.3)
      b.rotateY(i * 0.9 + (k * Math.PI) / 2)
      b.translate(x, y + 0.52, -z)
      return b
    }),
  )
}

export const defaultProps: CraniotomyProps = {
  raneyClip() {
    // A spring C: its back lies in the wound, one jaw over the skin, the other under the galea.
    const s = new T.Shape()
    s.moveTo(6.4, 0.1)
    s.lineTo(6.6, 1.2)
    s.quadraticCurveTo(2.4, 2.5, -0.4, 1.9)
    s.quadraticCurveTo(-2.3, 1.2, -2.3, -2.8)
    s.quadraticCurveTo(-2.3, -6.8, -0.2, -7.6)
    s.lineTo(5.2, -7.2)
    s.lineTo(5.2, -6.3)
    s.lineTo(0.2, -6.4)
    s.quadraticCurveTo(-1.1, -5.6, -1.1, -2.8)
    s.quadraticCurveTo(-1.1, 0.2, 0.4, 0.6)
    s.closePath()
    const body = new T.ExtrudeGeometry(s, { depth: 8.6, bevelEnabled: true, bevelSize: 0.22, bevelThickness: 0.22, bevelSegments: 2, curveSegments: 6 })
    // Shape (x, y) → clip (z, y); extrusion → x.
    body.translate(0, 0, -4.3)
    body.rotateY(-Math.PI / 2)
    body.scale(-1, 1, 1)
    const idx = body.getIndex()
    const pos = body.getAttribute('position')
    // The mirror turned the triangles inside out: flip them back.
    if (idx) for (let i = 0; i < idx.count; i += 3) idx.setXYZ(i, idx.getX(i), idx.getX(i + 2), idx.getX(i + 1))
    else
      for (let i = 0; i < pos.count; i += 3) {
        const b = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)]
        pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2))
        pos.setXYZ(i + 2, b[0], b[1], b[2])
      }
    body.computeVertexNormals()
    return { geometry: body, material: plain(0x2f7fd6, 0.34), pitchMm: 10.4 }
  },

  plate() {
    // Straight four-hole mini-plate with a scalloped outline.
    const at: [number, number][] = [
      [-7.2, 0],
      [-3, 0],
      [3, 0],
      [7.2, 0],
    ]
    const s = new T.Shape()
    const xs = at.map((p) => p[0])
    s.moveTo(xs[0] - 2, 0)
    for (const x of xs) s.absarc(x, 0, 2, Math.PI, 0, true)
    for (const x of xs.slice().reverse()) s.absarc(x, 0, 2, 0, -Math.PI, true)
    const holes = at.map(([x, y]) => [x, y, 0.95] as [number, number, number])
    const ti = titanium()
    return group([flat(s, holes, 0.55), ti], [mergeGeometries(screws(at, 0.6))!, steel()], [mergeGeometries(slots(at, 0.6))!, plain(0x3a3f45)])
  },

  burrCover() {
    const s = new T.Shape()
    s.absarc(0, 0, 9.4, 0, Math.PI * 2, false)
    const ring: [number, number][] = Array.from({ length: 4 }, (_, i) => [7.6 * Math.cos((i * Math.PI) / 2 + 0.6), 7.6 * Math.sin((i * Math.PI) / 2 + 0.6)])
    const slits = Array.from({ length: 6 }, (_, i) => [4.3 * Math.cos((i * Math.PI) / 3), 4.3 * Math.sin((i * Math.PI) / 3), 1.5] as [number, number, number])
    return group([flat(s, [...slits, [0, 0, 1.1]], 0.5), titanium()], [mergeGeometries(screws(ring, 0.5))!, steel()], [mergeGeometries(slots(ring, 0.5))!, plain(0x3a3f45)])
  },

  towelHook() {
    // A blunt scalp hook: bent wire with an eye for the elastic band. Tip at the origin, pull toward +y.
    const c = new T.CatmullRomCurve3(
      [
        [0, 0, 0],
        [0, -2.5, -1.5],
        [0, -3, -5],
        [0, 0.5, -7],
        [0, 8, -6],
        [0, 20, -3],
      ].map((p) => new T.Vector3(...(p as [number, number, number]))),
    )
    const eye = new T.TorusGeometry(2, 0.6, 8, 20)
    eye.rotateY(Math.PI / 2)
    eye.translate(0, 22, -2.6)
    return group([new T.TubeGeometry(c, 40, 0.75, 8), steel()], [eye, steel()])
  },

  syringe() {
    const glass = new T.MeshPhysicalMaterial({ color: 0xdfe9ee, roughness: 0.15, metalness: 0, clearcoat: 0, transparent: true, opacity: 0.45 })
    return group(
      [cyl(0.35, 0.35, 34, 0, 10), steel()],
      [cyl(1.6, 3, 7, 34, 18), plain(0x4a90d9)],
      [cyl(6.4, 6.4, 58, 42, 28), glass],
      [cyl(5.7, 5.7, 26, 43, 28), plain(0xf3f6ef, 0.2)],
      [cyl(1.2, 1.2, 50, 69, 10), plain(0xf2f4f5)],
      [cyl(11, 11, 2, 100, 28), plain(0xf2f4f5)],
      [cyl(7.5, 7.5, 2.4, 118, 28), plain(0xf2f4f5)],
    )
  },

  scalpel() {
    // No. 10 blade on a flat no. 3 handle.
    const b = new T.Shape()
    b.moveTo(0, 0)
    b.quadraticCurveTo(5.5, 5, 5, 15)
    b.lineTo(4.4, 27)
    b.lineTo(-1.2, 27)
    b.lineTo(-0.6, 5)
    b.closePath()
    const blade = new T.ExtrudeGeometry(b, { depth: 0.4, bevelEnabled: false, curveSegments: 12 })
    blade.translate(0, 0, -0.2)
    const h = new T.Shape()
    h.moveTo(-1.6, 22)
    h.lineTo(4.8, 22)
    h.quadraticCurveTo(6.4, 50, 5.6, 130)
    h.lineTo(-1.8, 130)
    h.quadraticCurveTo(-3, 60, -1.6, 22)
    const handle = new T.ExtrudeGeometry(h, { depth: 2.6, bevelEnabled: true, bevelSize: 0.4, bevelThickness: 0.4, bevelSegments: 2 })
    handle.translate(0, 0, -1.3)
    return group([blade, new T.MeshPhysicalMaterial({ color: 0xe3e8ec, roughness: 0.18, metalness: 0.6, clearcoat: 0, side: T.DoubleSide })], [handle, steel()])
  },

  perforator() {
    // Clutched perforator: inner point, 14 mm fluted outer cutter, Hudson shank, air drill.
    const cutter = new T.CylinderGeometry(6.8, 5.6, 9, 6)
    cutter.translate(0, 6.5, 0)
    return group(
      [cyl(0.6, 4, 2.6, 0, 6), steel()],
      [cutter, steel()],
      [cyl(6.9, 6.9, 13, 11, 32), plain(0x8b929a, 0.35)],
      [cyl(3.4, 3.4, 20, 24, 20), steel()],
      [cyl(9, 12, 14, 44, 28), steel()],
      [cyl(14, 14, 90, 58, 32), plain(0x3b444d, 0.45)],
      [cyl(14.4, 14.4, 5, 76, 32), plain(0xc7a13a, 0.4)],
      [cyl(6, 5, 60, 148, 16), plain(0x23282d, 0.7)],
    )
  },

  craniotome() {
    // Side-cutting bit inside a footplate guard that rides under the bone.
    const foot = new T.BoxGeometry(7, 0.9, 2.6)
    foot.translate(2, -7.4, 0)
    const post = new T.BoxGeometry(1.1, 17, 2.4)
    post.translate(-1.9, 1, 0)
    return group(
      [foot, steel()],
      [post, steel()],
      [cyl(0.8, 0.9, 15, -6.8, 8), plain(0x9aa2a9, 0.3)],
      [cyl(4.2, 6.5, 14, 9, 24), steel()],
      [cyl(8, 9.5, 85, 23, 28), plain(0x3b444d, 0.45)],
      [cyl(9.8, 9.8, 5, 36, 28), plain(0x2f7fd6, 0.4)],
      [cyl(5, 4.5, 60, 108, 16), plain(0x23282d, 0.7)],
    )
  },
}

export function disposeObject(o: T.Object3D) {
  o.removeFromParent()
  o.traverse((x) => {
    const m = x as T.Mesh
    m.geometry?.dispose?.()
    const mat = m.material as T.Material | T.Material[] | undefined
    for (const k of Array.isArray(mat) ? mat : mat ? [mat] : []) k.dispose()
  })
}
