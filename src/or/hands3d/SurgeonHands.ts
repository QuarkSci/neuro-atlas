import * as T from 'three'
import type { BrainScene } from '@/scene/BrainScene'
import type { OperatingRoom } from '../room'
import { loadHandAsset, Hand, REST_ANGLES, type HandAsset, type Quat4 } from './handRig'
import { gloveMaterial, gownMaterial, fade, setFade, MAX_CAPS, type GloveMaterial } from './glove'
import { Sleeve, solveElbow, LOWER } from './arm'
import { INSTRUMENTS, buildInstrument, type Instrument, type InstrumentId } from './instruments'
import { useHands3d } from './useHands3d'
import { HandMetrics } from './handMetrics'
import grips from './grips.json'

/**
 * The surgeon's two gloved hands in the operating room (RL-C1).
 *
 * The ToolEngine owns where the tip is and where it points; this follows it. For every instrument the grip (finger pose and
 * the instrument's place in the hand) was solved offline against the real hand mesh and the instrument's contact shape
 * (pipeline/tools/hand_grips.py) — fingertip pads on the shaft, no skin inside the instrument. At run time only what the
 * room changes is solved: the roll of the hand about the shaft and a slide up the shaft (so the fingers stay above the scalp),
 * and a two-bone arm from a fixed shoulder (so the wrist and elbow fall naturally). Left = mirror of right.
 */

interface State {
  bones: Record<string, Quat4>
  tool: { pos: [number, number, number]; quat: Quat4 }
}
interface GripSet {
  kind: string
  gy: number
  states: Record<string, State>
}
const GRIPS = grips as unknown as Record<string, GripSet>

/** Room offset of the surgeon-view eye from the scalp centre, as in orMode.presetPose('surgeon'). */
const EYE = new T.Vector3(330, 400, -420)
/** Shoulders from the eye: half the shoulder width, below, and behind. */
const SHOULDER = { x: 185, down: 240, back: 70 }
const CLEAR_MM = 3
const MAX_SLIDE: Partial<Record<InstrumentId, number>> = { catheter: 90, probe: 40, drill: 40 }
const Y = new T.Vector3(0, 1, 0)
const DOWN = new T.Vector3(0, 0, -1)
const UI_MS = 120

interface Slot {
  side: 'right' | 'left'
  id: InstrumentId | null
  inst: Instrument | null
  hand: Hand
  sleeve: Sleeve
  bead: T.Mesh
  glove: GloveMaterial
  shoulder: T.Vector3
  other: T.Vector3
  phi: number
  slide: number
  phiFresh: boolean
  /** Tip position of the last full roll search. */
  searched: T.Vector3
  /** Hand-frame landmark points of the current pose, for the clearance test. */
  landmarks: T.Vector3[]
  poseKey: string
  blend: number
  blendTo: number
  tip: T.Vector3
  dir: T.Vector3
  tipTo: T.Vector3
  dirTo: T.Vector3
}

export interface HandsEngine {
  model: T.Group
  distanceTo(id: string, p: T.Vector3): number | null
  isInside(id: string, p: T.Vector3): boolean
  hideModel(hidden: boolean): void
}

export class SurgeonHands {
  readonly group = new T.Group()
  private slots: { dom: Slot; sec: Slot } | null = null
  private gown = gownMaterial()
  private tool: 'off' | 'probe' | 'catheter' | 'drill' = 'off'
  private tip = new T.Vector3()
  private dir = new T.Vector3(0, 0, -1)
  private have = false
  private raf = 0
  private last = 0
  private lastUi = 0
  private asset: HandAsset | null = null
  private disposed = false
  private keys = { b: false, v: false }
  private unsub: () => void
  private room: OperatingRoom
  private scene: BrainScene
  private engine: HandsEngine
  private instCache = new Map<string, Instrument | null>()
  readonly metrics = new HandMetrics()
  private lastSkill = 0
  private rawWrist = new Map<Slot, T.Vector3>()

