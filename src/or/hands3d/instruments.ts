import * as T from 'three'
import data from './instruments.json'

/**
 * Hand-held instruments (RL-C1), built from `instruments.json` — the same file the grip solver reads, so what the fingers
 * touch is what is drawn. Local frame: tip = origin, shaft = +Y. Probe, catheter and drill (`engine: true`) are drawn by the
 * ToolEngine itself; here they exist only as contact shapes.
 */
export type InstrumentId = 'probe' | 'catheter' | 'drill' | 'craniotome' | 'scalpel' | 'bipolar' | 'suction' | 'retractor' | 'elevator'
export const HELD: InstrumentId[] = ['scalpel', 'bipolar', 'craniotome', 'elevator', 'retractor', 'suction']

type Seg = [number, number, number, number, number, number, number, number, string, string?]
export interface InstrumentDef {
  engine?: boolean
  segs: Seg[]
  grip: string
  gy: number
  vent?: number[]
  pivot?: number[]
  open?: number
}
export const INSTRUMENTS = data as unknown as Record<InstrumentId, InstrumentDef>

export interface Instrument {
  group: T.Group
  /** 0 = open, 1 = squeezed (bipolar forceps). */
  squeeze?: (f: number) => void
  dispose: () => void
}

const mats = () => ({
  steel: new T.MeshStandardMaterial({ color: '#c9d0d6', metalness: 0.92, roughness: 0.24 }),
  dark: new T.MeshStandardMaterial({ color: '#2b3036', roughness: 0.5, metalness: 0.3 }),
  white: new T.MeshStandardMaterial({ color: '#eef2f4', roughness: 0.4 }),
  blue: new T.MeshStandardMaterial({ color: '#4aa3df', roughness: 0.5 }),
})

const Y = new T.Vector3(0, 1, 0)
function between(a: T.Vector3, b: T.Vector3, r0: number, r1: number, mat: T.Material) {
  const len = a.distanceTo(b)
  const g = new T.CylinderGeometry(r1, r0, len, 20, 1)
  const m = new T.Mesh(g, mat)
  m.position.copy(a).add(b).multiplyScalar(0.5)
  m.quaternion.setFromUnitVectors(Y, b.clone().sub(a).normalize())
  m.raycast = () => {}
  return m
}

/** Build the visible instrument. Returns null for the ones the ToolEngine draws. */
export function buildInstrument(id: InstrumentId): Instrument | null {
  const def = INSTRUMENTS[id]
  if (!def || def.engine) return null
  const M = mats()
  const group = new T.Group()
  group.name = `held-${id}`
  const arms: Record<string, T.Group> = {}
  const piv = new T.Vector3(...(def.pivot ?? [0, 0, 0]))
  const spheres = new Set<T.BufferGeometry>()
  // The scalpel handle is a flat bar; its round segments in the JSON are contact shapes only.
  for (const s of id === 'scalpel' ? [] : def.segs) {
    const a = new T.Vector3(s[0], s[1], s[2]),
      b = new T.Vector3(s[3], s[4], s[5])
    const arm = s[9]
    const mesh = between(arm ? a.clone().sub(piv) : a, arm ? b.clone().sub(piv) : b, s[6], s[7], M[s[8] as keyof typeof M])
    if (arm) {
      if (!arms[arm]) {
        arms[arm] = new T.Group()
        arms[arm].position.copy(piv)
        group.add(arms[arm])
      }
      arms[arm].add(mesh)
    } else group.add(mesh)
    // Round the joints between segments.
    for (const [p, r] of [
      [a, s[6]],
      [b, s[7]],
    ] as [T.Vector3, number][]) {
      if (r < 0.5) continue
      const g = new T.SphereGeometry(r, 14, 8)
      spheres.add(g)
      const sp = new T.Mesh(g, M[s[8] as keyof typeof M])
      sp.position.copy(arm ? p.clone().sub(piv) : p)
      sp.raycast = () => {}
      ;(arm ? arms[arm] : group).add(sp)
    }
  }
  const add = (g: T.BufferGeometry, m: T.Material, p: number[], rot?: number[]) => {
    const mesh = new T.Mesh(g, m)
    mesh.position.set(p[0], p[1], p[2])
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2])
    mesh.raycast = () => {}
    group.add(mesh)
    return mesh
  }
  if (id === 'scalpel') {
    // No. 10 blade: belly towards −z, spine straight at +z; 0.5 mm thick.
    const sh = new T.Shape()
    const pts = [
      [3.4, 32],
      [3.4, 8],
      [2.4, 1.8],
      [0, 0],
      [-2.4, 3.4],
      [-4.6, 12],
      [-4.8, 22],
      [-3.4, 32],
    ]
    pts.forEach(([x, y], i) => (i ? sh.lineTo(-x, y) : sh.moveTo(-x, y)))
    const g = new T.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false })
    g.rotateY(Math.PI / 2)
    g.translate(-0.25, 0, 0)
    add(g, M.steel, [0, 0, 0])
    // No. 3 handle: a narrow neck under the blade, then a flat 9 × 4 mm bar with finger ridges.
    const h = new T.Shape()
    const half = [
      [1.7, 29],
      [2.4, 40],
      [4.6, 58],
      [4.9, 165],
      [4.1, 170],
    ]
    h.moveTo(-half[0][0], half[0][1])
    for (const [z, y] of half) h.lineTo(z, y)
    for (const [z, y] of [...half].reverse()) h.lineTo(-z, y)
    const bar = new T.ExtrudeGeometry(h, { depth: 3, bevelEnabled: true, bevelThickness: 0.7, bevelSize: 0.5, bevelSegments: 3 })
    bar.rotateY(-Math.PI / 2)
    bar.translate(1.5, 0, 0)
    add(bar, M.steel, [0, 0, 0])
    for (let y = 66; y <= 108; y += 3.5) add(new T.BoxGeometry(4.7, 0.9, 8), M.dark, [0, y, 0])
  } else if (id === 'retractor') {
    add(new T.BoxGeometry(9, 1.1, 14), M.steel, [0, 0.55, -7])
    add(new T.BoxGeometry(9, 0.8, 1.2), M.steel, [0, 0.6, -13.4])
  } else if (id === 'elevator') {
    const g = new T.CylinderGeometry(3.6, 3.2, 24, 3)
    g.scale(1, 1, 0.22)
    add(g, M.steel, [0, 12, 0])
  } else if (id === 'suction' && def.vent) {
    const n = new T.Vector3(0, 0.28, 1).normalize()
    const hole = add(new T.CylinderGeometry(2.5, 2.5, 1.2, 18), M.dark, def.vent)
    hole.quaternion.setFromUnitVectors(Y, n)
    hole.position.add(n.clone().multiplyScalar(2.2))
  } else if (id === 'bipolar') {
    // Insulation: the shaft is coated blue-grey to just short of the tips.
  }
  const squeeze =
    arms.L && arms.R
      ? (f: number) => {
          const ang = (def.open ?? 0) * (1 - f)
          arms.L.rotation.z = -ang
          arms.R.rotation.z = ang
        }
      : undefined
  squeeze?.(0)
  return {
    group,
    squeeze,
    dispose() {
      group.traverse((o) => (o as T.Mesh).geometry?.dispose())
      Object.values(M).forEach((m) => m.dispose())
      spheres.forEach((g) => g.dispose())
    },
  }
}
