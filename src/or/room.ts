import * as T from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { buildScalp, type Scalp } from './scalp'
import { headScalp, type HeadAsset } from './head/headAsset'
import { skinMaterial, type SkinUniforms } from './head/skin'
import { HeadHair } from './head/hair'
import { boneColumn, PINS, type PinSite } from './head/pins'
import { NeckTwist, NECK_AXIS_Z } from './head/neck'

/**
 * Procedural operating room, in scene millimetres.
 *
 * Room frame (the group's local axes): x = patient's left→right on screen from the foot, y = up (the room's
 * up is the patient's anterior axis: the patient lies supine), z = along the table towards the feet.
 * Origin: the table-top surface at the head end, on the midline. `group` carries the rotation into atlas
 * scene space (scene up = superior y, anterior = +z), so brain meshes, picking and instruments keep atlas
 * coordinates: nothing in the atlas is ever rotated.
 *
 * Every dimension is a real one (table 620 × 1950 mm, floor tiles 600 mm, wall tiles 300 mm, lamp 600 mm):
 * the room is a ruler. Props are procedural; real assets (AG-11) replace them later.
 */
export const TABLE_HEIGHT = 950
/** Head end of the table-top, room z: at the shoulders. */
const TABLE_HEAD = -165
/** Radius of the patch clipped round a burr hole (approximate). */
const SHAVED_STRIP_MM = 48
const ROOM = { x: 2900, zMin: -2700, zMax: 3500, ceiling: 1900 }

/** Layers of the head, outside in: skin, skin as a ghost over the skull, skull alone, brain alone. */
export type Skin = 'on' | 'ghost' | 'bone' | 'off'
export type RoomTheme = 'dark' | 'light'

const noRay = (o: T.Object3D) => (o.raycast = () => {})

