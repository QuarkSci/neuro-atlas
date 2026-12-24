import * as T from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import { PARTS, PART_BY_ID } from '@/data'
import { CORRIDOR_TINT, VESSEL_OVERLAY } from '@/data/colours'
import { mniToScene, sceneToMni, type Mni } from '@/or/types'
import { sceneWorld } from '@/or/evd/world'
import { useAtlas } from '@/store/useAtlas'
import { useCorridor } from '@/store/useCorridor'
import type { BrainScene } from './BrainScene'
import { autoEntry, beyond, heartOf } from './corridorAuto'
import { along, analyse, cutPlane, tubeShares, type CorridorPath, type CorridorWorld } from './corridor'

/** Vessels are drawn in 3D only this close to the path: farther ones would hide the cut. */
const DRAWN = 13
const v3 = (p: Mni) => new T.Vector3(...mniToScene(p))
const Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1)

const flat = (color: string, opacity: number) =>
  new T.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false, side: T.DoubleSide })

/** Everything drawn for the corridor: the tube down to the current depth, the way ahead, the target and the vessels near by. */
class CorridorDrawing {
  readonly group = new T.Group()
  private vessels = new T.Group()
  private tube = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 48, 1, true), flat('#ffffff', 0.3))
  private mouth = new T.Mesh(new T.BufferGeometry(), flat('#ffffff', 1))
  private tip = new T.Mesh(new T.BufferGeometry(), flat(CORRIDOR_TINT, 1))
  private disc = new T.Mesh(new T.CircleGeometry(1, 48), flat(CORRIDOR_TINT, 0.3))
  private ahead = new T.InstancedMesh(new T.CylinderGeometry(0.55, 0.55, 1, 12), flat(CORRIDOR_TINT, 1), 80)
  private ball = new T.Mesh(new T.SphereGeometry(1.8, 24, 16), flat(CORRIDOR_TINT, 1))
  private radius = 0

  constructor() {
    this.group.add(this.vessels, this.tube, this.mouth, this.tip, this.disc, this.ahead, this.ball)
    this.tube.renderOrder = 40
    this.ahead.renderOrder = 40
    this.disc.renderOrder = 41
    this.mouth.renderOrder = this.tip.renderOrder = 42
    this.ball.renderOrder = 43
    this.ahead.frustumCulled = false
  }

  private clearVessels() {
    for (const m of this.vessels.children as T.Mesh[]) {
      m.geometry.dispose()
      ;(m.material as T.Material).dispose()
    }
    this.vessels.clear()
  }

  /** The vessels, once per path. */
  setPath(p: CorridorPath) {
    this.clearVessels()
    const at = new T.Matrix4().makeBasis(v3(p.right), v3(p.up), v3(p.dir)).setPosition(v3(p.entry))
    for (const v of p.vessels) {
      if (v.mm >= DRAWN) break
      const keep: number[] = []
      const t = v.tris
      for (let i = 0; i < t.length; i += 9) {
        const x = (t[i] + t[i + 3] + t[i + 6]) / 3,
          y = (t[i + 1] + t[i + 4] + t[i + 7]) / 3,
          z = (t[i + 2] + t[i + 5] + t[i + 8]) / 3
        if (Math.hypot(x, y, z - Math.max(0, Math.min(p.length, z))) < DRAWN) for (let k = 0; k < 9; k++) keep.push(t[i + k])
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(keep, 3))
      g.applyMatrix4(at)
      const m = new T.Mesh(g, flat(VESSEL_OVERLAY[v.system]!, 1))
      m.userData.mm = v.mm
      m.renderOrder = 38
      this.vessels.add(m)
    }
    this.ball.position.copy(v3(p.target))
  }

  /** The tube, for a depth (mm) and a radius. */
  update(p: CorridorPath, depth: number, r: number, open: boolean) {
    for (const m of [this.tube, this.mouth, this.tip, this.disc, this.ahead, this.vessels]) m.visible = open
    if (r !== this.radius) {
      this.radius = r
      for (const [m, w] of [
        [this.mouth, 0.45],
        [this.tip, 0.6],
      ] as const) {
        m.geometry.dispose()
        // A narrow tube keeps a ring one can still see through.
        m.geometry = new T.TorusGeometry(r, Math.min(w, r * 0.28), 12, 64)
      }
      this.disc.scale.set(r, r, 1)
    }
    // A vessel inside the tube is the warning; the rest is context.
    for (const m of this.vessels.children as T.Mesh[]) (m.material as T.MeshBasicMaterial).opacity = m.userData.mm < r ? 1 : 0.5
    const d = v3(p.dir)
    const q = new T.Quaternion().setFromUnitVectors(Y, d)
    const face = new T.Quaternion().setFromUnitVectors(Z, d)
    this.tube.visible = open && depth > 0.05
    this.tube.scale.set(r, Math.max(0.05, depth), r)
    this.tube.position.copy(v3(along(p, depth / 2)))
    this.tube.quaternion.copy(q)
    this.mouth.position.copy(v3(p.entry))
    this.tip.position.copy(v3(along(p, depth)))
    this.disc.position.copy(this.tip.position)
    for (const m of [this.mouth, this.tip, this.disc]) m.quaternion.copy(face)
    let n = 0
    const M = new T.Matrix4()
    for (let t = depth + 1; t < p.length - 1 && n < 80; t += 4) {
      const len = Math.min(p.length - t, 2.2)
      M.compose(v3(along(p, t + len / 2)), q, new T.Vector3(1, len, 1))
      this.ahead.setMatrixAt(n++, M)
    }
    this.ahead.count = n
    this.ahead.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.clearVessels()
    for (const m of [this.tube, this.mouth, this.tip, this.disc, this.ahead, this.ball]) {
      m.geometry.dispose()
      ;(m.material as T.Material).dispose()
    }
    this.ahead.dispose()
  }
}

