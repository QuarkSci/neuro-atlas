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
const UI_MS = 120
/** A glove fresh from the basin: faintly moist. */
const BASE_WET = 0.22
const ZERO = new T.Vector3()
/** Clearance a driven hand keeps, and how wide the line of sight to the tip should stay free, mm. */
const CLEAR = 1
const SIGHT = 20
/** Points of the forearm behind the wrist with the radius of the sleeve there, mm. */
const ARM: [number, number][] = [
  [55, 31],
  [110, 36],
  [175, 42],
  [240, 44],
]
const ONE = new T.Vector3(1, 1, 1)
/** The back of a hand that may roll about the shaft faces the surgeon at least this much (cosine). */
const FACING = 0.6
/** How far up a round handle a driven hand may move to keep clear, mm. */
const SLIDE_UP = 15
const _q = new T.Vector3()
const _ab = new T.Vector3(),
  _ap = new T.Vector3()
/** Distance of a point from a tapered capsule's surface, mm. */
const capDist = (p: T.Vector3, c: Capsule) => {
  _ab.subVectors(c.b, c.a)
  _ap.subVectors(p, c.a)
  const t = Math.min(1, Math.max(0, _ap.dot(_ab) / (_ab.lengthSq() || 1)))
  return _ap.addScaledVector(_ab, -t).length() - (c.r0 + (c.r1 - c.r0) * t)
}

