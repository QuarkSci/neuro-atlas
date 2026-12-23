import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Detailed instrument models of the trauma craniotomy: the shapes of Antigravity's AG-24 set (branch ag/AG-24, `src/or/props/`) that looked better
 * than ours side by side, refitted to the bodies the hands were posed on: the part the fingers touch keeps the outline of `cr-scalpel`,
 * `cr-perforator` and `cr-craniotome` in hands3d/instruments.json. Sizes in mm, approximate trade sizes. Frames as in `props.ts`.
 */
type Part = [T.BufferGeometry, T.Material]

const std = (color: number | string, roughness: number, metalness = 0) => new T.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: 0 })
const palette = () => ({
  steel: std(0xc9d0d6, 0.27, 0.55),
  dark: std(0x262c33, 0.42, 0.3),
  gold: std(0xcfa346, 0.3, 0.5),
  blue: std(0x1a66c4, 0.36),
})

/** One mesh per material: the parts are only ever moved together. */
function solid(parts: Part[]): T.Group {
  const by = new Map<T.Material, T.BufferGeometry[]>()
  for (const [g, m] of parts) {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.deleteAttribute('uv')
    by.set(m, [...(by.get(m) ?? []), flat])
  }
  const out = new T.Group()
  for (const [m, gs] of by) {
    out.add(new T.Mesh(mergeGeometries(gs)!, m))
    for (const g of gs) g.dispose()
  }
  return out
}

/** A turned body: height and radius of each station; the ends are closed. */
function lathe(p: [number, number][], seg = 36) {
  const gs = p.slice(1).map(([y, r], i) => new T.CylinderGeometry(r, p[i][1], y - p[i][0], seg).translate(0, (y + p[i][0]) / 2, 0))
  const g = mergeGeometries(gs)!
  for (const x of gs) x.dispose()
  return g
}
const box = (x: number, y: number, z: number, at: [number, number, number]) => new T.BoxGeometry(x, y, z).translate(...at)
const band = (y: number, r: number, h: number) => new T.CylinderGeometry(r, r, h, 40).translate(0, y, 0)
/** A flute winding round the y axis. */
function helix(r: number, y0: number, y1: number, turns: number, wire: number, phase = 0, x = 0) {
  const n = Math.max(12, Math.round(Math.abs(turns) * 24))
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const a = phase + (i / n) * turns * Math.PI * 2
    return new T.Vector3(x + r * Math.cos(a), y0 + ((y1 - y0) * i) / n, r * Math.sin(a))
  })
  return new T.TubeGeometry(new T.CatmullRomCurve3(pts), n * 2, wire, 6)
}

/** Clutched perforator 14/11 mm: fluted pilot, crown with chip flutes, clutch housing with the size ring, Hudson shank, air drill. */
export function perforatorModel(): T.Object3D {
  const { steel, dark, gold, blue } = palette()
  const bit = solid([
    [new T.CylinderGeometry(5.3, 2.4, 5.5, 24).translate(0, 2.75, 0), steel],
    ...[0, 1, 2].map((i): Part => [new T.BoxGeometry(1.4, 5.4, 10.6).translate(0, 2.9, 0).rotateY((i * Math.PI) / 3), steel]),
    [
      lathe([
        [5.5, 6.6],
        [7, 7],
        [19, 7],
      ]),
      steel,
    ],
    ...[0, 1, 2, 3].map((i): Part => [helix(6.75, 6.2, 18.4, 0.14, 0.5, (i * Math.PI) / 2), dark]),
  ])
  const body = solid([
    [
      lathe([
        [19, 6.1],
        [25, 6.7],
        [37, 6.7],
      ]),
      steel,
    ],
    [band(31, 6.95, 4.5), blue],
    [
      lathe([
        [37, 4.2],
        [44, 4.2],
      ]),
      steel,
    ],
    [
      lathe([
        [44, 9],
        [57, 12],
      ]),
      steel,
    ],
    [band(57.5, 12.4, 1.6), gold],
    [
      lathe([
        [58, 12.2],
        [65, 14],
        [140, 14],
        [148, 11],
      ]),
      dark,
    ],
    ...Array.from({ length: 6 }, (_, i): Part => [band(80 + i * 8, 14.12, 0.9), steel]),
    [
      lathe([
        [148, 9.5],
        [160, 7],
      ]),
      steel,
    ],
    [
      lathe([
        [160, 6],
        [208, 5],
      ]),
      dark,
    ],
  ])
  const g = new T.Group()
  g.add(bit, body)
  g.userData.spin = [bit]
  return g
}