const SKULL = PARTS.filter((p) => p.system === 'skull' && p.layer === 'gross').map((p) => p.id)

function worldOf(scene: BrainScene): CorridorWorld {
  const w = sceneWorld(scene)
  return {
    tissueAt: (p) => scene.tissueAt(p),
    distanceTo: w.distanceTo,
    raycastSkull: (origin, dir) => w.raycast(SKULL, origin, dir),
    vessels: scene
      .toolTargets()
      .filter(
        (t) =>
          (t.system === 'arteries' || t.system === 'veins') && (t.geometry as T.BufferGeometry & { boundsTree?: MeshBVH }).boundsTree && PART_BY_ID.get(t.id)?.layer === 'gross',
      ),
  }
}

/** Keeps the scene and the corridor store in step while the corridor section is open. Returns the way to undo it. */
export function linkCorridor(scene: BrainScene): () => void {
  let drawing: CorridorDrawing | null = null
  let world: CorridorWorld | null = null
  let on = false
  let wait = 0
  let share = 0
  // What was last worked out, so a store change only redoes what it touches.
  let lineKey = ''
  let cutKey = ''
  let shareKey = ''

  const tap = (x: number, y: number) => {
    const c = useCorridor.getState()
    if (c.pick === 'entry') {
      const hit = scene.pickPoint(x, y)
      if (hit) c.setThrough(sceneToMni([hit.point.x, hit.point.y, hit.point.z]))
      return true
    }
    if (c.pick === 'target') {
      const hit = scene.pickFace(x, y)
      if (hit) c.setTarget(sceneToMni([hit.point.x, hit.point.y, hit.point.z]), hit.id)
      return true
    }
    return false
  }

  const measure = () => {
    const c = useCorridor.getState()
    const key = [...c.through, ...c.target].join()
    if (key === lineKey && !c.aim) return
    if (scene.tissueState !== 'ready') {
      const status = scene.tissueState === 'failed' ? 'failed' : 'loading'
      if (c.status !== status) useCorridor.setState({ status, path: null, shares: [] })
      clearTimeout(wait)
      if (status === 'loading') wait = window.setTimeout(sync, 120)
      return
    }
    world ??= worldOf(scene)
    let path: CorridorPath | null
    if (c.aim) {
      const target = heartOf(world, c.aim)
      path = target && autoEntry(world, target, c.aim)
      lineKey = path ? [...beyond(path), ...path.target].join() : 'none'
      shareKey = ''
      if (path) drawing!.setPath(path)
      useCorridor.setState({ aim: null, path, shares: [], status: path ? 'ready' : 'miss', ...(path ? { through: beyond(path), target: path.target } : {}) })
      return
    }
    lineKey = key
    path = analyse(world, c.through, c.target)
    if (path) drawing!.setPath(path)
    shareKey = ''
    // A line that misses the brain leaves the last good path nowhere to be shown.
    useCorridor.setState({ path, shares: [], status: path ? 'ready' : 'miss' })
  }

  const sync = () => {
    const open = useAtlas.getState().mode === 'corridor'
    if (open !== on) {
      on = open
      if (on) {
        drawing = new CorridorDrawing()
        scene.scene.add(drawing.group)
        scene.tapOverride = tap
        lineKey = cutKey = shareKey = ''
      } else {
        clearTimeout(wait)
        clearTimeout(share)
        if (drawing) scene.scene.remove(drawing.group)
        drawing?.dispose()
        drawing = null
        world = null
        if (scene.tapOverride === tap) scene.tapOverride = null
        scene.setCorridor(false, null)
        useCorridor.setState({ pick: null, path: null, shares: [], status: 'idle' })
      }
    }
    if (!on || !drawing) return
    measure()
    const c = useCorridor.getState()
    drawing.group.visible = !!c.path
    // Choosing an entry needs the whole surface back.
    const whole = c.pick === 'entry' || !c.path
    const key = whole ? 'whole' : lineKey
    if (key !== cutKey) {
      cutKey = key
      if (whole) scene.setCorridor(true, null)
      else {
        const { normal, point, eye } = cutPlane(c.path!)
        // Between the path and the middle of the brain: the path stays large, the brain stays whole.
        const centre = v3(along(c.path!, c.path!.length * 0.55)).lerp(v3([0, -18, 8]), 0.55)
        const box = new T.Box3().setFromCenterAndSize(centre, new T.Vector3(1, 1, 1).multiplyScalar(104))
        const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, point)
        scene.setCorridor(true, {
          plane,
          box,
          dir: eye
            .clone()
            .add(new T.Vector3(0, 0.16, 0))
            .normalize(),
        })
      }
    }
    if (!c.path) return scene.redraw()
    drawing.update(c.path, c.at * c.path.length, c.diameter / 2, !whole)
    const sk = `${lineKey}:${c.diameter}`
    if (sk !== shareKey) {
      shareKey = sk
      clearTimeout(share)
      share = window.setTimeout(() => {
        const n = useCorridor.getState()
        if (world && n.path) useCorridor.setState({ shares: tubeShares(world, n.path, n.diameter / 2) })
      }, 90)
    }
    scene.redraw()
  }

  const offs = [useAtlas.subscribe((s, p) => s.mode !== p.mode && sync()), useCorridor.subscribe(sync)]
  sync()
  return () => {
    for (const off of offs) off()
    clearTimeout(wait)
    clearTimeout(share)
    if (drawing) scene.scene.remove(drawing.group)
    drawing?.dispose()
    if (scene.tapOverride === tap) scene.tapOverride = null
  }
}