function tileTexture(base: string, grout: string, cells: number, size = 512, noise = 6) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = base
  g.fillRect(0, 0, size, size)
  // Faint mottling so a flat colour does not read as CG.
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * noise * 0.01})`
    g.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 18, 2 + Math.random() * 18)
  }
  g.strokeStyle = grout
  g.lineWidth = Math.max(2, size / cells / 28)
  const step = size / cells
  for (let i = 0; i <= cells; i++) {
    g.beginPath()
    g.moveTo(i * step, 0)
    g.lineTo(i * step, size)
    g.moveTo(0, i * step)
    g.lineTo(size, i * step)
    g.stroke()
  }
  const t = new T.CanvasTexture(c)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function monitorTexture() {
  const c = document.createElement('canvas')
  c.width = 320
  c.height = 200
  const g = c.getContext('2d')!
  g.fillStyle = '#04090c'
  g.fillRect(0, 0, 320, 200)
  const trace = (y: number, color: string, f: (x: number) => number) => {
    g.strokeStyle = color
    g.lineWidth = 2
    g.beginPath()
    for (let x = 0; x < 230; x++) g[x ? 'lineTo' : 'moveTo'](x, y + f(x))
    g.stroke()
  }
  trace(34, '#35e06f', (x) => (x % 46 < 4 ? -22 : x % 46 < 7 ? 12 : Math.sin(x / 9) * 1.5))
  trace(84, '#4fb7ff', (x) => -Math.max(0, Math.sin(((x % 46) / 46) * Math.PI)) * 16)
  trace(134, '#ffd54a', (x) => Math.sin(x / 22) * 9)
  g.font = 'bold 34px sans-serif'
  g.fillStyle = '#35e06f'
  g.fillText('72', 248, 46)
  g.fillStyle = '#4fb7ff'
  g.fillText('99', 248, 98)
  g.fillStyle = '#ffd54a'
  g.font = 'bold 22px sans-serif'
  g.fillText('118/74', 238, 150)
  g.font = '11px sans-serif'
  g.fillStyle = '#7a8a92'
  g.fillText('DEMO · ta’lim uchun', 12, 190)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}

/** Height of the sheet over the body as a function of room x and z; beyond its edge a slope (mm per mm) down from the nearest part of it. */
function bodyMap(pos: Float32Array) {
  const cell = 10,
    level = 0.22,
    slope = 1.1
  const x0 = -900,
    z0 = -700,
    nx = 181,
    nz = 250
  const H = new Float32Array(nx * nz).fill(-1e4)
  for (let k = 0; k < pos.length; k += 3) {
    const i = Math.round((pos[k] - x0) / cell),
      j = Math.round((pos[k + 2] - z0) / cell)
    for (let b = Math.max(0, j - 1); b <= Math.min(nz - 1, j + 1); b++)
      for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) H[b * nx + a] = Math.max(H[b * nx + a], pos[k + 1])
  }
  // Near the body the sheet is held up and stays almost level (a hand's breadth or two), then it falls.
  for (let pass = 0; pass < 20; pass++) {
    const o = H.slice()
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i
        const side = Math.max(o[k - 1], o[k + 1], o[k - nx], o[k + nx]) - level * cell
        const corner = Math.max(o[k - nx - 1], o[k - nx + 1], o[k + nx - 1], o[k + nx + 1]) - level * cell * Math.SQRT2
        H[k] = Math.max(o[k], side, corner)
      }
  }
  // Two sweeps of a chamfer transform spread the heights outwards.
  const from = (k: number, i: number, j: number, di: number, dj: number) => {
    const a = i + di,
      b = j + dj
    if (a >= 0 && a < nx && b >= 0 && b < nz) H[k] = Math.max(H[k], H[b * nx + a] - slope * cell * Math.hypot(di, dj))
  }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++)
      for (const [a, b] of [
        [-1, 0],
        [-1, -1],
        [0, -1],
        [1, -1],
      ])
        from(j * nx + i, i, j, a, b)
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--)
      for (const [a, b] of [
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
      ])
        from(j * nx + i, i, j, a, b)
  return (x: number, z: number) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / cell)),
      fz = Math.min(nz - 1.001, Math.max(0, (z - z0) / cell))
    const i = Math.floor(fx),
      j = Math.floor(fz),
      a = fx - i,
      b = fz - j
    const k = j * nx + i
    return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + nx] * (1 - a) + H[k + nx + 1] * a) * b
  }
}

export class OperatingRoom {
  /** Room frame → atlas scene (see the file header). Add this, and only this, to the scene. */
  readonly group = new T.Group()
  /** Lights live in scene space (a hemisphere light's direction is a world direction). */
  readonly lights = new T.Group()
  readonly scalp: Scalp
  /** The real head (RL-B B-2) or null: the procedural scalp stands in until its files are there. */
  readonly head: HeadAsset | null
  /** Uniforms of the real skin (shaved field, hair colour, detail); null on the procedural scalp. */
  skinUniforms: SkinUniforms | null = null
  /** Volumetric hair and eyebrows (RL-B3), children of the scalp mesh; null on the procedural scalp. */
  hair: HeadHair | null = null
  /** Which clamp sites are in use; `clampSite` is null while the drape covers them. */
  clampSite: PinSite | null = 'standard'
  private hairOn = true
  private shaved = false
  private skull: T.BufferGeometry[]
  readonly scalpMesh: T.Mesh<T.BufferGeometry, T.MeshPhysicalMaterial>
  /** Head centre in room-frame mm and the table-end origin in scene mm. */
  readonly origin = new T.Vector3()
  /**
   * Turn of the head to the patient's left, degrees (0 = face up). The head and the brain keep their atlas coordinates: the room, the table
   * and the body turn the other way about the neck's axis, and the skin of the neck twists between the two.
   */
  headTurn = 0
  /** The room's up (away from the floor) in scene axes. */
  readonly up = new T.Vector3(0, 0, 1)
  /** After the room has turned: the camera's up and the surgeon's shoulders follow. */
  onTurn: (() => void) | null = null
  private neck: NeckTwist | null = null
  private sheet!: T.Mesh
  private drapeMat!: T.MeshStandardMaterial
  private lampPos = new T.Vector3()
  private body!: (x: number, z: number) => number
  /** Pin tips on the skull (room frame): one side single, the other side double, as the Mayfield clamp. */
  pins: T.Vector3[] = []
  private mayfield: Record<PinSite, { group: T.Group; pins: T.Vector3[] }>
  private hemi: T.HemisphereLight
  private spot: T.SpotLight
  private cone: T.Mesh
  private lampGlow: T.MeshStandardMaterial
  private screen!: T.MeshBasicMaterial
  private walls: T.MeshStandardMaterial[] = []
  private disposables: { dispose: () => void }[] = []
  private skin: Skin = 'on'
  private theme: RoomTheme = 'dark'
  private lampOn = true

  constructor(skull: T.BufferGeometry[], head: HeadAsset | null = null) {
    this.head = head
    this.skull = skull
    this.scalp = head ? headScalp(head, skull) : buildScalp(skull)
    const { centre, box, thickness } = this.scalp
    // Table-top plane just under the occiput; head end of the table a little above the shoulders.
    const zTable = box.min.z - thickness - 35
    const yHead = this.scalp.chinY - 6 - 224 + 40
    this.origin.set(centre.x, yHead, zTable)
    this.placeRoom()
    this.group.name = 'operating-room'

    const hc = this.toRoom(centre)
    this.buildShell()
    this.buildTable()
    this.drapeMat = this.mat('#2f8a8c', { roughness: 0.95, side: T.DoubleSide })
    this.buildDrape()
    this.buildProps()
    this.scalpMesh = this.buildScalpMesh()
    this.mayfield = { standard: this.buildMayfield(hc, PINS.standard), lateral: this.buildMayfield(hc, PINS.lateral) }
    this.setPins('standard')
    const lamp = this.buildLamp(hc)
    this.hemi = lamp.hemi
    this.spot = lamp.spot
    this.cone = lamp.cone
    this.lampGlow = lamp.glow
    this.screen = lamp.screen
    this.aimLamp()

    this.group.traverse((o) => {
      if (o !== this.scalpMesh && (o as T.Mesh).isMesh) noRay(o)
    })
    if (head) this.neck = new NeckTwist(this.scalp.geometry)
    this.setTheme('dark')
  }

  /** The room's pose for the present turn: supine (scene z up), then turned about the vertical axis of the neck. */
  private placeRoom() {
    const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -T.MathUtils.degToRad(this.headTurn))
    const axis = new T.Vector3(this.scalp.centre.x, 0, NECK_AXIS_Z)
    this.group.quaternion.setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2).premultiply(q)
    this.group.position.copy(this.origin).sub(axis).applyQuaternion(q).add(axis)
    this.up.set(0, 0, 1).applyQuaternion(q)
  }

  /** Lift a scene point onto the covered body and table if it is below them: a sheet laid over both falls off their edges in a slope. */
  overBody(p: T.Vector3, gap: number) {
    const q = this.group.worldToLocal(p.clone())
    const y = this.body(q.x, q.z) + gap
    return q.y < y ? p.addScaledVector(this.up, y - q.y) : p
  }

  /** Turn the head to the patient's left by `deg` (only on the real head: the procedural one has no neck to twist). */
  setTurn(deg: number) {
    if (!this.neck || deg === this.headTurn) return
    this.headTurn = deg
    this.placeRoom()
    this.neck.set(deg)
    this.sheet.removeFromParent()
    this.sheet.geometry.dispose()
    this.buildDrape()
    const hc = this.toRoom(this.scalp.centre)
    for (const site of Object.keys(this.mayfield) as PinSite[]) {
      this.mayfield[site].group.removeFromParent()
      this.mayfield[site].group.traverse((o) => (o as T.Mesh).geometry?.dispose())
      this.mayfield[site] = this.buildMayfield(hc, PINS[site])
      this.mayfield[site].group.traverse(noRay)
    }
    this.setPins(this.clampSite)
    this.aimLamp()
    this.onTurn?.()
  }

  /** Room frame → scene. */
  toScene(p: T.Vector3) {
    return p.clone().applyMatrix4(this.matrix())
  }
  toRoom(p: T.Vector3) {
    return p.clone().applyMatrix4(this.matrix().invert())
  }
  private matrix() {
    this.group.updateMatrixWorld(true)
    return this.group.matrixWorld.clone()
  }

  private mat(color: string | number, o: Partial<T.MeshStandardMaterialParameters> = {}) {
    const m = new T.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o })
    this.disposables.push(m)
    return m
  }
  private add<G extends T.BufferGeometry>(geo: G, mat: T.Material, pos: [number, number, number], parent: T.Object3D = this.group) {
    const m = new T.Mesh(geo, mat)
    m.position.set(...pos)
    this.disposables.push(geo)
    parent.add(m)
    return m
  }

  private buildShell() {
    const { x, zMin, zMax, ceiling } = ROOM
    const floorY = -TABLE_HEIGHT
    const w = x * 2,
      d = zMax - zMin,
      h = ceiling - floorY
    const floorTex = tileTexture('#8a949b', '#6f787f', 1, 256, 10)
    floorTex.repeat.set(w / 600, d / 600)
    const wallTexA = tileTexture('#9fb4b8', '#8aa0a5', 2, 256, 8)
    const wallTexB = wallTexA.clone()
    wallTexA.repeat.set(d / 600, h / 600)
    wallTexB.repeat.set(w / 600, h / 600)
    this.disposables.push(floorTex, wallTexA, wallTexB)
    const floor = this.mat(0xffffff, { map: floorTex, roughness: 0.32 })
    const wallA = this.mat(0xffffff, { map: wallTexA, roughness: 0.55 })
    const wallB = this.mat(0xffffff, { map: wallTexB, roughness: 0.55 })
    const ceil = this.mat('#cfd6da', { roughness: 0.9 })
    this.walls = [floor, wallA, wallB, ceil]
    const cz = (zMin + zMax) / 2
    const plane = (mat: T.Material, wd: number, ht: number, pos: [number, number, number], rot: [number, number, number]) => {
      const m = this.add(new T.PlaneGeometry(wd, ht), mat, pos)
      m.rotation.set(...rot)
      return m
    }
    plane(floor, w, d, [0, floorY, cz], [-Math.PI / 2, 0, 0])
    plane(ceil, w, d, [0, ceiling, cz], [Math.PI / 2, 0, 0])
    plane(wallA, d, h, [-x, (ceiling + floorY) / 2, cz], [0, Math.PI / 2, 0])
    plane(wallA, d, h, [x, (ceiling + floorY) / 2, cz], [0, -Math.PI / 2, 0])
    plane(wallB, w, h, [0, (ceiling + floorY) / 2, zMin], [0, 0, 0])
    plane(wallB, w, h, [0, (ceiling + floorY) / 2, zMax], [0, Math.PI, 0])
    // Ceiling light panels (they carry the "bright room" look in the light theme).
    const panel = this.mat(0xffffff, { emissive: new T.Color(0xffffff), emissiveIntensity: 0.9 })
    this.walls.push(panel)
    for (const px of [-1300, 1300])
      for (const pz of [-1400, 500, 2400]) {
        const m = this.add(new T.BoxGeometry(1100, 12, 600), panel, [px, ceiling - 6, pz])
        m.name = 'ceiling-panel'
      }
  }

  private buildTable() {
    const steel = this.mat('#b9c1c8', { metalness: 0.7, roughness: 0.38 })
    const pad = this.mat('#2c4a5a', { roughness: 0.7 })
    const L = 1950,
      W = 620
    // The shoulders lie on the table's head end; the head itself is held free of it by the clamp.
    const z0 = TABLE_HEAD
    this.add(new RoundedBoxGeometry(W, 60, L, 3, 22), pad, [0, -30, z0 + L / 2])
    this.add(new T.BoxGeometry(W - 40, 56, L - 80), steel, [0, -88, z0 + L / 2])
    // Pedestal and base.
    this.add(new T.BoxGeometry(300, TABLE_HEIGHT - 190, 420), steel, [0, -(TABLE_HEIGHT - 190) / 2 - 116, 900])
    this.add(new RoundedBoxGeometry(900, 70, 1200, 3, 20), this.mat('#2b3138', { roughness: 0.5, metalness: 0.4 }), [0, -TABLE_HEIGHT + 35, 900])
    // Side rails with 100 mm marks: the table is also a ruler.
    const rail = this.mat('#d5dade', { metalness: 0.85, roughness: 0.3 })
    for (const s of [-1, 1]) this.add(new T.BoxGeometry(14, 22, L - 120), rail, [s * (W / 2 + 12), -70, z0 + L / 2])
    const mark = this.mat('#1d2a33', { roughness: 0.8 })
    for (let z = 100; z < L - 120; z += 100) for (const s of [-1, 1]) this.add(new T.BoxGeometry(2, 1, z % 500 === 0 ? 16 : 8), mark, [s * (W / 2 - 18), 0.6, z0 + z])
  }

  /**
   * The body under a sheet from the collar bones to the feet: one cloth laid over the shoulders of the head mesh (never through them), a
   * simple body under it, hanging over the table's sides.
   */
  private buildDrape() {
    const nx = 96,
      nz = 150,
      half = 352,
      zEnd = 1660
    const ss = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
      return t * t * (3 - 2 * t)
    }
    const skin = this.head ? (this.scalp.geometry as T.BufferGeometry & { boundsTree?: MeshBVH }).boundsTree : undefined
    const w = nx + 1
    const X = new Float32Array(w * (nz + 1)),
      Z = X.slice(),
      H = X.slice(),
      min = X.slice()
    const ray = new T.Ray(new T.Vector3(), this.up.clone().negate())
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const k = j * w + i
        const x = (i / nx - 0.5) * 2 * half
        // The hem runs under the throat and comes up over the shoulders.
        const z0 = -118 - 66 * ss(70, 165, Math.abs(x))
        const t = j / nz
        const z = z0 + (zEnd - z0) * (0.35 * t + 0.65 * t * t)
        const chest = 205 - 45 * ss(500, 900, z) - 35 * ss(900, 1500, z)
        const wide = 235 - 40 * ss(600, 1400, z)
        const q = Math.min(1, Math.abs(x) / wide)
        const body = chest * ss(-190, 60, z) * Math.pow(1 - Math.pow(q, 2.6), 1 / 2.6)
        let floor = 3
        if (skin && z < 80) {
          const p = this.toScene(new T.Vector3(x, 400, z))
          ray.origin.copy(p)
          const hit = skin.raycastFirst(ray, T.DoubleSide)
          if (hit) floor = Math.max(floor, 400 - hit.distance + 4)
        }
        X[k] = x
        Z[k] = z
        min[k] = floor
        H[k] = Math.max(body, floor)
      }
    // A cell of the sheet must clear the skin between its corners too: each vertex takes the highest floor of its neighbours.
    const near = min.slice()
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        let top = 0
        for (let b = Math.max(0, j - 2); b <= Math.min(nz, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(nx, i + 2); a++) top = Math.max(top, near[b * w + a])
        min[j * w + i] = top
        H[j * w + i] = Math.max(H[j * w + i], top)
      }
    // Cloth does not follow hollows: blur, and lift back over whatever is under it.
    for (let pass = 0; pass < 14; pass++) {
      const o = H.slice()
      for (let j = 0; j <= nz; j++)
        for (let i = 0; i <= nx; i++) {
          const at = (a: number, b: number) => o[Math.min(nz, Math.max(0, b)) * w + Math.min(nx, Math.max(0, a))]
          H[j * w + i] = Math.max(min[j * w + i], (at(i, j) * 2 + at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1)) / 6)
        }
    }
    const pos = new Float32Array(w * (nz + 1) * 3)
    for (let k = 0; k < X.length; k++) {
      const ax = Math.abs(X[k])
      // Past the table's edge the sheet hangs down, in soft folds.
      const hang = ss(305, 330, ax)
      const fold = Math.sin(Z[k] * 0.045 + Math.sin(Z[k] * 0.011) * 2)
      const soft = 2.2 * Math.sin(Z[k] * 0.021 + X[k] * 0.03) * ss(0, 160, Z[k])
      pos[k * 3] = X[k] > 0 ? Math.min(X[k], 326) + hang * fold * 7 : Math.max(X[k], -326) - hang * fold * 7
      pos[k * 3 + 1] = H[k] + Math.max(0, soft) - hang * (60 + (ax - 305) * 4)
      pos[k * 3 + 2] = Z[k]
    }
    this.body = bodyMap(pos)
    const index: number[] = []
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * w + i
        index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
      }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    geo.setIndex(index)
    geo.computeVertexNormals()
    const sheet = this.add(geo, this.drapeMat, [0, 0, 0])
    noRay(sheet)
    sheet.name = 'drape-body'
    sheet.receiveShadow = true
    this.sheet = sheet
  }

  private buildProps() {
    const steel = this.mat('#c6cdd3', { metalness: 0.75, roughness: 0.35 })
    const grey = this.mat('#59636b', { roughness: 0.55 })
    // Mayo stand with an instrument tray (beside the surgeon, at the table's right).
    const mx = 820,
      mz = -300
    this.add(new T.CylinderGeometry(16, 16, 700, 16), steel, [mx, -TABLE_HEIGHT + 350, mz])
    this.add(new T.CylinderGeometry(230, 230, 40, 32), grey, [mx, -TABLE_HEIGHT + 20, mz])
    this.add(new T.BoxGeometry(520, 18, 380), steel, [mx, -TABLE_HEIGHT + 720, mz])
    for (let i = 0; i < 6; i++)
      this.add(new T.BoxGeometry(150 + (i % 3) * 20, 7, 12), steel, [mx - 150 + i * 52, -TABLE_HEIGHT + 738, mz - 90 + (i % 2) * 70]).rotation.y = i * 0.13
    // Anaesthesia cart behind the head, with a vitals monitor.
    const cx = -420,
      cz = -1250
    this.add(new RoundedBoxGeometry(700, 900, 560, 3, 24), this.mat('#d8dde0', { roughness: 0.5 }), [cx, -TABLE_HEIGHT + 450, cz])
    this.add(new T.BoxGeometry(660, 10, 520), grey, [cx, -TABLE_HEIGHT + 905, cz])
    this.add(new T.BoxGeometry(430, 300, 40), grey, [cx, -TABLE_HEIGHT + 1090, cz - 100])
    const screenMat = new T.MeshBasicMaterial({ map: monitorTexture(), toneMapped: false })
    this.disposables.push(screenMat, screenMat.map!)
    const scr = this.add(new T.PlaneGeometry(390, 244), screenMat, [cx, -TABLE_HEIGHT + 1090, cz - 79])
    scr.rotation.y = Math.PI
    this.screen = screenMat
    // Instrument table at the foot end.
    this.add(new T.BoxGeometry(1100, 30, 600), steel, [-900, -TABLE_HEIGHT + 800, 2500])
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.add(new T.CylinderGeometry(18, 18, 800, 12), steel, [-900 + sx * 500, -TABLE_HEIGHT + 400, 2500 + sz * 260])
  }

  private buildScalpMesh() {
    if (this.head) {
      const { material, uniforms } = skinMaterial()
      this.skinUniforms = uniforms
      this.disposables.push(material, this.scalp.geometry)
      const mesh = new T.Mesh(this.scalp.geometry, material)
      mesh.name = 'scalp'
      mesh.castShadow = mesh.receiveShadow = true
      const crown = this.scalp.surfaceAt(new T.Vector3(0.05, 0.9, -0.45))
      this.hair = new HeadHair(this.scalp.geometry, uniforms, crown)
      mesh.add(this.hair.group)
      return mesh
    }
    const material = new T.MeshPhysicalMaterial({
      color: '#d9a690',
      roughness: 0.6,
      metalness: 0,
      sheen: 0.35,
      sheenColor: new T.Color('#ffd8c8'),
      sheenRoughness: 0.6,
      side: T.FrontSide,
    })
    this.disposables.push(material, this.scalp.geometry)
    const mesh = new T.Mesh(this.scalp.geometry, material)
    mesh.name = 'scalp'
    // The scalp geometry is in scene space already: it sits outside the (rotated) room group.
    return mesh
  }

  /** Which side of the head the clamp leaves free: `lateral` keeps the right temple and forehead clear for a frontotemporal flap; null hides it. */
  setPins(site: PinSite | null) {
    for (const [k, m] of Object.entries(this.mayfield)) m.group.visible = k === site
    if (site) this.pins = this.mayfield[site].pins
    this.clampSite = site
    this.applyHair()
  }

  /**
   * Hair on the head or the whole head shaved and cleaned for the operation; `volume` is off while a field is open (hair must not
   * stand through the drape or the wound). Eyebrows stay on until the drape covers them. `strip`: the patch clipped round a burr hole
   * (a scalp point, scene mm); none until an operation is chosen.
   */
  setHair(shaved: boolean, volume = true, strip: T.Vector3 | null = null) {
    this.shaved = shaved
    this.hairOn = volume
    if (this.skinUniforms) {
      this.skinUniforms.uShave.value.set(strip?.x ?? 0, strip?.y ?? 0, strip?.z ?? 0, strip ? SHAVED_STRIP_MM : 0)
    }
    this.applyHair()
  }
  get isShaved() {
    return this.shaved
  }
  private applyHair() {
    if (!this.hair || !this.skinUniforms) return
    this.skinUniforms.uShaved.value = this.shaved ? 1 : 0
    const bare = this.skin === 'on' && this.clampSite !== null
    this.hair.hair.visible = bare && this.hairOn && !this.shaved
    this.hair.brows.visible = this.hair.lids.visible = bare
  }

  /** Mayfield-type skull clamp: one pin against a pair on a rocker arm, a C-frame round the free side of the head, a post to the table. */
  private buildMayfield(hc: T.Vector3, dirs: T.Vector3[]) {
    const group = new T.Group()
    group.name = 'mayfield'
    this.group.add(group)
    const steel = this.mat('#aeb6be', { metalness: 0.85, roughness: 0.33 })
    const dark = this.mat('#4b525a', { metalness: 0.6, roughness: 0.45 })
    const pinMat = this.mat('#e8ecef', { metalness: 0.9, roughness: 0.2 })
    const up = new T.Vector3(0, 1, 0)
    const rod = (from: T.Vector3, to: T.Vector3, r0: number, r1: number, mat: T.Material, seg = 18) => {
      const m = this.add(new T.CylinderGeometry(r1, r0, from.distanceTo(to), seg), mat, [0, 0, 0], group)
      m.position.copy(from).add(to).multiplyScalar(0.5)
      m.quaternion.setFromUnitVectors(up, to.clone().sub(from).normalize())
      return m
    }
    // Tips rest on the outer table (the pin goes through the scalp and bites about a millimetre of bone).
    const geos = this.skull.map((geometry) => ({ geometry }))
    const pins = dirs.map((d) => {
      const c = boneColumn(geos, this.scalp.centre, d)
      return this.toRoom(c ? c.point : this.scalp.surfaceAt(d))
    })
    const mid = pins[1].clone().add(pins[2]).multiplyScalar(0.5)
    // The clamp squeezes along one line: from the single pin to the middle of the pair.
    const axis = pins[0].clone().sub(mid).normalize()
    const holders: T.Vector3[] = []
    for (const [i, tip] of pins.entries()) {
      const out = tip.clone().sub(hc).normalize()
      // Pins lie between the local normal and the line of force, as on the real clamp.
      const d = out.add(axis.clone().multiplyScalar(i ? -0.9 : 0.9)).normalize()
      const at = (mm: number) => tip.clone().addScaledVector(d, mm)
      rod(at(-0.8), at(9), 0.15, 2.4, pinMat, 14)
      rod(at(9), at(30), 2.4, 2.4, pinMat, 14)
      rod(at(26), at(31), 6.5, 6.5, dark, 24)
      rod(at(31), at(i ? 50 : 84), i ? 7.5 : 8.5, i ? 7.5 : 8.5, steel, 24)
      holders.push(at(i ? 50 : 70))
      // The single pin carries the force screw: a knurled knob with its gauge rings.
      if (!i) {
        rod(at(84), at(104), 13, 13, dark, 10)
        for (const mm of [72, 76, 80]) rod(at(mm), at(mm + 1), 8.9, 8.9, dark, 24)
      }
    }
    // Rocker arm joining the pair, its pivot carried by the frame.
    rod(holders[1], holders[2], 6, 6, steel)
    for (const h of holders.slice(1)) this.add(new T.SphereGeometry(8.5, 20, 14), steel, h.toArray(), group)
    const pivot = holders[1].clone().add(holders[2]).multiplyScalar(0.5)
    const back = pivot.clone().addScaledVector(axis, -16)
    rod(pivot, back, 10, 10, dark, 24)
    // C-frame: from the single pin to the pivot round the side away from the pins' own plane (the side that is not operated on).
    const a = holders[0].clone().sub(hc),
      b = back.clone().sub(hc)
    const lateral = dirs === PINS.lateral
    const side = lateral ? this.toRoom(this.scalp.centre.clone().add(new T.Vector3(1, 0.12, -0.1))).sub(hc) : new T.Vector3(0, -1, 0)
    side.addScaledVector(a.clone().normalize(), -side.dot(a.clone().normalize()) * 0.35).normalize()
    const R = Math.max(a.length(), b.length(), 150)
    const via = (p: T.Vector3, k: number) =>
      p
        .clone()
        .normalize()
        .multiplyScalar(1 - k)
        .addScaledVector(side, k)
        .normalize()
        .multiplyScalar(R)
        .add(hc)
    const pts = [holders[0], via(a, 0.3), via(a, 0.65), hc.clone().addScaledVector(side, R), via(b, 0.65), via(b, 0.3), back]
    const curve = new T.CatmullRomCurve3(pts, false, 'centripetal')
    this.add(new T.TubeGeometry(curve, 72, 8, 14, false), steel, [0, 0, 0], group)
    // Base: a toothed joint on the frame, and the arm to the clamp block at the table's head end.
    const joint = hc.clone().addScaledVector(side, R)
    this.add(new T.SphereGeometry(13, 24, 16), dark, joint.toArray(), group)
    const block = new T.Vector3(lateral ? 90 : 0, -42, TABLE_HEAD - 30)
    const elbow = lateral ? new T.Vector3(joint.x, -20, joint.z * 0.85) : joint.clone().lerp(block, 0.5)
    rod(joint, elbow, 8, 8, steel)
    this.add(new T.SphereGeometry(11, 20, 14), dark, elbow.toArray(), group)
    rod(elbow, block, 8, 8, steel)
    this.add(new RoundedBoxGeometry(110, 46, 90, 2, 8), steel, [block.x, -52, TABLE_HEAD - 10], group)
    return { group, pins }
  }

  private buildLamp(hc: T.Vector3) {
    // Lamp head over the head end, arm to the ceiling; a spot light and a faint visible cone.
    const lampPos = this.lampPos.set(hc.x + 120, hc.y + 1050, hc.z + 350)
    const body = this.mat('#dfe4e8', { roughness: 0.4, metalness: 0.3 })
    const glow = this.mat('#fff6e6', { emissive: new T.Color('#fff1d6'), emissiveIntensity: 2.2, roughness: 0.4 })
    const head = this.add(new T.CylinderGeometry(300, 300, 50, 48), body, [lampPos.x, lampPos.y, lampPos.z])
    this.add(new T.CylinderGeometry(260, 260, 8, 48), glow, [lampPos.x, lampPos.y - 27, lampPos.z])
    this.add(new T.CylinderGeometry(18, 18, ROOM.ceiling - lampPos.y, 12), body, [lampPos.x, (ROOM.ceiling + lampPos.y) / 2, lampPos.z])
    void head
    const len = this.lampAxis().from.distanceTo(this.lampAxis().to) + 80
    const spot = new T.SpotLight(0xfff0d9, 3.4, 0, 0.2, 0.55, 0)
    // Soft shadows of the face on itself (only the head casts; the renderer's shadow map is switched on with the room).
    spot.castShadow = true
    spot.shadow.mapSize.set(2048, 2048)
    spot.shadow.camera.near = 600
    spot.shadow.camera.far = 1800
    spot.shadow.bias = -0.0004
    spot.shadow.normalBias = 1.2
    spot.shadow.radius = 4
    // The lamp and the head move only when the head is turned (`aimLamp`): the shadow map is not drawn every frame.
    spot.shadow.autoUpdate = false
    const hemi = new T.HemisphereLight(0xdde9ee, 0x3a4248, 0.5)
    this.lights.add(spot, spot.target, hemi)
    // The visible cone: additive, a gradient from the lamp to the table.
    const radius = Math.tan(0.2) * len
    const geo = new T.ConeGeometry(radius, len, 40, 1, true)
    this.disposables.push(geo)
    const cm = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: { k: { value: 0.1 } },
      vertexShader:
        'varying float vY; varying vec3 vN; void main(){ vY = position.y; vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: `uniform float k; varying float vY; varying vec3 vN;
        void main(){ float t = clamp(0.5 - vY/${len.toFixed(1)}, 0.0, 1.0); float a = k*(1.0-t*0.85)*smoothstep(0.0,0.08,t);
        gl_FragColor = vec4(vec3(1.0,0.93,0.8)*a, a); }`,
    })
    this.disposables.push(cm)
    const cone = new T.Mesh(geo, cm)
    cone.raycast = () => {}
    cone.renderOrder = 6
    this.lights.add(cone)
    return { spot, hemi, cone, glow, screen: this.screen }
  }

  /** The lamp hangs in the room, its beam ends on the head (scene mm). */
  private lampAxis() {
    return { from: this.toScene(this.lampPos), to: this.scalp.centre.clone().add(new T.Vector3(0, 10, 18)) }
  }
  private aimLamp() {
    const { from, to } = this.lampAxis()
    this.spot.position.copy(from)
    this.spot.target.position.copy(to)
    this.spot.shadow.needsUpdate = true
    this.hemi.position.copy(this.up)
    const dir = to.clone().sub(from)
    const len = dir.length() + 80
    dir.normalize()
    this.cone.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), dir)
    this.cone.position.copy(from).addScaledVector(dir, len / 2)
  }

  /** Dark theme: a dim room lit by the lamp; light theme: a bright room. */
  setTheme(theme: RoomTheme) {
    this.theme = theme
    const dark = theme === 'dark'
    this.hemi.intensity = dark ? 0.34 : 0.6
    this.spot.intensity = this.lampOn ? (dark ? 3.4 : 1.5) : 0
    ;(this.cone.material as T.ShaderMaterial).uniforms.k.value = this.lampOn ? (dark ? 0.1 : 0.05) : 0
    this.lampGlow.emissiveIntensity = this.lampOn ? 2.2 : 0.05
    for (const m of this.walls) {
      if (m.emissive && m.emissive.getHex() === 0xffffff) m.emissiveIntensity = dark ? 0.5 : 0.9
      else m.color.set(dark ? '#8f9aa0' : '#ffffff')
    }
    this.clearColor = dark ? '#05070a' : '#dfe6ea'
  }
  clearColor = '#05070a'
  /** Scale factor for the scene's image-based lighting while the room is on. */
  get envIntensity() {
    return this.theme === 'dark' ? 0.2 : 0.35
  }

  setLamp(on: boolean) {
    this.lampOn = on
    this.setTheme(this.theme)
  }

  /** The scalp: opaque, a ghost that shows the skull through it, or off. */
  setSkin(skin: Skin) {
    this.skin = skin
    const m = this.scalpMesh.material
    m.transparent = skin === 'ghost'
    m.opacity = skin === 'ghost' ? 0.2 : 1
    m.depthWrite = skin !== 'ghost'
    m.needsUpdate = true
    this.scalpMesh.visible = skin === 'on' || skin === 'ghost'
    this.scalpMesh.renderOrder = skin === 'ghost' ? 4 : 0
    this.applyHair()
  }
  get skinMode() {
    return this.skin
  }

  dispose() {
    this.hair?.dispose()
    for (const d of this.disposables) d.dispose()
    this.group.removeFromParent()
    this.lights.removeFromParent()
    this.scalpMesh.removeFromParent()
  }
}