/** Craniotome: spiral cutter in front of a guard whose curved, blunt foot glides between bone and dura; toe along +x. */
export function craniotomeModel(): T.Object3D {
  const { steel, dark, gold } = palette()
  const foot = new T.TubeGeometry(
    new T.CatmullRomCurve3(
      [
        [-4.4, 1.2, 0],
        [2.5, 0.9, 0],
        [7.5, 1.2, 0],
        [10.2, 2.1, 0],
      ].map((p) => new T.Vector3(...(p as [number, number, number]))),
    ),
    24,
    1.05,
    14,
  )
  const ends = [new T.Vector3(-4.4, 1.2, 0), new T.Vector3(10.2, 2.1, 0)].map((p) => new T.SphereGeometry(1.05, 14, 10).translate(p.x, p.y, 0))
  return solid([
    ...[foot, ...ends].map((g): Part => [g.scale(1, 1, 2.3).translate(0, -7.8, 0), steel]),
    [box(2.4, 16.5, 3.4, [-3.6, 1.4, 0]), steel],
    [new T.CylinderGeometry(0.95, 0.9, 15.4, 16).translate(0.4, 1.9, 0), steel],
    [helix(0.92, -5.4, 6.4, 4, 0.24, 0, 0.4), dark],
    [
      lathe([
        [9, 4.2],
        [23, 6.5],
      ]),
      steel,
    ],
    [
      lathe([
        [23, 7.4],
        [27, 8.1],
      ]),
      steel,
    ],
    [band(27.6, 8.7, 1.4), gold],
    [
      lathe([
        [28, 8.2],
        [102, 9.4],
        [108, 7.8],
      ]),
      dark,
    ],
    ...Array.from({ length: 6 }, (_, i): Part => [band(62 + i * 6.5, 8.86 + i * 0.105, 0.8), steel]),
    [
      lathe([
        [108, 6.8],
        [116, 5.6],
      ]),
      steel,
    ],
    [
      lathe([
        [116, 5],
        [168, 4.5],
      ]),
      dark,
    ],
  ])
}

/** No. 10 blade on a no. 3 handle: tang, diagonal grip flutes, engraved centimetre scale. Belly of the blade towards +x. */
export function scalpelModel(): T.Object3D {
  const { steel, dark } = palette()
  const edge = std(0xe3e8ec, 0.16, 0.6)
  const plate = (s: T.Shape, thick: number, bevel: number) =>
    new T.ExtrudeGeometry(s, { depth: thick - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 18 }).translate(
      0,
      0,
      bevel - thick / 2,
    )
  const b = new T.Shape()
  b.moveTo(-0.4, 0)
  b.quadraticCurveTo(5.4, 4, 5.1, 15)
  b.lineTo(4.2, 28)
  b.lineTo(-2.4, 28)
  b.lineTo(-2.4, 14)
  b.quadraticCurveTo(-2.2, 4.5, -0.4, 0)
  const tang = new T.Shape()
  tang.moveTo(-1.7, 19)
  tang.lineTo(3, 20.5)
  tang.lineTo(3.4, 34)
  tang.lineTo(-2.4, 34)
  const h = new T.Shape()
  h.moveTo(-2.4, 25)
  h.lineTo(3, 25)
  h.quadraticCurveTo(5.6, 26.5, 5.8, 32)
  h.lineTo(5.9, 125)
  h.absarc(1.7, 125.5, 4.2, 0, Math.PI, false)
  h.lineTo(-2.4, 30)
  return solid([
    [plate(b, 0.45, 0.06), edge],
    [plate(tang, 2.2, 0.3), steel],
    [plate(h, 3.4, 0.4), steel],
    ...Array.from({ length: 9 }, (_, i): Part => [new T.BoxGeometry(7, 0.9, 3.56).rotateZ(0.22).translate(1.7, 37 + i * 3.2, 0), dark]),
    ...Array.from({ length: 9 }, (_, i): Part => [box(i % 2 ? 1.9 : 3.2, 0.4, 3.5, [i % 2 ? 4.6 : 4, 74 + i * 5, 0]), dark]),
  ])
}