  constructor(scene: BrainScene, room: OperatingRoom, engine: HandsEngine) {
    this.scene = scene
    this.room = room
    this.engine = engine
    this.group.name = 'surgeon-hands'
    this.group.visible = false
    scene.scene.add(this.group)
    loadHandAsset()
      .then((a) => {
        if (this.disposed) return
        this.asset = a
        this.build()
        // `full`: an instrument picked while the mesh was still loading has not been put in the hand yet.
        this.refresh(true)
      })
      .catch((e) => console.warn('[hands3d] hand asset unavailable:', e))
    window.addEventListener('keydown', this.onKey)
    window.addEventListener('keyup', this.onKey)
    this.unsub = useHands3d.subscribe((s, p) => {
      if (s.held !== p.held || s.second !== p.second || s.dominant !== p.dominant || s.on !== p.on) this.refresh(true)
      else if (s.squeeze !== p.squeeze || s.vent !== p.vent || s.tremor !== p.tremor) this.kick()
    })
  }

  /** The hand mesh is loaded and both hands are built. */
  get ready() {
    return !!this.slots
  }
  /** Nothing is still easing: grips closed, the second hand in its place. */
  get settled() {
    const S = this.slots
    if (!S) return false
    return [S.dom, S.sec].every((s) => !s.id || (Math.abs(s.blendTo - s.blend) < 0.003 && s.tip.distanceToSquared(s.tipTo) < 0.011))
  }

  // ── Setup ────────────────────────────────────────────────────────────

  private shoulders() {
    // The "surgeon" camera is the surgeon's eyes (orMode.presetPose): the shoulders hang under and beside it, so the arms
    // come in from the bottom corners of that view and neither sleeve stands between the eyes and the field.
    const hc = this.room.toRoom(this.room.scalp.centre)
    const eye = hc.clone().add(EYE)
    const ahead = EYE.clone().setY(0).negate().normalize()
    const right = ahead.clone().cross(Y)
    const at = (sx: number) =>
      this.room.toScene(
        eye
          .clone()
          .addScaledVector(right, sx * SHOULDER.x)
          .addScaledVector(ahead, -SHOULDER.back)
          .add(new T.Vector3(0, -SHOULDER.down, 0)),
      )
    return { right: at(1), left: at(-1) }
  }