/** An instrument posed by somebody else (the craniotomy scenario): the hand only takes hold of it. */
export interface DrivenTool {
  id: InstrumentId
  tip: T.Vector3
  /** Tool frame → scene: +y from the tip to the tail. */
  quat: T.Quaternion
  /** `fixed`: the hand has one place on the handle; `free`: a round body, the hand turns about it; `with`: so does the instrument. */
  roll: 'fixed' | 'free' | 'with'
  /** 0 = open, 1 = closed (two-armed instruments). */
  close?: number
  /** Ring and little finger reach for the head to steady the hand. */
  rest?: boolean
  model?: T.Object3D | null
}
/** What the driven hands must stay out of, and where the surgeon stands. */
export interface HandsWorld {
  /** Signed distance from the nearest surface of the field, mm (negative = inside something). */
  clearance(p: T.Vector3): number
  eye: T.Vector3
  target: T.Vector3
  /** The surgeon steps round the head: turn of the shoulders about `up` through `target`, rad. */
  step: number
  up: T.Vector3
}
export interface HandFit {
  /** Nearest the hand comes to the field (negative: it would be inside), mm. */
  clearMm: number
  wristDeg: number
  /** Nearest the hand, the arm or the sleeve comes to the line of sight from the camera to the tip, mm. */
  sightMm: number
  /** How uncomfortable the whole pose is (wrist, clearance, line of sight): lower is better. */
  cost: number
  /** Little / ring finger resting on the head, with the gap left, mm; null = in the air. */
  restMm: number | null
}
interface Capsule {
  a: T.Vector3
  b: T.Vector3
  r0: number
  r1: number
}
/** Steps between the curled and the reaching little finger. */
const REACH_N = 16
/** Joint angles of the reaching ring and little finger (flexion per joint). */
const REACH: Record<string, number> = { ring1: 0.92, ring2: 0.42, ring3: 0.2, pinky1: 0.94, pinky2: 0.36, pinky3: 0.18 }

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
  driven: DrivenTool | null
  reach: number
  clearMm?: number
  wristDeg?: number
  sightMm?: number
  /** The posed hand thinned out: what poses are compared with. */
  coarse?: T.Vector3[]
  restMm: number | null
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
  private world: HandsWorld | null = null
  private drivenCache = new Map<string, { quats: Record<string, Quat4>; landmarks: T.Vector3[]; coarse: T.Vector3[] }>()
  private reachCache = new Map<string, T.Vector3[][][]>()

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
      if (s.held !== p.held || s.second !== p.second || s.dominant !== p.dominant || s.on !== p.on || s.ghost !== p.ghost) this.refresh(true)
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
    const eye = this.world ? this.room.toRoom(this.world.eye) : hc.clone().add(EYE)
    const look = this.world ? this.room.toRoom(this.world.target).sub(eye) : EYE.clone().negate()
    const ahead = look.setY(0).normalize()
    const right = ahead.clone().cross(Y)
    const at = (sx: number) => {
      const p = this.room.toScene(
        eye
          .clone()
          .addScaledVector(right, sx * SHOULDER.x)
          .addScaledVector(ahead, -SHOULDER.back)
          .add(new T.Vector3(0, -SHOULDER.down, 0)),
      )
      const w = this.world
      return w ? p.sub(w.target).applyAxisAngle(w.up, w.step).add(w.target) : p
    }
    return { right: at(1), left: at(-1) }
  }

  private makeSlot(side: 'right' | 'left', sh: { right: T.Vector3; left: T.Vector3 }): Slot {
    const glove = gloveMaterial()
    const hand = new Hand(this.asset!, side === 'left', glove)
    const sleeve = new Sleeve(this.gown)
    // The rolled rim of the glove follows the real outline of its edge.
    const bead = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(hand.cuffLoop(), true), 80, 1.3, 8, true), glove)
    bead.raycast = () => {}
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
      driven: null,
      reach: 0,
      restMm: null,
    }
  }

  private build() {
    const sh = this.shoulders()
    this.slots = { dom: this.makeSlot('right', sh), sec: this.makeSlot('left', sh) }
    this.setSoil(this.soil.wet, this.soil.blood)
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

  // ── Driven by a scenario ─────────────────────────────────────────────

  /** A scenario takes the hands over (null gives them back to the ToolEngine). While the ToolEngine has an instrument on, it wins. */
  drive(world: HandsWorld | null) {
    this.shoulderStep = NaN
    this.world = world
    const S = this.slots
    if (S) {
      for (const s of [S.dom, S.sec]) {
        s.driven = null
        s.inst?.group.removeFromParent()
        s.inst = null
        s.id = null
        s.phi = 0
        s.phiFresh = true
        s.reach = 0
      }
      if (!world) {
        // Back to the surgeon view's shoulders; a fresh look-up of what to hold.
        for (const s of [S.dom, S.sec]) s.poseKey = ''
      }
    }
    this.group.visible = false
    this.setSoil(world ? 0.35 : BASE_WET, 0)
    this.refresh(true)
  }
  /** The room was turned under the head: the shoulders stand somewhere else now. */
  reseat() {
    this.shoulderStep = NaN
    const S = this.slots
    if (!S) return
    const sh = this.shoulders()
    for (const s of [S.dom, S.sec]) {
      s.shoulder.copy(sh[s.side])
      s.other.copy(sh[s.side === 'right' ? 'left' : 'right'])
      s.phiFresh = true
      s.poseKey = ''
    }
    this.refresh(true)
  }
  private get isDriven() {
    return !!this.world && this.tool === 'off'
  }
  private wanted: { dom: DrivenTool | null; sec: DrivenTool | null } = { dom: null, sec: null }
  /** Put instruments in the two hands (null = that hand is away). */
  hold(dom: DrivenTool | null, sec: DrivenTool | null = null) {
    this.wanted = { dom, sec }
    if (this.isDriven) this.placeDriven(false)
  }
  /** Place the working hand alone, so that the other one can be fitted around it (`hold` follows). */
  lead(dom: DrivenTool) {
    const S = this.slots
    if (!S || !this.isDriven || !useHands3d.getState().on) return
    this.take(S.dom, dom, useHands3d.getState().dominant)
    this.placeSlot(S.dom, true, ZERO)
  }
  /** Gloves: wet film and blood, 0..1 (kept until the next change). */
  setSoil(wet: number, blood: number) {
    this.soil = { wet, blood }
    const S = this.slots
    if (!S) return
    for (const s of [S.dom, S.sec]) {
      s.glove.userData.glove.uWet.value = wet
      s.glove.userData.glove.uBlood.value = blood
    }
  }
  private shoulderStep = NaN
  private soil = { wet: BASE_WET, blood: 0 }

  private take(slot: Slot, d: DrivenTool | null, side: 'right' | 'left') {
    if (this.world && this.shoulderStep !== this.world.step) {
      this.shoulderStep = this.world.step
      const sh = this.shoulders()
      for (const q of [this.slots!.dom, this.slots!.sec]) {
        q.shoulder.copy(sh[q.side])
        q.other.copy(sh[q.side === 'right' ? 'left' : 'right'])
      }
    }
    if (slot.side !== side) {
      const keep = slot.driven
      this.rebuildHand(slot, side)
      slot.driven = keep
      this.setSoil(this.soil.wet, this.soil.blood)
    }
    if (slot.id !== (d?.id ?? null)) {
      slot.inst?.group.removeFromParent()
      slot.inst = null
      slot.id = d?.id ?? null
      slot.poseKey = ''
      slot.phiFresh = true
      slot.reach = 0
    }
    slot.driven = d
    slot.hand.root.visible = slot.sleeve.mesh.visible = !!d
    if (!d) return
    slot.tip.copy(d.tip)
    slot.dir.set(0, -1, 0).applyQuaternion(d.quat)
    slot.blend = Math.round((d.close ?? 0) * 10) / 10
  }

  private placeDriven(full: boolean) {
    const S = this.slots
    if (!S || !this.world) return
    const st = useHands3d.getState()
    const { dom, sec } = this.wanted
    this.group.visible = st.on && !!(dom || sec)
    if (full) {
      const sh = this.shoulders()
      const right = st.dominant === 'right'
      for (const [slot, side] of [
        [S.dom, right ? 'right' : 'left'],
        [S.sec, right ? 'left' : 'right'],
      ] as const) {
        this.take(slot, slot === S.dom ? dom : sec, side)
        slot.shoulder.copy(sh[side])
        slot.other.copy(sh[side === 'right' ? 'left' : 'right'])
      }
    }
    if (!this.group.visible) {
      // The instruments stay in the field without hands.
      for (const d of [dom, sec]) if (d?.model) (d.model.position.copy(d.tip), d.model.quaternion.copy(d.quat))
      this.scene.redraw()
      return
    }
    const domSide = st.dominant,
      secSide = domSide === 'right' ? 'left' : 'right'
    this.take(S.dom, dom, domSide)
    this.take(S.sec, sec, secSide)
    for (const slot of [S.dom, S.sec]) if (slot.driven) this.placeSlot(slot, true, ZERO)
    this.updateFade()
    this.scene.redraw()
  }

  /** How a hand would sit on an instrument held like this, without moving it (the caller looks for a pose that is clear). */
  fit(which: 'dom' | 'sec', d: DrivenTool): HandFit | null {
    const S = this.slots
    if (!S || !this.isDriven || !useHands3d.getState().on) return null
    const slot = S[which]
    const right = useHands3d.getState().dominant === 'right'
    this.take(slot, d, (which === 'dom') === right ? 'right' : 'left')
    const H = this.pose(slot)
    if (!H) return null
    const f = this.roll(slot, H, d.quat)
    return { clearMm: f.clear, wristDeg: (f.wrist * 180) / Math.PI, sightMm: f.sight, cost: f.cost, restMm: null }
  }
  /** Room a hand would really have there: every landmark, after the slide up the handle. `fit` only looks at a coarse set. */
  spare(which: 'dom' | 'sec', d: DrivenTool): number {
    const S = this.slots
    if (!S || !this.isDriven || !useHands3d.getState().on) return 99
    const slot = S[which]
    this.take(slot, d, (which === 'dom') === (useHands3d.getState().dominant === 'right') ? 'right' : 'left')
    const H = this.pose(slot)
    if (!H) return 99
    const f = this.roll(slot, H, d.quat)
    return this.raise(slot, (slide) => this.handMatrix(slot.tip, d.quat, f.phi, d.roll === 'free' ? slide : 0, H, ZERO)).clear
  }
  /** The last placed dominant (or other) hand. */
  lastFit(which: 'dom' | 'sec' = 'dom'): HandFit | null {
    const s = this.slots?.[which]
    if (!s?.driven || !this.group.visible) return null
    return { clearMm: s.clearMm ?? 99, wristDeg: s.wristDeg ?? 0, sightMm: s.sightMm ?? 99, cost: 0, restMm: s.restMm }
  }

  /** Roll of the hand about the shaft: kept where it is fixed, otherwise the neighbouring roll that is clear and easy on the wrist. */
  private roll(slot: Slot, H: { pos: T.Vector3; quat: T.Quaternion }, tq: T.Quaternion) {
    const eye = this.scene.camera.position
    // The second hand must not cover the point where the first one works.
    const sight = (slot === this.slots!.sec && this.slots!.dom.driven ? this.slots!.dom.tip : slot.tip).clone().sub(eye)
    const far = sight.length()
    sight.normalize()
    const p = new T.Vector3(),
      d = new T.Vector3()
    const off = (q: T.Vector3) => {
      const along = d.subVectors(q, eye).dot(sight)
      return along < far - 2 ? d.addScaledVector(sight, -along).length() : 99
    }
    const keep = CLEAR + (slot.driven?.rest ? 3 : 1.5)
    const at = (phi: number) => {
      const M = this.handMatrix(slot.tip, tq, phi, 0, H, ZERO)
      let clear = 99,
        seen = 99
      for (const q of slot.coarse ?? slot.landmarks) {
        p.copy(q).applyMatrix4(M)
        clear = Math.min(clear, this.drivenClear(slot, p))
        seen = Math.min(seen, off(p))
      }
      // The forearm in its sleeve.
      const W = new T.Vector3().setFromMatrixPosition(M)
      const back = solveElbow(slot.shoulder, W, this.pole(slot)).sub(W).normalize()
      for (const [mm, r] of ARM) {
        p.copy(W).addScaledVector(back, mm)
        clear = Math.min(clear, this.drivenClear(slot, p) - r)
        seen = Math.min(seen, off(p) - r)
      }
      const wrist = this.wristAngle(slot, M)
      // The surgeon looks at the back of the working hand, not into an upturned palm.
      const back0 = p.setFromMatrixColumn(M, 1).dot(d.subVectors(eye, W).normalize())
      const low = slot.driven?.rest ? Math.min(1, Math.max(0, clear - 4) / 45) * 0.5 : 0
      const cost =
        wrist * wrist * 0.6 +
        Math.max(0, wrist - 1.05) * 4 +
        (slot.driven?.roll === 'fixed' ? 0 : Math.max(0, FACING - back0) * 2.5) +
        (clear < keep ? 4 + (keep - clear) * 0.4 : 0) +
        (Math.max(0, SIGHT - seen) / SIGHT) * (slot === this.slots!.sec ? 3 : 1.3) +
        low
      return { phi, clear, wrist, sight: seen, cost }
    }
    if (slot.driven?.roll === 'fixed') return at(0)
    const N = this.wide ? 12 : 24,
      step = (Math.PI * 2) / N
    let best = at(slot.phi)
    const list =
      slot.phiFresh || best.clear < 0 || this.wide || slot.searched.distanceTo(slot.tip) > 20
        ? Array.from({ length: N }, (_, i) => i * step)
        : [slot.phi + step / 2, slot.phi - step / 2]
    for (const phi of list) {
      const t = at(phi)
      // A little inertia: the hand does not shuffle between equal rolls.
      if (t.cost < best.cost - (slot.phiFresh ? 0 : 0.01)) best = t
    }
    return best
  }

  /** Clearance of a point of one hand: the field, then the other hand and its instrument (the second hand gives way). */
  private drivenClear(slot: Slot, p: T.Vector3) {
    let d = this.world!.clearance(p)
    const S = this.slots!
    if (slot === S.sec && S.dom.driven) for (const c of this.domCaps) d = Math.min(d, capDist(p, c) - 1)
    return d
  }
  private domCaps: Capsule[] = []
  /** The next fits look through every roll of the hand, not only the neighbouring ones. */
  wide = false
  /** Bones of a placed hand and its instrument as capsules in the scene (what the other hand must miss). */
  private worldCaps(slot: Slot, tool = true): Capsule[] {
    const out: Capsule[] = []
    const M = slot.hand.root.matrixWorld
    for (const b of slot.hand.meta.bones) {
      const bone = slot.hand.bones.get(b.name)!
      const z = slot.side === 'left' ? -1 : 1
      const a = new T.Vector3().setFromMatrixPosition(bone.matrixWorld)
      const l = new T.Vector3(b.tail[0] - b.head[0], b.tail[1] - b.head[1], (b.tail[2] - b.head[2]) * z)
      // The forearm bone starts at the wrist joint and runs back to the cuff.
      if (b.name === 'forearm') l.copy(slot.hand.cuffAt)
      const e = l.applyMatrix4(bone.matrixWorld)
      out.push({ a, b: e, r0: b.radius * 1.12, r1: b.radius * 1.12 })
    }
    // The sleeve from the cuff to the elbow.
    const W = new T.Vector3().setFromMatrixPosition(M)
    const E = solveElbow(slot.shoulder, W, this.pole(slot))
    const C = slot.hand.cuffAt.clone().applyMatrix4(slot.hand.bones.get('forearm')!.matrixWorld)
    out.push({ a: C, b: E, r0: 34, r1: 44 })
    if (tool && slot.id) {
      const T0 = new T.Matrix4().compose(slot.tip, this.toolTurn(slot), ONE)
      for (const g of this.toolSegs(slot)) out.push({ a: g.a.applyMatrix4(T0), b: g.b.applyMatrix4(T0), r0: g.r0, r1: g.r1 })
    }
    return out
  }
  /** Scene orientation of the instrument as drawn (with the roll of the hand where they turn together). */
  private toolTurn(slot: Slot) {
    const q = slot.driven ? slot.driven.quat.clone() : this.toolQuat(slot.dir)
    if (slot.driven && slot.driven.roll !== 'with') return q
    return q.multiply(new T.Quaternion().setFromAxisAngle(Y, slot.phi))
  }
  /** Contact segments in the instrument's own frame, its arms opened as they are now. */
  private toolSegs(slot: Slot): Capsule[] {
    const def = INSTRUMENTS[slot.id!]
    const piv = new T.Vector3(...(def.pivot ?? [0, 0, 0]))
    const ang = (def.open ?? 0) * (1 - (def.open ? slot.blend : 0))
    return def.segs.map((sg) => {
      const a = new T.Vector3(sg[0], sg[1], sg[2]),
        b = new T.Vector3(sg[3], sg[4], sg[5])
      if (sg[9] && ang) {
        const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), (sg[9] === 'L' ? -1 : 1) * ang)
        a.sub(piv).applyQuaternion(q).add(piv)
        b.sub(piv).applyQuaternion(q).add(piv)
      }
      return { a, b, r0: sg[6], r1: sg[7] }
    })
  }

  /** Ring and little finger stretched towards the head until a pad touches it. Sets `slot.reach` and `slot.restMm`, returns their room. */
  private reachFor(slot: Slot, M: T.Matrix4): number {
    const d = slot.driven!
    if (!d.rest) {
      slot.reach = 0
      slot.restMm = null
      return 99
    }
    const key = `${slot.id}:${slot.side}:${slot.blend > 0.5 ? 1 : 0}`
    let table = this.reachCache.get(key)
    if (!table) {
      table = []
      const keep = slot.reach
      // The skin that moves when these two fingers do, in cells of 5 mm.
      const every = Array.from({ length: slot.hand.meta.verts }, (_, i) => i)
      const at = (i: number) => {
        slot.reach = i
        this.pose(slot)
      }
      at(0)
      const before = slot.hand.pointsLocal(every)
      at(REACH_N)
      const cells = new Map<string, number[]>()
      slot.hand.pointsLocal(every).forEach((q, i) => {
        if (q.distanceTo(before[i]) < 4) return
        const k = `${Math.round(q.x / 5)},${Math.round(q.y / 5)},${Math.round(q.z / 5)}`
        const c = cells.get(k)
        if (c) c.push(i)
        else cells.set(k, [i])
      })
      const groups = [...cells.values()]
      const flat = groups.flat()
      for (let i = 0; i <= REACH_N; i++) {
        at(i)
        const pts = slot.hand.pointsLocal(flat)
        let n = 0
        table.push(groups.map((g) => pts.slice(n, (n += g.length))))
      }
      slot.reach = keep
      this.reachCache.set(key, table)
    }
    const p = new T.Vector3()
    const room = (q: T.Vector3) => this.drivenClear(slot, p.copy(q).applyMatrix4(M))
    // How near the two fingers are. The bed drops by a centimetre at the edge of the wound, so a sample beside it says nothing about its
    // neighbours: wherever a cell comes near the field all of its skin is looked at.
    const nearest = (list: T.Vector3[][]) => {
      let g = 99
      for (const cell of list) {
        const first = room(cell[0])
        g = Math.min(g, first)
        if (first < 14) for (let k = 1; k < cell.length; k++) g = Math.min(g, room(cell[k]))
        if (g < 0) break
      }
      return g
    }
    const free = (i: number) => nearest(table![i]) >= 1.4
    // From where the fingers are now: open them further while there is room, or curl them until there is.
    let i = Math.min(slot.reach, REACH_N)
    if (free(i)) while (i < REACH_N && free(i + 1)) i++
    else while (i > 0 && !free(i)) i--
    const g = nearest(table[i])
    slot.restMm = g < 4.2 ? Math.max(0, g) : null
    // Nothing within reach: the fingers stay half curled, not stretched into the air.
    slot.reach = slot.restMm === null && nearest(table[Math.min(i, 4)]) >= 1.4 ? Math.min(i, 4) : i
    return g
  }

  /** Re-pick instruments / hands (`full`) and place everything. */
  private refresh(full = false) {
    const S = this.slots
    if (!S) return
    if (this.isDriven) return this.placeDriven(true)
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
    const key = `${slot.id}:${slot.blend.toFixed(3)}:${slot.side}${slot.driven ? `:${slot.reach}` : ''}`
    const out = { pos: new T.Vector3(), quat: new T.Quaternion() }
    const qa = new T.Quaternion(),
      qb = new T.Quaternion()
    const mir = slot.side === 'left'
    const known = slot.driven && this.drivenCache.get(key)
    if (known && key !== slot.poseKey) {
      slot.hand.setQuats(known.quats)
      slot.landmarks = known.landmarks
      slot.coarse = known.coarse
      slot.poseKey = key
    } else if (key !== slot.poseKey) {
      const q: Record<string, Quat4> = {}
      for (const n of Object.keys(s.a.bones)) {
        qa.set(...s.a.bones[n])
        qb.set(...s.b.bones[n])
        qa.slerp(qb, s.t)
        if (slot.driven && slot.reach && REACH[n] !== undefined) qa.slerp(slot.hand.quatFor(n, [REACH[n], 0, 0], qb), slot.reach / REACH_N)
        q[n] = [qa.x, qa.y, qa.z, qa.w]
      }
      slot.hand.setQuats(q) // right-hand convention in; the left hand mirrors it itself
      slot.poseKey = key
      if (slot.driven) {
        // Finger tips by name: they go nearest to the tissue and a coarse grid steps over them.
        const tips = slot.hand.pointsLocal(Object.values(slot.hand.meta.pads).flatMap((ids) => ids.filter((_, i) => i % 4 === 0)))
        slot.landmarks = [...slot.hand.spread(6), ...tips]
        slot.coarse = [...slot.hand.spread(20), ...tips]
      } else slot.landmarks = this.landmarks(slot)
      if (slot.driven) this.drivenCache.set(key, { quats: q, landmarks: slot.landmarks, coarse: slot.coarse! })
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
    if (this.isDriven) return this.world!.clearance(p)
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

  /** A hand still too near something grips the round body a little further up: how far, and the room it has there (every landmark). */
  private raise(slot: Slot, M: (slide: number) => T.Matrix4) {
    const reach = slot.reach
    slot.reach = 0
    this.pose(slot)
    let best = { slide: 0, clear: -99 }
    for (let slide = 0; slide <= SLIDE_UP && best.clear <= 2.4; slide += 3) {
      const at = M(slide)
      let clear = 99
      for (const q of slot.landmarks) if ((clear = Math.min(clear, this.drivenClear(slot, _q.copy(q).applyMatrix4(at)))) < best.clear) break
      if (clear > best.clear) best = { slide, clear }
    }
    slot.reach = reach
    return best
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
    return this.room.up.clone().negate().addScaledVector(out, 0.45)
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
    const micro = this.scene.camera.fov < 15 || this.isDriven
    const ghost = this.isDriven && useHands3d.getState().ghost
    // At a craniotomy only the line of sight to the tip is kept open: a slim cone, the rest of the hand stays solid.
    setFade(micro, [S.dom.glove, S.sec.glove, this.gown], this.isDriven ? 11 : 32, this.isDriven ? 20 : 55, ghost ? 0.3 : 1)
    if (micro) {
      fade.cam.copy(this.scene.camera.position)
      fade.tip.copy(S.dom.tip)
    }
  }

  private placeSlot(slot: Slot, search: boolean, jitter: T.Vector3) {
    let H = this.pose(slot)
    if (!H || !slot.id) return null
    const tq = slot.driven ? slot.driven.quat : this.toolQuat(slot.dir)
    const maxSlide = MAX_SLIDE[slot.id] ?? 28
    const M = (phi: number) => (slide: number) => this.handMatrix(slot.tip, tq, phi, slide, H!, ZERO)
    if (slot.driven) {
      const f = this.roll(slot, H, tq)
      slot.phi = f.phi
      slot.sightMm = f.sight
      if (slot.searched.distanceTo(slot.tip) > 20) slot.searched.copy(slot.tip)
      slot.phiFresh = false
      slot.slide = 0
      if (slot.driven.roll === 'free') slot.slide = this.raise(slot, M(f.phi)).slide
      let room = this.reachFor(slot, M(f.phi)(slot.slide))
      // The landmarks can miss a fingertip beside the edge of the wound: if even the curled fingers touch, the hand takes the handle higher.
      if (slot.driven.roll === 'free' && room < 0.4) {
        let best = { slide: slot.slide, room }
        for (let slide = slot.slide + 1.5; slide <= SLIDE_UP && best.room < 0.4; slide += 1.5) {
          room = this.reachFor(slot, M(f.phi)(slide))
          if (room > best.room) best = { slide, room }
        }
        slot.slide = best.slide
        this.reachFor(slot, M(f.phi)(slot.slide))
      }
      H = this.pose(slot)!
    } else if (search) {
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
    const fore = slot.hand.armDir.clone().applyQuaternion(slot.hand.bones.get('forearm')!.quaternion).applyQuaternion(hq)
    slot.sleeve.update(cuff, fore, E, slot.shoulder, 25)
    // Instrument.
    if (slot.inst) {
      const g = slot.inst.group
      g.position.copy(slot.tip).add(jitter)
      g.quaternion.copy(tq).multiply(new T.Quaternion().setFromAxisAngle(Y, slot.phi))
      g.scale.set(1, 1, slot.side === 'left' ? -1 : 1)
      g.updateMatrixWorld(true)
      slot.inst.squeeze?.(slot.blend)
    }
    const model = slot.driven?.model
    if (model) {
      model.position.copy(slot.tip)
      model.quaternion.copy(this.toolTurn(slot))
    }
    this.setCaps(slot, jitter)
    let minClear = 99
    for (const p of slot.landmarks) minClear = Math.min(minClear, this.clearance(p.clone().applyMatrix4(Mw)))
    slot.clearMm = minClear
    slot.wristDeg = ((slot.driven ? this.wristAngle(slot, Mw) : wrist) * 180) / Math.PI
    if (slot.driven && slot === this.slots!.dom) this.domCaps = this.worldCaps(slot)
    void LOWER
    return { wristDeg: (wrist * 180) / Math.PI, slideMm: slot.slide, minClearMm: minClear }
  }

  /** Hand-frame tapered capsules of the held instrument, for the glove's contact flattening (see glove.ts). */
  private capsules(slot: Slot, jitter: T.Vector3) {
    const tool = new T.Matrix4().compose(slot.tip.clone().add(jitter), this.toolTurn(slot), new T.Vector3(1, 1, slot.side === 'left' && !slot.driven ? -1 : 1))
    const toHand = slot.hand.root.matrixWorld.clone().invert().multiply(tool)
    const all = this.toolSegs(slot).map((c) => ({ ...c, a: c.a.applyMatrix4(toHand), b: c.b.applyMatrix4(toHand) }))
    if (all.length <= MAX_CAPS) return all
    // More segments than the shader takes: the ones nearest the fingers.
    const centre = new T.Vector3(110, -35, 0)
    return all.sort((p, q) => capDist(centre, p) - capDist(centre, q)).slice(0, MAX_CAPS)
  }

  private setCaps(slot: Slot, jitter: T.Vector3) {
    const u = slot.glove.userData.glove
    const caps = this.capsules(slot, jitter)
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
    if (this.isDriven) return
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
      const inv = new T.Matrix4().compose(slot.tip, this.toolTurn(slot), new T.Vector3(1, 1, slot.side === 'left' && !slot.driven ? -1 : 1)).invert()
      const segs = this.toolSegs(slot)
      // The other hand and the instrument in it, for the hand-to-hand check.
      const mate = slot === S.dom ? S.sec : S.dom
      const mateCaps = mate.id ? this.worldCaps(mate) : []
      const eye = this.scene.camera.position
      const sight = S.dom.tip.clone().sub(eye)
      const far = sight.length()
      sight.normalize()
      let mateMm = 99,
        sightMm = 99
      const mesh = slot.hand.mesh
      slot.hand.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      let worst = 0,
        flatInside = 0,
        flatWorst = 0,
        inside = 0,
        scalp = 0,
        minScalp = 99,
        nearest = 0
      const ab = new T.Vector3(),
        ap = new T.Vector3(),
        c = new T.Vector3()
      const n = mesh.geometry.attributes.position.count
      for (let i = 0; i < n; i++) {
        mesh.getVertexPosition(i, v)
        v.applyMatrix4(mesh.matrixWorld)
        const cl = this.clearance(v)
        if (cl < minScalp) {
          minScalp = cl
          nearest = i
        }
        if (cl < 0) scalp++
        for (const m of mateCaps) mateMm = Math.min(mateMm, capDist(v, m))
        ap.subVectors(v, eye)
        const along = ap.dot(sight)
        if (along < far - 2) sightMm = Math.min(sightMm, ap.addScaledVector(sight, -along).length())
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
        for (const sg of [...segs, ...segs]) {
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
        /** Bone of the vertex that comes nearest to the field. */
        nearestBone: slot.hand.meta.bones[mesh.geometry.attributes.skinIndex.getX(nearest)]?.name,
        slideMm: +slot.slide.toFixed(1),
        /** Nearest to the other hand or its instrument (capsules); negative = inside. */
        otherHandMm: +mateMm.toFixed(2),
        /** Nearest to the line of sight eye → tip of the working instrument (the glove fades inside 11–31 mm). */
        sightMm: +sightMm.toFixed(1),
        restMm: slot.restMm === null ? null : +slot.restMm.toFixed(2),
        wristDeg: +(slot.wristDeg ?? 0).toFixed(0),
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