/** 10 ml Luer-lock syringe with a 25 G needle (orange hub), graduated barrel, half-used solution, rubber stopper, cross-shaped rod. */
export function syringeModel(): T.Object3D {
  const steel = std(0xc9d0d6, 0.27, 0.55),
    hub = std(0xe66c1f, 0.36),
    white = std(0xedf2f7, 0.42),
    rubber = std(0x1b1f26, 0.78),
    ink = std(0x1c2430, 0.6)
  const clear = (color: number, opacity: number) =>
    new T.MeshPhysicalMaterial({ color, transparent: true, opacity, roughness: 0.14, metalness: 0, clearcoat: 0, depthWrite: false, side: T.DoubleSide })
  const y0 = 58
  const stop = y0 + 6 + 0.55 * 64
  return solid([
    [new T.ConeGeometry(0.42, 3.2, 10).rotateX(Math.PI).translate(0, 1.6, 0), steel],
    [
      lathe(
        [
          [3, 0.42],
          [38, 0.42],
        ],
        10,
      ),
      steel,
    ],
    [
      lathe(
        [
          [38, 2.2],
          [49, 3.2],
        ],
        18,
      ),
      hub,
    ],
    [
      lathe(
        [
          [48.5, 4.2],
          [53.5, 4.6],
        ],
        18,
      ),
      hub,
    ],
    [
      lathe(
        [
          [52, 5.2],
          [58, 5.6],
        ],
        20,
      ),
      white,
    ],
    [new T.CylinderGeometry(8.2, 8.2, 82, 32, 1, true).translate(0, y0 + 41, 0), clear(0xeef6fc, 0.34)],
    [
      lathe(
        [
          [56, 5.4],
          [60, 8.2],
        ],
        28,
      ),
      white,
    ],
    [box(34, 2.4, 18, [0, y0 + 82, 0]), white],
    ...Array.from({ length: 10 }, (_, i): Part => [
      new T.TorusGeometry(8.25, i % 2 ? 0.28 : 0.16, 6, 20, Math.PI * (i % 2 ? 0.65 : 0.35))
        .rotateZ(-Math.PI / 4)
        .rotateX(Math.PI / 2)
        .translate(0, y0 + 12.4 + i * 6.4, 0),
      ink,
    ]),
    [new T.CylinderGeometry(7.4, 7.4, stop - y0 - 5, 28).translate(0, (y0 + stop - 1) / 2, 0), clear(0xd9eff8, 0.5)],
    [
      lathe(
        [
          [stop - 3.8, 7.6],
          [stop - 1.6, 8],
          [stop, 7.3],
          [stop + 1.6, 8],
          [stop + 3.8, 7.6],
        ],
        28,
      ),
      rubber,
    ],
    [box(10.5, 78, 1.8, [0, stop + 42.5, 0]), white],
    [box(1.8, 78, 10.5, [0, stop + 42.5, 0]), white],
    [new T.CylinderGeometry(11.5, 11.5, 2.6, 28).translate(0, stop + 82.8, 0), white],
  ])
}

/** Outline and screw holes of a two-hole "dog-bone" bridge plate (16 × 5.2 mm), x across the saw cut. */
export function dogbone(): { shape: T.Shape; at: [number, number][] } {
  const s = new T.Shape()
  const dx = 5.4,
    r = 2.6,
    k = Math.PI * 0.28,
    nx = dx - r * Math.cos(k),
    ny = r * Math.sin(k)
  s.absarc(dx, 0, r, -Math.PI + k, Math.PI - k, false)
  s.quadraticCurveTo(0, 1.05, -nx, ny)
  s.absarc(-dx, 0, r, k, 2 * Math.PI - k, false)
  s.quadraticCurveTo(0, -1.05, nx, -ny)
  return {
    shape: s,
    at: [
      [-dx, 0],
      [dx, 0],
    ],
  }
}