  private makeSlot(side: 'right' | 'left', sh: { right: T.Vector3; left: T.Vector3 }): Slot {
    const glove = gloveMaterial()
    const hand = new Hand(this.asset!, side === 'left', glove)
    const sleeve = new Sleeve(this.gown)
    const bead = new T.Mesh(new T.TorusGeometry(26.5, 2.6, 10, 40), glove)
    bead.raycast = () => {}
    bead.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), hand.armDir)
    bead.position.copy(hand.cuffAt)
    hand.bones.get('forearm')!.add(bead)
    sleeve.mesh.onBeforeRender = () => this.updateFade()
    this.group.add(hand.root, sleeve.mesh)
    return {
      side,
      id: null,
      inst: null,
      hand,
      sleeve,
      bead,
      glove,
      shoulder: sh[side].clone(),
      other: sh[side === 'right' ? 'left' : 'right'].clone(),
      phi: 0,
      slide: 0,
      phiFresh: true,
      searched: new T.Vector3(),
      landmarks: [],
      poseKey: '',
      blend: 0,
      blendTo: 0,
      tip: new T.Vector3(),
      dir: new T.Vector3(0, 0, -1),
      tipTo: new T.Vector3(),
      dirTo: new T.Vector3(0, 0, -1),
    }
  }

  private build() {
    const sh = this.shoulders()
    this.slots = { dom: this.makeSlot('right', sh), sec: this.makeSlot('left', sh) }
  }

  // ── Input from the ToolEngine ────────────────────────────────────────

  setTool(kind: 'off' | 'probe' | 'catheter' | 'drill') {
    this.tool = kind
    this.metrics.reset()
    this.refresh(true)
  }

  /** Tip and direction of travel (handle → tip), scene mm. */
  follow(tip: T.Vector3, dir: T.Vector3) {
    this.tip.copy(tip)
    this.dir.copy(dir).normalize()
    this.have = true
    this.refresh(false)
  }

  private resolveDom(): InstrumentId | null {
    const st = useHands3d.getState()
    if (!st.on || this.tool === 'off') return null
    return st.held === 'auto' ? this.tool : st.held
  }

  /** One model per physical hand and instrument, so both hands may hold the same kind. */
  private getInst(id: InstrumentId, side: 'right' | 'left') {
    const key = `${side}:${id}` as const
    if (!this.instCache.has(key)) this.instCache.set(key, buildInstrument(id))
    return this.instCache.get(key)!
  }

  /** Re-pick instruments / hands (`full`) and place everything. */
  private refresh(full = false) {
    const S = this.slots
    if (!S) return
    const st = useHands3d.getState()
    const dom = this.resolveDom()
    if (full) {
      const domSide = st.dominant
      const secSide = domSide === 'right' ? 'left' : 'right'
      const sh = this.shoulders()
      for (const [slot, side] of [
        [S.dom, domSide],
        [S.sec, secSide],
      ] as const) {
        slot.shoulder.copy(sh[side])
        slot.other.copy(sh[side === 'right' ? 'left' : 'right'])
      }
      // Both old instruments leave the scene first: a rebuilt hand forgets what it held.
      for (const slot of [S.dom, S.sec]) {
        slot.inst?.group.removeFromParent()
        slot.inst = null
      }
      this.assign(S.dom, dom, domSide)
      this.assign(S.sec, dom && st.second !== 'none' ? (st.second as InstrumentId) : null, secSide)
      this.engine.hideModel(!!dom && st.held !== 'auto')
      S.dom.phiFresh = true
      S.sec.phiFresh = true
    }
    const show = !!dom && this.have
    this.group.visible = show
    if (!show) {
      useHands3d.setState({ info: { wristDeg: 0, slideMm: 0, tris: 0, minClearMm: 0 } })
      this.scene.redraw()
      return
    }
    S.dom.tipTo.copy(this.tip)
    S.dom.dirTo.copy(this.dir)
    S.dom.tip.copy(this.tip)
    S.dom.dir.copy(this.dir)
    this.secondaryTarget(S)
    if (!S.sec.id || S.sec.tip.lengthSq() === 0) {
      S.sec.tip.copy(S.sec.tipTo)
      S.sec.dir.copy(S.sec.dirTo)
    }
    this.syncBlend()
    this.placeAll(true)
    this.kick()
  }

  /** Put an instrument in a hand; the hand mesh follows the role's side (right / left). */
  private assign(slot: Slot, id: InstrumentId | null, side: 'right' | 'left') {
    // Slots are fixed to a physical hand: slot.side is the hand, `side` the role asked for. When they differ we rebuild.
    if (slot.side !== side) {
      this.rebuildHand(slot, side)
    }
    slot.id = id
    slot.poseKey = ''
    slot.hand.root.visible = !!id
    slot.sleeve.mesh.visible = !!id
    if (id) {
      const inst = this.getInst(id, slot.side)
      if (inst) {
        slot.inst = inst
        this.group.add(inst.group)
        inst.group.scale.set(1, 1, slot.side === 'left' ? -1 : 1)
      }
    }
  }

  private rebuildHand(slot: Slot, side: 'right' | 'left') {
    slot.hand.root.removeFromParent()
    slot.glove.dispose()
    slot.hand.dispose()
    slot.sleeve.mesh.removeFromParent()
    slot.sleeve.dispose()
    const sh = this.shoulders()
    const n = this.makeSlot(side, sh)
    Object.assign(slot, n)
  }

  // ── Second hand ──────────────────────────────────────────────────────

  /** The assisting hand brings its instrument in from the side, towards the field, above the scalp. */
  private secondaryTarget(S: { dom: Slot; sec: Slot }) {
    const sec = S.sec
    if (!sec.id) return
    const lat = sec.shoulder.clone().sub(S.dom.shoulder).normalize()
    lat.addScaledVector(this.dir, -lat.dot(this.dir)).normalize()
    // From the assistant side: the handle sits outwards, the tip points in and slightly across.
    const d = this.dir.clone().addScaledVector(lat, -0.62).normalize()
    const tip = this.tip.clone().addScaledVector(lat, 17)
    // Keep the tip just above the skin.
    for (let i = 0; i < 40 && (this.engine.isInside('scalp', tip) || (this.engine.distanceTo('scalp', tip) ?? 9) < 1.5); i++) tip.addScaledVector(d, -1)
    sec.tipTo.copy(tip)
    sec.dirTo.copy(d)
  }

  // ── Grip state ───────────────────────────────────────────────────────

  private stateFor(slot: Slot): { a: State; b: State; t: number } | null {
    if (!slot.id) return null
    const g = GRIPS[slot.id]
    if (!g) return null
    const names = Object.keys(g.states)
    if (names.length === 1) return { a: g.states[names[0]], b: g.states[names[0]], t: 0 }
    // closed / open pairs: bipolar closed = squeezed, suction closed = vent covered.
    return { a: g.states.open, b: g.states.closed, t: slot.blend }
  }

  private syncBlend() {
    const S = this.slots!
    const st = useHands3d.getState()
    S.dom.blendTo = S.dom.id === 'bipolar' ? (st.squeeze || this.keys.b ? 1 : 0) : 0
    // Suction: blend 1 = vent covered by the finger; the key V (or the button) lifts it.
    S.sec.blendTo = S.sec.id === 'suction' ? (st.vent || this.keys.v ? 0 : 1) : 0
    if (S.sec.id === 'suction' && S.sec.blend === 0 && S.sec.poseKey === '') S.sec.blend = 1
  }

  private pose(slot: Slot) {
    const s = this.stateFor(slot)
    if (!s) return null
    const key = `${slot.id}:${slot.blend.toFixed(3)}:${slot.side}`
    const out = { pos: new T.Vector3(), quat: new T.Quaternion() }
    const qa = new T.Quaternion(),
      qb = new T.Quaternion()
    const mir = slot.side === 'left'
    if (key !== slot.poseKey) {
      const q: Record<string, Quat4> = {}
      for (const n of Object.keys(s.a.bones)) {
        qa.set(...s.a.bones[n])
        qb.set(...s.b.bones[n])
        qa.slerp(qb, s.t)
        q[n] = [qa.x, qa.y, qa.z, qa.w]
      }
      slot.hand.setQuats(q) // right-hand convention in; the left hand mirrors it itself
      slot.poseKey = key
      slot.landmarks = this.landmarks(slot)
    }
    // Grip transform: x_hand = R x_tool + t  →  the hand in the tool frame.
    qa.set(...s.a.tool.quat)
    qb.set(...s.b.tool.quat)
    qa.slerp(qb, s.t)
    const pa = new T.Vector3(...s.a.tool.pos),
      pb = new T.Vector3(...s.b.tool.pos)
    pa.lerp(pb, s.t)
    if (mir) {
      qa.set(-qa.x, -qa.y, qa.z, qa.w)
      pa.z = -pa.z
    }
    out.quat.copy(qa).invert()
    out.pos.copy(pa).applyQuaternion(out.quat).negate()
    return out
  }

  /** A few extreme points of the posed hand (hand frame): enough to know whether any finger is in the head. */
  private landmarks(slot: Slot) {
    const pts = slot.hand.sampleLocal([])
    const dirs = [
      [1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [1, -1, 0],
      [1, 0, 1],
      [1, 0, -1],
      [-1, 0, 0],
      [1, -1, 1],
      [1, -1, -1],
      [1, 1, 0],
    ].map((d) => new T.Vector3(...d).normalize())
    const out: T.Vector3[] = []
    for (const d of dirs) {
      let best = pts[0],
        b = -1e9
      for (const p of pts) {
        const k = p.dot(d)
        if (k > b) {
          b = k
          best = p
        }
      }
      out.push(best.clone())
    }
    return out
  }

  // ── Placement ────────────────────────────────────────────────────────

  private clearance(p: T.Vector3) {
    const d = this.engine.distanceTo('scalp', p)
    if (d === null) return 99
    return this.engine.isInside('scalp', p) ? -d : d
  }

  private toolQuat(dir: T.Vector3) {
    return new T.Quaternion().setFromUnitVectors(Y, dir.clone().negate())
  }

  /** Hand matrix in the world for a roll and a slide. */
  private handMatrix(tipP: T.Vector3, tq: T.Quaternion, phi: number, slide: number, H: { pos: T.Vector3; quat: T.Quaternion }, jitter: T.Vector3) {
    const asm = new T.Matrix4().compose(tipP.clone().add(jitter), tq, new T.Vector3(1, 1, 1))
    const local = new T.Matrix4()
      .makeRotationY(phi)
      .multiply(new T.Matrix4().makeTranslation(0, slide, 0))
      .multiply(new T.Matrix4().compose(H.pos, H.quat, new T.Vector3(1, 1, 1)))
    return asm.multiply(local)
  }

  private slideNeeded(slot: Slot, M0: (slide: number) => T.Matrix4, max: number) {
    let s = 0
    for (; s <= max; s += 5) {
      const M = M0(s)
      let ok = true
      for (const p of slot.landmarks) {
        if (this.clearance(p.clone().applyMatrix4(M)) < CLEAR_MM) {
          ok = false
          break
        }
      }
      if (ok) break
    }
    return Math.min(s, max)
  }

  private wristAngle(slot: Slot, M: T.Matrix4) {
    const W = new T.Vector3().setFromMatrixPosition(M)
    const E = solveElbow(slot.shoulder, W, this.pole(slot))
    const f = W.clone().sub(E).normalize()
    const q = new T.Quaternion().setFromRotationMatrix(M)
    const arm = slot.hand.armDir.clone().applyQuaternion(q)
    return Math.acos(Math.min(1, Math.max(-1, arm.dot(f))))
  }

  private pole(slot: Slot) {
    const out = slot.shoulder.clone().sub(slot.other).normalize()
    return DOWN.clone().addScaledVector(out, 0.45)
  }

  private placeAll(search: boolean) {
    const S = this.slots
    if (!S) return
    const t = performance.now() / 1000
    const amp = useHands3d.getState().tremor * 0.15
    const jit = (k: number) => new T.Vector3(Math.sin(t * 57 + k), Math.sin(t * 71 + k * 2.3 + 1), Math.sin(t * 63 + k * 1.7 + 2)).multiplyScalar(amp)
    const info = { wristDeg: 0, slideMm: 0, minClearMm: 99 }
    for (const [slot, k] of [
      [S.dom, 0],
      [S.sec, 1],
    ] as const) {
      if (!slot.id) continue
      const info1 = this.placeSlot(slot, search || slot.phiFresh, jit(k))
      if (slot === S.dom && info1) Object.assign(info, info1)
    }
    this.updateFade()
    let tris = 0
    for (const s of [S.dom, S.sec]) if (s.id) tris += s.hand.meta.tris + 2 * 22 * 43 + 800
    const prevInfo = useHands3d.getState().info
    if (
      Math.abs(prevInfo.wristDeg - info.wristDeg) > 0.5 ||
      Math.abs(prevInfo.slideMm - info.slideMm) > 0.5 ||
      prevInfo.tris !== tris ||
      Math.abs(prevInfo.minClearMm - info.minClearMm) > 0.5
    )
      useHands3d.setState({ info: { ...info, tris } })
    if (search) {
      const rw = this.rawWrist.get(S.dom)
      if (rw) {
        const ow = S.sec.id ? this.rawWrist.get(S.sec) : null
        this.metrics.push(
          S.dom.tip.toArray() as [number, number, number],
          rw.toArray() as [number, number, number],
          S.sec.id ? (S.sec.tip.toArray() as [number, number, number]) : null,
          ow ? (ow.toArray() as [number, number, number]) : null,
          info.wristDeg,
        )
        const now = performance.now()
        if (now - this.lastSkill > 250) {
          this.lastSkill = now
          useHands3d.setState({ skill: this.metrics.snapshot() })
        }
      }
    }
    this.scene.redraw()
  }

  /**
   * Microscope: the line of sight to the tip stays clear — the hands fade inside a cone around it. Runs at placement and
   * again just before drawing, because the camera changes view without the instrument moving.
   */
  private updateFade = () => {
    const S = this.slots
    if (!S) return
    const micro = this.scene.camera.fov < 15
    setFade(micro, [S.dom.glove, S.sec.glove, this.gown])
    if (micro) {
      fade.cam.copy(this.scene.camera.position)
      fade.tip.copy(S.dom.tip)
    }
  }

  private placeSlot(slot: Slot, search: boolean, jitter: T.Vector3) {
    const H = this.pose(slot)
    if (!H || !slot.id) return null
    const tq = this.toolQuat(slot.dir)
    const maxSlide = MAX_SLIDE[slot.id] ?? 28
    const M = (phi: number) => (slide: number) => this.handMatrix(slot.tip, tq, phi, slide, H, new T.Vector3())
    if (search) {
      let best = { cost: 1e9, phi: 0, slide: 0 }
      // The full turn is searched after a change of grip or a big move; a small move only tries the neighbouring rolls
      // (the full search costs ~5000 distance queries, too much for every pointer move).
      const N = 24
      const step = (Math.PI * 2) / N
      const full = slot.phiFresh || slot.searched.distanceTo(slot.tip) > 25
      if (full) slot.searched.copy(slot.tip)
      const phis = full ? Array.from({ length: N }, (_, i) => i * step) : [slot.phi, slot.phi + step, slot.phi - step]
      for (const phi of phis) {
        const s = this.slideNeeded(slot, M(phi), maxSlide)
        const ang = this.wristAngle(slot, M(phi)(s))
        const cost = ang * ang + (s / 30) ** 2 * 0.6 + (this.clearOfSelf(slot, M(phi)(s)) ? 0 : 4)
        if (cost < best.cost) best = { cost, phi, slide: s }
      }
      slot.phi = best.phi
      slot.slide = best.slide
      slot.phiFresh = false
    } else {
      const s = this.slideNeeded(slot, M(slot.phi), maxSlide)
      slot.slide += (s - slot.slide) * (s > slot.slide ? 1 : 0.25)
    }
    const Mw = this.handMatrix(slot.tip, tq, slot.phi, slot.slide, H, jitter)
    // Hand root.
    Mw.decompose(slot.hand.root.position, slot.hand.root.quaternion, slot.hand.root.scale)
    slot.hand.root.updateMatrixWorld(true)
    // Arm.
    const W = new T.Vector3().setFromMatrixPosition(Mw)
    this.rawWrist.set(slot, W.clone().sub(jitter))
    const E = solveElbow(slot.shoulder, W, this.pole(slot))
    const f = W.clone().sub(E).normalize()
    const hq = slot.hand.root.quaternion
    const toward = f.clone().applyQuaternion(hq.clone().invert())
    const wrist = slot.hand.setForearm(toward)
    slot.hand.root.updateMatrixWorld(true)
    const cuff = slot.hand.cuffAt.clone().applyQuaternion(slot.hand.bones.get('forearm')!.quaternion).applyMatrix4(slot.hand.root.matrixWorld)
    slot.sleeve.update(cuff, f, E, slot.shoulder, 26)
    // Instrument.
    if (slot.inst) {
      const g = slot.inst.group
      g.position.copy(slot.tip).add(jitter)
      g.quaternion.copy(tq).multiply(new T.Quaternion().setFromAxisAngle(Y, slot.phi))
      g.scale.set(1, 1, slot.side === 'left' ? -1 : 1)
      g.updateMatrixWorld(true)
      slot.inst.squeeze?.(slot.blend)
    }
    this.setCaps(slot, tq, jitter)
    let minClear = 99
    for (const p of slot.landmarks) minClear = Math.min(minClear, this.clearance(p.clone().applyMatrix4(Mw)))
    void LOWER
    return { wristDeg: (wrist * 180) / Math.PI, slideMm: slot.slide, minClearMm: minClear }
  }

  /** Hand-frame tapered capsules of the held instrument, for the glove's contact flattening (see glove.ts). */
  private capsules(slot: Slot, tq: T.Quaternion, jitter: T.Vector3) {
    const def = INSTRUMENTS[slot.id!]
    const tool = new T.Matrix4().compose(
      slot.tip.clone().add(jitter),
      tq.clone().multiply(new T.Quaternion().setFromAxisAngle(Y, slot.phi)),
      new T.Vector3(1, 1, slot.side === 'left' ? -1 : 1),
    )
    const toHand = slot.hand.root.matrixWorld.clone().invert().multiply(tool)
    const piv = new T.Vector3(...(def.pivot ?? [0, 0, 0]))
    const ang = (def.open ?? 0) * (1 - (slot.id === 'bipolar' ? slot.blend : 0))
    return def.segs.slice(0, MAX_CAPS).map((sg) => {
      let a = new T.Vector3(sg[0], sg[1], sg[2]),
        b = new T.Vector3(sg[3], sg[4], sg[5])
      if (sg[9] && ang) {
        const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), (sg[9] === 'L' ? -1 : 1) * ang)
        a = a.sub(piv).applyQuaternion(q).add(piv)
        b = b.sub(piv).applyQuaternion(q).add(piv)
      }
      return { a: a.applyMatrix4(toHand), b: b.applyMatrix4(toHand), r0: sg[6], r1: sg[7] }
    })
  }

  private setCaps(slot: Slot, tq: T.Quaternion, jitter: T.Vector3) {
    const u = slot.glove.userData.glove
    const caps = this.capsules(slot, tq, jitter)
    caps.forEach((c, i) => {
      u.uCapA.value[i].copy(c.a)
      u.uCapB.value[i].copy(c.b)
      u.uCapR.value[i].set(c.r0, c.r1)
    })
    u.uCapN.value = caps.length
  }

  /** The two hands must not meet: a cheap test on the hand origin distance. */
  private clearOfSelf(slot: Slot, M: T.Matrix4) {
    const S = this.slots!
    const other = slot === S.dom ? S.sec : S.dom
    if (!other.id) return true
    return new T.Vector3().setFromMatrixPosition(M).distanceTo(other.hand.root.position) > 90
  }

  // ── Frame loop (second hand easing, blends, tremor) ──────────────────

  private kick() {
    if (this.raf || this.disposed || !this.group.visible) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private frame = () => {
    this.raf = 0
    const S = this.slots
    if (!S || this.disposed || !this.group.visible) return
    const now = performance.now()
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.syncBlend()
    let busy = useHands3d.getState().tremor > 0
    for (const s of [S.dom, S.sec]) {
      if (!s.id) continue
      const d = s.blendTo - s.blend
      if (Math.abs(d) > 0.002) {
        s.blend += d * (1 - Math.exp(-dt * 16))
        busy = true
      } else s.blend = s.blendTo
    }
    const sec = S.sec
    if (sec.id) {
      const k = 1 - Math.exp(-dt * 10)
      if (sec.tip.distanceToSquared(sec.tipTo) > 0.01 || sec.dir.distanceToSquared(sec.dirTo) > 1e-5) {
        sec.tip.lerp(sec.tipTo, k)
        sec.dir.lerp(sec.dirTo, k).normalize()
        busy = true
      }
    }
    this.placeAll(false)
    if (now - this.lastUi > UI_MS) this.lastUi = now
    if (busy) this.raf = requestAnimationFrame(this.frame)
  }

  private onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    const down = e.type === 'keydown'
    if (e.key === 'b' || e.key === 'B') this.keys.b = down
    else if (e.key === 'v' || e.key === 'V') this.keys.v = down
    else return
    this.kick()
  }

  /** Height of the dominant grip above the tip, mm (for cameras). */
  gripHeight() {
    const id = this.slots?.dom.id
    return id ? (GRIPS[id]?.gy ?? 70) : 70
  }

  /**
   * Check the placed hands against the instruments and the head with every skinned vertex (dev / acceptance script).
   * `insideInstrument`: vertices deeper than 0.3 mm inside the instrument's contact shape; `worstMm` the deepest;
   * `insideScalp`: vertices of the hand under the scalp surface; `tris`: triangles drawn for the hands and sleeves.
   */
  audit() {
    const S = this.slots
    if (!S) return null
    const res: Record<string, unknown> = {}
    const v = new T.Vector3()
    let tris = 0
    for (const [name, slot] of [
      ['dominant', S.dom],
      ['second', S.sec],
    ] as const) {
      if (!slot.id) continue
      const def = INSTRUMENTS[slot.id]
      const tq = this.toolQuat(slot.dir).multiply(new T.Quaternion().setFromAxisAngle(Y, slot.phi))
      const inv = new T.Matrix4().compose(slot.tip, tq, new T.Vector3(1, 1, slot.side === 'left' ? -1 : 1)).invert()
      const piv = new T.Vector3(...(def.pivot ?? [0, 0, 0]))
      const ang = (def.open ?? 0) * (1 - (slot.id === 'bipolar' ? slot.blend : 0))
      const segs = def.segs.map((sg) => {
        let a = new T.Vector3(sg[0], sg[1], sg[2]),
          b = new T.Vector3(sg[3], sg[4], sg[5])
        if (sg[9]) {
          const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), (sg[9] === 'L' ? -1 : 1) * ang)
          a = a.sub(piv).applyQuaternion(q).add(piv)
          b = b.sub(piv).applyQuaternion(q).add(piv)
        }
        return { a, b, r0: sg[6], r1: sg[7] }
      })
      const mesh = slot.hand.mesh
      slot.hand.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      let worst = 0,
        flatInside = 0,
        flatWorst = 0,
        inside = 0,
        scalp = 0,
        minScalp = 99
      const ab = new T.Vector3(),
        ap = new T.Vector3(),
        c = new T.Vector3()
      const n = mesh.geometry.attributes.position.count
      for (let i = 0; i < n; i++) {
        mesh.getVertexPosition(i, v)
        v.applyMatrix4(mesh.matrixWorld)
        const cl = this.clearance(v)
        minScalp = Math.min(minScalp, cl)
        if (cl < 0) scalp++
        v.applyMatrix4(inv)
        const sdf = (p: T.Vector3) => {
          let m = 1e9
          for (const sg of segs) {
            ab.subVectors(sg.b, sg.a)
            ap.subVectors(p, sg.a)
            const t = Math.min(1, Math.max(0, ap.dot(ab) / ab.lengthSq()))
            c.copy(sg.a).addScaledVector(ab, t)
            m = Math.min(m, p.distanceTo(c) - (sg.r0 + (sg.r1 - sg.r0) * t))
          }
          return m
        }
        const d = sdf(v)
        // The same flattening the glove shader does: out of every capsule in turn, to the surface + 0.12 mm.
        for (const sg of segs) {
          ab.subVectors(sg.b, sg.a)
          ap.subVectors(v, sg.a)
          const t = Math.min(1, Math.max(0, ap.dot(ab) / ab.lengthSq()))
          c.copy(sg.a).addScaledVector(ab, t)
          const r = sg.r0 + (sg.r1 - sg.r0) * t + 0.12
          const dv = v.clone().sub(c)
          const dl = dv.length()
          if (dl < r) v.copy(c).addScaledVector(dv, (dl > 1e-5 ? 1 / dl : 0) * r)
        }
        const d2 = sdf(v)
        if (d2 < -0.05) flatInside++
        flatWorst = Math.max(flatWorst, -d2)
        if (d < -0.3) inside++
        worst = Math.max(worst, -d)
      }
      res[name] = {
        instrument: slot.id,
        side: slot.side,
        verts: n,
        insideInstrument: inside,
        worstMm: +worst.toFixed(3),
        afterFlatteningInside: flatInside,
        afterFlatteningWorstMm: +flatWorst.toFixed(3),
        insideScalp: scalp,
        minScalpClearMm: +minScalp.toFixed(2),
        slideMm: +slot.slide.toFixed(1),
        rollDeg: +((slot.phi * 180) / Math.PI).toFixed(0),
      }
      tris += slot.hand.meta.tris
    }
    this.group.traverse((o) => {
      const m = o as T.Mesh
      if (m.isMesh && !(m as T.SkinnedMesh).isSkinnedMesh && m.visible) {
        const g = m.geometry
        tris += (g.index ? g.index.count : g.attributes.position.count) / 3
      }
    })
    res.trianglesTotal = Math.round(tris)
    return res
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('keydown', this.onKey)
    window.removeEventListener('keyup', this.onKey)
    this.unsub()
    this.engine.hideModel(false)
    const S = this.slots
    if (S)
      for (const s of [S.dom, S.sec]) {
        s.hand.dispose()
        s.sleeve.dispose()
        s.bead.geometry.dispose()
        s.glove.dispose()
      }
    for (const i of this.instCache.values()) i?.dispose()
    this.gown.dispose()
    setFade(false, [])
    this.group.removeFromParent()
    void INSTRUMENTS
    void REST_ANGLES
  }
}
