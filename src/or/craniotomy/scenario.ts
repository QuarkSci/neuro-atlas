import * as T from 'three'
import type { BrainScene } from '@/scene/BrainScene'
import { baseLang, useAtlas } from '@/store/useAtlas'
import { BONE_KERF_MM, cruciateFromCuts, inPoly, pathLength, polyArea, type P2, type StepId } from '../anatomy/exposure'
import type { OperativeField } from '../anatomy/operativeField'
import { Overlay } from './overlay'
import { DRILL_S, LIMITS, MANUAL, PLAN, closedLoop, crossesArtery, edgeDistance, fitInside, selfCrosses, staDistance, tidy, type Fault, type Hole, type Kerf } from './plan'
import { GRIPS, type GripId } from './grips'
import { SurgeonRig } from './surgeon'
import type { SurgeonHands } from '../hands3d/SurgeonHands'
import { useHands3d } from '../hands3d/useHands3d'
import { CRANIO_STRINGS, type CranioKey } from './strings'
import { useCraniotomy } from './useCraniotomy'
import { useOR } from '../useOR'
import { useTool } from '../tools/useTool'

/** How long a button step takes on screen, s. */
const ANIM_S: Partial<Record<StepId, number>> = {
  drape: 0.2,
  anaes: 1.4,
  clips: 4,
  flap: 1.6,
  boneoff: 1.5,
  duraflap: 1,
  main: 0.1,
  duraclose: 1.6,
  boneback: 1.4,
  plates: 1,
  skinclose: 2,
}
const START_R = 9

export interface Measures {
  incisionMm: number | null
  baseMm: number | null
  heightMm: number | null
  ratio: number | null
  staMm: number | null
  midlineMm: number | null
  holes: number
  gapsMm: number[]
  boneCm2: number | null
  boneShare: number | null
  boneMm: number | null
  sinusMm: number | null
  duraCm2: number | null
  cuffMm: number | null
}

export interface ScenarioView {
  steps: StepId[]
  /** Index of the step to do now; `steps.length` when the operation is finished. */
  todo: number
  auto: StepId[]
  busy: boolean
  canFinish: boolean
  faults: Fault[]
  measures: Measures
  drill: 'perforator' | 'burr'
  guide: boolean
  seconds: number
  strokes: number
}

/**
 * The trauma craniotomy as one operation from draping to skin closure. Order is enforced: `todo` is the only step that can be done. The
 * incision, burr holes, craniotome line and dural cuts are made with the pointer on the real surfaces and become the geometry of the
 * operation (the flap is the one that was cut, the bone flap the one that was sawn); the other steps are a button. `undo` takes back the last stroke or
 * step, `jump` is for study: what is missing before the chosen step is filled in from the plan.
 */
/** Instruments used with the hand steadied on the head. */
const STEADY = new Set<GripId>(['craniotome', 'scissors'])

export class TraumaScenario {
  readonly overlay: Overlay
  private f: OperativeField
  private scene: BrainScene
  /** How the instruments are held, and the surgeon's hands (RL-C2). */
  readonly rig: SurgeonRig
  private todo = 0
  private auto = new Set<StepId>()
  private faults: Fault[] = []
  private guide = true
  drill: 'perforator' | 'burr' = 'perforator'
  private t0 = performance.now()
  private tEnd: number | null = null
  /** The element the panel lends for live numbers (written directly, never through React). */
  readout: HTMLElement | null = null
  gripOut: HTMLElement | null = null
  private moved = 0
  private snip = 0
  private tiltFrom: { x: number; y: number } | null = null
  private tiltMax = 0

  // What the surgeon made.
  private cut: P2[] = []
  private strokes: number[] = []
  private holes: Hole[] = []
  private kerfs: Kerf[] = []
  private dura: P2[][] = []

  // Pointer state.
  private ray = new T.Raycaster()
  private active: 'incision' | 'burr' | 'saw' | 'duracut' | null = null
  private path: P2[] = []
  private lastPt: T.Vector3 | null = null
  private lastT = 0
  private speed = 0
  private fastRun = 0
  private runMm = 0
  private stamp = 0
  private fastAt: P2 | null = null
  private heading = new T.Vector3()
  private liveMm = 0
  private pointer = -1
  private raf = 0
  private overT = 0
  private saw: { from: number; kerf: Kerf } | null = null
  private host: HTMLElement
  private disposed = false
  /** CPU time of the last pointer moves, ms (the test reads it). */
  readonly moveMs: number[] = []

  constructor(scene: BrainScene, field: OperativeField, hands: SurgeonHands | null = null) {
    this.scene = scene
    this.f = field
    this.host = scene.hostElement
    this.overlay = new Overlay(field)
    field.group.add(this.overlay.group)
    this.rig = new SurgeonRig(field, this.overlay, hands)
    field.onApply = () => this.sync()
    this.host.addEventListener('pointerdown', this.onDown, true)
    this.host.addEventListener('pointermove', this.onMove, true)
    this.host.addEventListener('pointerup', this.onUp, true)
    this.host.addEventListener('pointercancel', this.onUp, true)
    this.host.addEventListener('wheel', this.onWheel, { capture: true, passive: false })
    window.addEventListener('keydown', this.onKey)
    this.f.setStep(this.steps[0], 0)
  }

  get steps(): StepId[] {
    return PLAN.steps
  }
  /** An instrument is in the tissue: the panel waits until it is lifted. */
  get working() {
    return this.active !== null
  }
  get busy() {
    return this.raf !== 0
  }
  get step(): StepId | null {
    return this.steps[this.todo] ?? null
  }
  private get proc() {
    return this.f.proc!
  }

  private say(k: CranioKey | null) {
    useCraniotomy.setState({ message: k ? CRANIO_STRINGS[baseLang(useAtlas.getState().lang)][k] : null })
  }
  private bump() {
    useCraniotomy.setState((s) => ({ rev: s.rev + 1 }))
  }
  private sync() {
    this.soil()
    const burrs = this.plannedHoles()
    this.overlay.apply({ guide: this.guide, faults: this.faults, kerfs: this.kerfs, plan: { burrs, bone: this.plannedBone(), dura: this.plannedDura() } })
  }

  // ── The plan, fitted to what has been made ─────────────────────────

  private plans: { key: P2[]; burrs: P2[]; bone: P2[] } | null = null
  private fitted() {
    const skin = this.cut.length && this.todo > this.steps.indexOf('incision') ? this.proc.incision : PLAN.incision
    if (this.plans?.key !== skin) {
      const bone = fitInside(PLAN.bone!, skin, PLAN.burrR + 2.5)
      // The planned holes sit on the planned outline: carry them over by index.
      const burrs = PLAN.burrs.map((b) => {
        let best = 0,
          d = Infinity
        PLAN.bone!.forEach((q, i) => {
          const e = Math.hypot(q[0] - b[0], q[1] - b[1])
          if (e < d) ((d = e), (best = i))
        })
        return bone[best]
      })
      this.plans = { key: skin, burrs, bone }
    }
    return this.plans
  }
  private plannedHoles() {
    const left = this.fitted().burrs.filter((b) => !this.holes.some((h) => Math.hypot(h.c[0] - b[0], h.c[1] - b[1]) < 14))
    return this.step === 'burr' ? left : []
  }
  private plannedBone(): P2[] {
    // Through the surgeon's own holes, in order around their middle.
    if (this.step !== 'saw' || this.holes.length < 3) return this.fitted().bone
    const c = this.holes.reduce((x, h) => [x[0] + h.c[0] / this.holes.length, x[1] + h.c[1] / this.holes.length] as P2, [0, 0] as P2)
    const bone = this.fitted().bone.map((q) => [...q] as P2)
    const ang = (q: P2) => Math.atan2(q[1] - c[1], q[0] - c[0])
    // Pull the planned outline onto the holes: nearest outline point by angle.
    const n = bone.length
    const shift = new Array<P2 | null>(n).fill(null)
    for (const h of this.holes) {
      let best = 0,
        d = Infinity
      bone.forEach((q, i) => {
        const e = Math.abs(Math.atan2(Math.sin(ang(q) - ang(h.c)), Math.cos(ang(q) - ang(h.c))))
        if (e < d) ((d = e), (best = i))
      })
      shift[best] = [h.c[0] - bone[best][0], h.c[1] - bone[best][1]]
    }
    const keys = shift.map((s, i) => (s ? i : -1)).filter((i) => i >= 0)
    return bone.map((q, i) => {
      const a = [...keys].reverse().find((k) => k <= i) ?? keys[keys.length - 1] - n
      const b = keys.find((k) => k > i) ?? keys[0] + n
      const w = (i - a) / (b - a || 1)
      const s0 = shift[(a + n) % n]!,
        s1 = shift[b % n]!
      const e = w * w * (3 - 2 * w)
      return [q[0] + s0[0] * (1 - e) + s1[0] * e, q[1] + s0[1] * (1 - e) + s1[1] * e]
    })
  }
  private plannedDura(): P2[][] {
    const b = this.proc.bone
    if (!b) return PLAN.duraCuts!
    const cuts = PLAN.duraCuts!.map((c) => fitInside(c, b, 6.5, false))
    return this.step === 'duracut' && this.dura.length === 1 ? cuts.slice(1) : cuts
  }

  // ── Steps ──────────────────────────────────────────────────────────

  /** Do the current step: button steps animate, manual steps are done with the pointer (the button fills them in only through `jump`). */
  async act() {
    const s = this.step
    if (!s || MANUAL.includes(s) || this.raf) return
    this.say(null)
    await this.animate(s)
    this.advance()
  }

  private animate(s: StepId) {
    // Without hands there is nothing to watch while the clips go on.
    const dur = (s === 'clips' && !useHands3d.getState().on ? 1.2 : (ANIM_S[s] ?? 1)) * 1000
    return new Promise<void>((done) => {
      const t0 = performance.now()
      const tick = () => {
        if (this.disposed) return
        const k = Math.min(1, (performance.now() - t0) / dur)
        this.f.setStep(s, k)
        if (s === 'clips') this.clipDemo(k)
        if (k < 1) this.raf = requestAnimationFrame(tick)
        else {
          this.raf = 0
          done()
        }
      }
      this.raf = requestAnimationFrame(tick)
      this.bump()
    })
  }

  private advance() {
    this.todo++
    if (this.step) {
      if (this.step === 'burr') this.applyHoles()
      if (this.step === 'saw') this.f.proc!.kerfs = this.kerfs.map((k) => k.pts)
      this.f.setStep(this.step, 0)
    } else {
      this.tEnd = performance.now()
      this.f.setStep(this.steps[this.steps.length - 1], 1)
    }
    this.rig.hide()
    this.rig.reset()
    this.bump()
  }

  private drop(s: StepId) {
    this.auto.delete(s)
    this.faults = this.faults.filter((x) => x.step !== s)
    if (s === 'incision') ((this.cut = []), (this.strokes = []), this.overlay.live.clear(), (this.proc.incision = PLAN.incision))
    if (s === 'burr') ((this.holes = []), (this.proc.burrs = PLAN.burrs), (this.proc.burrDepth = undefined))
    if (s === 'saw') ((this.kerfs = []), (this.proc.kerfs = undefined), (this.proc.bone = PLAN.bone))
    if (s === 'duracut') ((this.dura = []), this.overlay.liveDura.clear(), (this.proc.dura = PLAN.dura), (this.proc.duraCuts = PLAN.duraCuts))
  }

  /** Take back the last stroke of a manual step, or the last finished step. */
  undo() {
    if (this.raf) return
    this.say(null)
    const s = this.step
    if (s === 'incision' && this.cut.length) {
      this.cut = this.cut.slice(0, this.strokes.pop() ?? 0)
      this.redrawLive()
    } else if (s === 'burr' && this.holes.length) {
      const gone = this.holes.pop()!
      this.faults = this.faults.filter((x) => x.at !== gone.c)
      this.applyHoles()
    } else if (s === 'saw' && this.kerfs.length) {
      this.kerfs.pop()
      this.proc.kerfs = this.kerfs.map((k) => k.pts)
      this.faults = this.faults.filter((x) => x.step !== 'saw')
      for (const k of this.kerfs) if (k.fast) this.faults.push({ id: 'sawFast', step: 'saw', level: 'error', at: k.fast })
      this.f.setStep('saw', this.kerfs.length ? 0.5 : 0)
    } else if (s === 'duracut' && this.dura.length) {
      this.dura.pop()
      this.redrawLive()
    } else if (this.todo > 0) {
      this.todo--
      this.tEnd = null
      const p = this.step!
      const had = MANUAL.includes(p)
      this.drop(p)
      if (had) this.f.rebuild(...(p === 'incision' ? (['soft'] as const) : p === 'duracut' ? (['dura'] as const) : (['bone'] as const)))
      if (p === 'burr') this.applyHoles()
      else this.f.setStep(p, 0)
    }
    this.sync()
    this.scene.redraw()
    this.bump()
  }

  /** Study: go to a step. Work already done before it stays; what is missing is taken from the plan and marked so. */
  jump(to: StepId) {
    if (this.raf) return
    const k = this.steps.indexOf(to)
    if (k < 0) return
    this.say(null)
    this.tEnd = null
    for (const s of this.steps.slice(k)) this.drop(s)
    const need = this.steps.slice(0, k)
    this.todo = k
    if (need.includes('incision') && !this.cut.length) ((this.cut = PLAN.incision), (this.proc.incision = PLAN.incision), this.auto.add('incision'))
    else if (need.includes('incision') && this.proc.incision === PLAN.incision && this.cut !== PLAN.incision) {
      // A half-drawn incision is not a flap: the plan takes over.
      this.cut = PLAN.incision
      this.auto.add('incision')
    }
    if (need.includes('burr') && this.holes.length < 2) {
      this.holes = this.fitted().burrs.map((c) => ({ c, depth: 1, tool: 'perforator', pastMm: 0 }))
      this.auto.add('burr')
    }
    if (need.includes('burr')) ((this.proc.burrs = this.holes.map((h) => h.c)), (this.proc.burrDepth = this.holes.map((h) => h.depth)))
    if (need.includes('saw') && !closedLoop(this.holes, this.kerfs)) {
      this.kerfs = []
      this.proc.bone = this.auto.has('burr') ? this.fitted().bone : this.boneThroughHoles()
      this.proc.kerfs = [[...this.proc.bone!, this.proc.bone![0]]]
      this.auto.add('saw')
    }
    if (need.includes('duracut') && this.dura.length < 2) {
      const cuts = this.plannedDura() as [P2[], P2[]]
      this.dura = cuts
      this.proc.duraCuts = cuts
      this.proc.dura = cruciateFromCuts(cuts[0], cuts[1], this.proc.bone)!.leaves
      this.auto.add('duracut')
    }
    this.overlay.live.clear()
    this.overlay.liveDura.clear()
    this.f.rebuild('soft', 'bone', 'dura')
    if (to === 'burr') this.applyHoles()
    else this.f.setStep(to, 0)
    this.sync()
    this.bump()
  }

  private boneThroughHoles(): P2[] {
    const keep = this.todo
    this.todo = this.steps.indexOf('saw')
    const b = this.plannedBone()
    this.todo = keep
    return b
  }

  setGuide(on: boolean) {
    this.guide = on
    this.sync()
    this.scene.redraw()
    this.bump()
  }
  setDrill(d: 'perforator' | 'burr') {
    this.drill = d
    this.bump()
  }

  // ── Pointer ────────────────────────────────────────────────────────

  private surface() {
    const s = this.step
    return s === 'incision' ? 'scalp' : s === 'burr' || s === 'saw' ? 'bone' : s === 'duracut' ? 'dura' : null
  }
  private hit(e: PointerEvent) {
    const s = this.surface()
    if (!s || e.target !== this.scene.renderer.domElement) return null
    const r = this.host.getBoundingClientRect()
    const cam = this.scene.camera
    this.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam)
    return this.f.pick(this.ray.ray, s)
  }
  private grab(e: PointerEvent) {
    e.stopImmediatePropagation()
    e.preventDefault()
    this.pointer = e.pointerId
    try {
      this.host.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic events have no capture */
    }
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.active || this.raf || !this.f.active || this.f.study || useTool.getState().tool !== 'off' || useOR.getState().measure) return
    const h = this.hit(e)
    if (!h) return
    const [u, v] = h.uv
    const s = this.step
    const near = (q: P2, d: number) => Math.hypot(q[0] - u, q[1] - v) < d
    this.lastPt = null
    this.speed = 0
    this.fastRun = 0
    this.fastAt = null
    this.liveMm = 0
    this.moved = 0
    this.tiltMax = 0
    this.tiltFrom = null
    this.rig.tilt.set(0, 0, 0)
    if (s === 'incision') {
      // Only inside the drape window; past it the drag turns the view as usual.
      if (!this.inWindow(h.uv)) return
      if (this.cut.length && !near(this.cut[this.cut.length - 1], START_R)) {
        this.grab(e)
        this.say('msgResume')
        return
      }
      this.grab(e)
      this.active = 'incision'
      this.strokes.push(this.cut.length)
      if (!this.cut.length) this.cut.push(h.uv)
      this.liveMm = this.f.arcMm(this.cut, 'scalp')
      this.path = this.cut
      this.say(null)
    } else if (s === 'burr') {
      if (!inPoly(u, v, this.proc.incision)) return
      this.grab(e)
      const edge = edgeDistance(this.f, [h.uv], this.proc.incision)
      if (edge.mm < PLAN.burrR + 1) return this.say('msgOutside')
      if (this.holes.some((o) => near(o.c, PLAN.burrR * 2 + 3) && o.depth >= 1)) return this.say('msgNear')
      this.active = 'burr'
      const half = this.holes.findIndex((o) => near(o.c, PLAN.burrR) && o.depth < 1)
      if (half >= 0) this.holes.push(...this.holes.splice(half, 1))
      else this.holes.push({ c: h.uv, depth: 0.001, tool: this.drill, pastMm: 0 })
      this.say(null)
      this.applyHoles()
      this.lastT = performance.now()
      this.overT = 0
      this.tiltFrom = { x: e.clientX, y: e.clientY }
      this.drillLoop()
    } else if (s === 'saw') {
      if (!inPoly(u, v, this.proc.incision)) return
      this.grab(e)
      const dangling = this.kerfs.find((k) => k.to === null)
      if (dangling) {
        if (!near(dangling.pts[dangling.pts.length - 1], START_R)) return this.say('msgContinue')
        this.kerfs = this.kerfs.filter((k) => k !== dangling)
        this.saw = { from: dangling.from, kerf: dangling }
      } else {
        const i = this.holes.findIndex((o) => near(o.c, START_R + 2))
        if (i < 0) return this.say('msgStart')
        this.saw = { from: i, kerf: { from: i, to: null, pts: [this.holes[i].c], fast: null } }
      }
      this.say(null)
      this.active = 'saw'
      this.path = this.saw.kerf.pts
    } else if (s === 'duracut') {
      if (!inPoly(u, v, this.proc.bone!)) return
      this.grab(e)
      this.active = 'duracut'
      this.path = [h.uv]
      this.say(null)
    }
    this.move(h, e.timeStamp)
  }

  private inWindow(q: P2) {
    const w = PLAN.window!
    return inPoly(q[0], q[1], w) || edgeNear(q, w) < 12
  }

  private onMove = (e: PointerEvent) => {
    const t0 = performance.now()
    if (this.pointer >= 0 && e.pointerId === this.pointer) e.stopImmediatePropagation()
    if (!this.surface()) return
    if (this.active === 'burr') return this.tiltDrill(e)
    if (!this.active && e.buttons) return
    const h = this.hitAny(e)
    if (!h) {
      if (!this.active) this.hover(null)
      return
    }
    if (this.active) this.move(h, e.timeStamp)
    else this.hover(h)
    this.moveMs.push(performance.now() - t0)
    if (this.moveMs.length > 400) this.moveMs.shift()
  }
  /** While a stroke is held the events are captured by the host, so the target is no longer the canvas. */
  private hitAny(e: PointerEvent) {
    if (!this.active) return this.hit(e)
    const r = this.host.getBoundingClientRect()
    this.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.scene.camera)
    return this.f.pick(this.ray.ray, this.surface()!)
  }

  private instrument(): GripId {
    return this.step === 'burr' ? 'perforator' : this.step === 'saw' ? 'craniotome' : this.step === 'duracut' ? 'scissors' : 'scalpel'
  }
  private hover(h: { uv: P2; point: T.Vector3 } | null) {
    const zone = h && (this.step === 'incision' ? this.inWindow(h.uv) : inPoly(h.uv[0], h.uv[1], this.step === 'duracut' ? this.proc.bone! : this.proc.incision))
    if (zone) this.rig.present(this.instrument(), h.uv, h.point, this.heading)
    else this.rig.hide()
    this.writeGrip()
    this.host.style.cursor = zone ? 'crosshair' : ''
    this.scene.redraw()
  }

  private move(h: { uv: P2; point: T.Vector3 }, stamp: number) {
    const s = this.active
    if (!s || s === 'burr') return
    const ring = s === 'incision' ? null : s === 'saw' ? this.proc.incision : this.proc.bone!
    // A blade cannot leave the open zone: the stroke waits at its edge.
    if (ring ? !inPoly(h.uv[0], h.uv[1], ring) : !this.inWindow(h.uv)) return
    const last = this.path[this.path.length - 1]
    const d = Math.hypot(h.uv[0] - last[0], h.uv[1] - last[1])
    if (this.lastPt) {
      const mm = this.lastPt.distanceTo(h.point)
      this.moved = mm
      this.snip += mm
      // Pointer events come in bursts: the speed is taken over at least 70 ms of travel.
      this.runMm += mm
      const dt = (stamp - this.lastT) / 1000
      if (dt >= 0.07) {
        this.speed = this.speed ? this.speed * 0.4 + 0.6 * (this.runMm / dt) : this.runMm / dt
        if (s === 'saw') {
          this.fastRun = this.speed > LIMITS.sawMmS ? this.fastRun + this.runMm : 0
          if (this.fastRun > LIMITS.sawRunMm) this.fastAt ??= h.uv
        }
        this.runMm = 0
        this.lastT = stamp
      }
      if (mm > 0.05) this.heading.lerp(h.point.clone().sub(this.lastPt).normalize(), 0.5)
    }
    if (!this.lastPt) ((this.lastT = stamp), (this.runMm = 0))
    this.stamp = stamp
    this.lastPt = h.point.clone()
    if (d >= 0.7 || this.path.length < 2) {
      this.liveMm += this.f.arcMm([last, h.uv], this.surface()!)
      this.path.push(h.uv)
      const n = h.point.clone().sub(this.f.frame!.c).normalize()
      if (s === 'incision') this.overlay.live.add(h.point.clone().addScaledVector(n, 0.25), n)
      else if (s === 'duracut') this.overlay.liveDura.add(h.point.clone().addScaledVector(n, 0.12), n)
      else this.f.mask.stamp('bone', { kind: 'path', pts: [last, h.uv], r: BONE_KERF_MM / 2 + 0.15 })
    }
    // Scissors open and close once every 9 mm of cut.
    this.rig.present(this.instrument(), h.uv, h.point, this.heading, { sink: s === 'saw' ? 2 : 0.5, mm: this.moved, close: 0.5 - 0.5 * Math.cos((this.snip / 9) * Math.PI * 2) })
    this.write()
    // A hole is reached: the pass is complete without letting go exactly on it.
    if (s === 'saw') {
      const i = this.holes.findIndex((o) => Math.hypot(o.c[0] - h.uv[0], o.c[1] - h.uv[1]) < PLAN.burrR * 0.7)
      if (i >= 0 && (i !== this.saw!.from || pathLength(this.path) > 60)) this.endSaw(i)
    }
    this.scene.redraw()
  }

  // ── The hands ──────────────────────────────────────────────────────

  /** While the drill is pressed a sideways drag leans it, about one degree for three pixels. */
  private tiltDrill(e: PointerEvent) {
    if (!this.tiltFrom) return
    const m = this.scene.camera.matrixWorld
    const x = (e.clientX - this.tiltFrom.x) / 3,
      y = (e.clientY - this.tiltFrom.y) / 3
    this.rig.tilt.setFromMatrixColumn(m, 0).multiplyScalar(x).addScaledVector(new T.Vector3().setFromMatrixColumn(m, 1), -y)
  }
  /** The wheel raises or lowers the handle while an instrument is in the tissue (otherwise it zooms as usual). */
  private onWheel = (e: WheelEvent) => {
    if (!this.active || this.active === 'burr') return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.rig.lean = Math.max(-40, Math.min(40, this.rig.lean - Math.sign(e.deltaY) * 2))
  }
  private onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (e.key.toLowerCase() !== 'h' || e.metaKey || e.ctrlKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA') return
    useHands3d.setState((s) => ({ on: !s.on }))
    this.bump()
  }
  /** The applier walks along the wound edge while the clips appear: a short demonstration. */
  private clipDemo(k: number) {
    const c = this.overlay.clipAt(k)
    if (!c || k >= 1 || !useHands3d.getState().on) return this.rig.hide()
    const f = this.f.frame!,
      r = this.f.surface('scalp')
    const p = f.point(c.q[0], c.q[1], r(c.q[0], c.q[1]))
    const into = f.point(c.q[0] + c.n[0], c.q[1] + c.n[1], r(c.q[0], c.q[1])).sub(p)
    // Down on the edge, let go, up and on to the next place: nine times in all.
    const beat = 0.5 - 0.5 * Math.cos(k * 9 * Math.PI * 2)
    this.rig.present('clips', c.q, p, into, { sink: -2 - 9 * beat, close: beat > 0.3 ? 1 : beat / 0.3 })
    this.writeGrip()
  }
  /** Gloves get wet and stained as the operation goes on: clean until the skin is cut. */
  private soil() {
    const at = (s: StepId) => this.todo > this.steps.indexOf(s)
    const cut = at('incision') ? 1 : this.step === 'incision' && this.cut.length > 4 ? 0.5 : 0
    this.rig.soil(0.35 + 0.3 * cut + (at('burr') ? 0.15 : 0), cut * (at('clips') ? 0.62 : 0.5))
  }
  /** Grip, angle and support of the instrument in use, written straight into the panel. */
  private writeGrip() {
    if (!this.gripOut) return
    const g = this.rig.live
    const lang = baseLang(useAtlas.getState().lang)
    const t = CRANIO_STRINGS[lang]
    let text = ''
    if (g) {
      const a = GRIPS[g.id]
      const on = t[`on_${a.surface}`]
      text = g.id === 'perforator' ? `${t.tiltOff} ${(90 - g.angle).toFixed(0)}°` : `${on} ${g.angle.toFixed(0)}°`
      if (g.off) text += ' ⚠'
      if (g.fit) text += ` · ${g.fit.restMm !== null ? `${t.restOn} · ` : STEADY.has(g.id) ? `${t.restOff} · ` : ''}${t.wrist} ${g.fit.wristDeg.toFixed(0)}°`
    }
    if (this.gripOut.textContent !== text) this.gripOut.textContent = text
  }

  /** Live numbers next to the help text. */
  private write() {
    this.writeGrip()
    if (!this.readout) return
    const t = CRANIO_STRINGS[baseLang(useAtlas.getState().lang)]
    const s = this.active
    this.readout.textContent =
      s === 'burr'
        ? `${t.mDepth} ${((this.holes[this.holes.length - 1]?.depth ?? 0) * 100).toFixed(0)} %`
        : `${this.liveMm.toFixed(0)} mm${s === 'saw' ? ` · ${t.mSpeed} ${this.speed.toFixed(0)} mm/s${this.speed > LIMITS.sawMmS ? ' ⚠' : ''}` : ''}`
  }

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer) return
    e.stopImmediatePropagation()
    this.pointer = -1
    try {
      this.host.releasePointerCapture(e.pointerId)
    } catch {
      /* not captured */
    }
    const s = this.active
    this.active = null
    if (s === 'incision') this.endCut()
    else if (s === 'burr') this.endHole()
    else if (s === 'saw' && this.saw) this.endSaw(null)
    else if (s === 'duracut') this.endDura()
    this.scene.redraw()
  }

  // ── Incision ───────────────────────────────────────────────────────

  private closable() {
    return this.cut.length > 10 && this.f.arcMm(this.cut, 'scalp') > 130 && polyArea(this.cut) > 2500
  }
  private endCut() {
    if (selfCrosses(tidy(this.cut, 4))) {
      this.cut = this.cut.slice(0, this.strokes.pop() ?? 0)
      this.redrawLive()
      this.say('msgLoop')
      this.bump()
      return
    }
    const end = this.cut[this.cut.length - 1],
      goal = PLAN.incision[PLAN.incision.length - 1]
    if (this.closable() && Math.hypot(end[0] - goal[0], end[1] - goal[1]) < 14) this.finishCut()
    else if (!this.closable()) this.say('msgShort')
    this.bump()
  }
  /** The drawn line becomes the incision and the flap. */
  finishCut() {
    if (this.step !== 'incision' || !this.closable()) return
    const path = tidy(this.cut)
    this.proc.incision = path
    this.cut = path
    const f = this.f
    f.rebuild('soft')
    const n = f.planNumbers()
    const add = (x: Omit<Fault, 'step'>) => this.faults.push({ step: 'incision', ...x })
    const sta = staDistance(f, path)
    if (sta.cut) add({ id: 'sta', level: 'error', at: sta.at })
    else if (sta.mm < LIMITS.staMm) add({ id: 'staNear', level: 'warn', value: sta.mm, at: sta.at })
    if (sta.parietal) add({ id: 'staParietal', level: 'note', at: sta.parietal })
    if (n.baseMm! < LIMITS.baseMm) add({ id: 'narrow', level: 'error', value: n.baseMm! })
    if (n.heightMm! / n.baseMm! > LIMITS.ratio) add({ id: 'ratio', level: 'error', value: n.heightMm! / n.baseMm! })
    const mid = this.midline(path)
    if (mid < 15) add({ id: 'midline', level: 'warn', value: mid })
    this.overlay.live.clear()
    this.say(null)
    this.advance()
  }
  /** Distance of the incision from the sagittal midline on the skin, mm (scene x = 0 is the MNI midline). */
  private midline(p: P2[]) {
    let d = Infinity
    for (const q of p) d = Math.min(d, Math.abs(this.f.frame!.point(q[0], q[1], this.f.surface('scalp')(q[0], q[1])).x))
    return d
  }

  // ── Burr holes ─────────────────────────────────────────────────────

  private applyHoles() {
    const p = this.proc
    p.burrs = this.holes.map((h) => h.c)
    p.burrDepth = this.holes.map((h) => h.depth)
    this.f.rebuild('bone')
    this.f.setStep('burr', this.holes.length ? 0.5 : 0)
  }
  private drillLoop = () => {
    if (this.active !== 'burr' || this.disposed) return
    const now = performance.now()
    const dt = Math.min(0.1, (now - this.lastT) / 1000)
    this.lastT = now
    const h = this.holes[this.holes.length - 1]
    const f = this.f
    const [u, v] = h.c
    const bone = f.surface('bone')(u, v) - f.grid!.inner(u, v)
    if (h.depth < 1) {
      h.depth = Math.min(1, h.depth + dt / DRILL_S)
      this.proc.burrDepth![this.holes.length - 1] = h.depth
      f.setStep('burr', 0.5)
      if (h.depth >= 1 && h.tool === 'perforator') this.say('stopped')
    } else if (h.tool === 'burr') {
      // No clutch: the burr goes on through the dura for as long as it is held.
      this.overT += dt
      h.pastMm = this.overT * 6
      if (this.overT > LIMITS.plungeS && !this.faults.some((x) => x.id === 'plunge' && x.at === h.c)) {
        this.faults.push({ id: 'plunge', step: 'burr', level: 'error', at: h.c, value: h.pastMm })
        this.bump()
      }
      const x = this.faults.find((y) => y.id === 'plunge' && y.at === h.c)
      if (x) x.value = h.pastMm
    }
    const turning = h.depth < 1 || h.tool === 'burr'
    this.rig.present('perforator', h.c, f.frame!.point(u, v, f.surface('bone')(u, v)), this.heading, { sink: bone * h.depth + Math.min(6, h.pastMm) })
    if (h.depth < 1 && this.rig.live) this.tiltMax = Math.max(this.tiltMax, 90 - this.rig.live.angle)
    if (turning) this.overlay.spin(now * 0.03)
    this.write()
    this.scene.redraw()
    requestAnimationFrame(this.drillLoop)
  }
  private endHole() {
    const h = this.holes[this.holes.length - 1]
    // Barely touched the bone: not a hole.
    if (h && h.depth < 0.08) this.holes.pop()
    else if (h && this.tiltMax > 90 - GRIPS.perforator.range[0]) this.faults.push({ id: 'tilt', step: 'burr', level: 'warn', at: h.c, value: this.tiltMax })
    this.rig.tilt.set(0, 0, 0)
    this.applyHoles()
    this.bump()
  }
  /** Go on to the craniotome. */
  finishHoles() {
    if (this.step !== 'burr' || this.active) return
    if (this.holes.filter((h) => h.depth >= 1).length < 2) return this.say('msgMoreHoles')
    this.holes = this.holes.filter((h) => h.depth >= 1)
    this.applyHoles()
    for (const g of this.gaps()) if (g > LIMITS.holeGapMm) this.faults.push({ id: 'gap', step: 'burr', level: 'warn', value: g })
    this.say(null)
    this.advance()
  }
  /** Distances between neighbouring holes around the flap, mm. */
  private gaps() {
    const n = this.holes.length
    if (n < 2) return []
    const c = this.holes.reduce((x, h) => [x[0] + h.c[0] / n, x[1] + h.c[1] / n] as P2, [0, 0] as P2)
    const o = this.holes.map((h) => h.c).sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]))
    return (n === 2 ? [[o[0], o[1]]] : o.map((q, i) => [q, o[(i + 1) % n]])).map((s) => this.f.arcMm(s as P2[], 'bone'))
  }

  // ── Craniotome ─────────────────────────────────────────────────────

  private endSaw(to: number | null) {
    const k = this.saw!.kerf
    // What was travelled since the last speed reading counts too: a short jerk is the fastest of all.
    const tail = this.runMm / Math.max(0.016, (this.stamp - this.lastT) / 1000)
    if (tail > LIMITS.sawMmS && this.fastRun + this.runMm > LIMITS.sawRunMm) this.fastAt ??= this.path[this.path.length - 1]
    this.runMm = 0
    this.saw = null
    if (this.active) this.active = null
    const ended = to !== null
    k.to = to
    k.pts = ended ? [...tidy([...this.path]), this.holes[to].c] : [...this.path]
    if (this.fastAt) {
      k.fast = this.fastAt
      this.faults.push({ id: 'sawFast', step: 'saw', level: 'error', at: this.fastAt })
    }
    if (pathLength(k.pts) > 3) this.kerfs.push(k)
    this.proc.kerfs = this.kerfs.map((x) => x.pts)
    const loop = closedLoop(this.holes, this.kerfs)
    if (loop) {
      this.proc.bone = loop
      this.finishSaw()
      return
    }
    this.f.setStep('saw', 0.5)
    this.say(ended ? null : 'msgContinue')
    this.bump()
  }
  private finishSaw() {
    const f = this.f
    f.rebuild('bone')
    const add = (x: Omit<Fault, 'step'>) => this.faults.push({ step: 'saw', ...x })
    const sss = f.sinusMm(this.proc.bone!)
    if (sss !== null && sss < LIMITS.sinusMm) add({ id: 'sinus', level: 'error', value: sss })
    const share = f.areaMm2(this.proc.bone!, 'bone') / f.areaMm2(PLAN.bone!, 'bone')
    if (share < LIMITS.boneShare) add({ id: 'smallBone', level: 'warn', value: share * 100 })
    this.say(null)
    this.advance()
  }

  // ── Dura ───────────────────────────────────────────────────────────

  private endDura() {
    const cut = tidy(this.path, 2)
    if (pathLength(cut) < 14) {
      this.redrawLive()
      return this.say('msgShort')
    }
    if (this.dura.length === 1 && !cruciateFromCuts(this.dura[0], cut)) {
      this.redrawLive()
      return this.say('msgCross')
    }
    this.dura.push(cut)
    this.redrawLive()
    if (this.dura.length === 2) {
      const f = this.f,
        p = this.proc
      p.duraCuts = this.dura
      p.dura = cruciateFromCuts(this.dura[0], this.dura[1], p.bone)!.leaves
      f.rebuild('dura')
      const add = (x: Omit<Fault, 'step'>) => this.faults.push({ step: 'duracut', ...x })
      const cuff = edgeDistance(f, this.dura.flat(), p.bone!)
      if (cuff.mm < LIMITS.duraCuffMm) add({ id: 'duraEdge', level: 'error', value: cuff.mm, at: cuff.at })
      for (const c of this.dura) {
        const x = crossesArtery(f, c)
        if (x && !this.faults.some((y) => y.id === 'mma')) add({ id: 'mma', level: 'note', at: x })
      }
      const n = f.planNumbers()
      if (n.duraAreaMm2 / n.boneAreaMm2 < LIMITS.duraShare) add({ id: 'smallDura', level: 'warn', value: (100 * n.duraAreaMm2) / n.boneAreaMm2 })
      this.overlay.liveDura.clear()
      this.advance()
    }
    this.sync()
    this.bump()
  }

  /** The live ribbons again from what is kept (after an undo or a refused stroke). */
  private redrawLive() {
    const draw = (line: Overlay['live'], lists: P2[][], which: 'scalp' | 'dura') => {
      line.clear()
      const r = this.f.surface(which)
      for (const p of lists)
        for (const q of p) {
          const pt = this.f.frame!.point(q[0], q[1], r(q[0], q[1]) + 0.2)
          line.add(pt, pt.clone().sub(this.f.frame!.c).normalize())
        }
    }
    draw(this.overlay.live, this.step === 'incision' ? [this.cut] : [], 'scalp')
    draw(this.overlay.liveDura, this.step === 'duracut' ? this.dura : [], 'dura')
  }

  // ── Numbers for the panel ──────────────────────────────────────────

  private cache: { key: string; m: Measures } | null = null
  measures(): Measures {
    const done = (s: StepId) => this.todo > this.steps.indexOf(s)
    const key = `${this.todo}|${this.holes.length}|${this.proc.incision.length}`
    if (this.cache?.key === key) return this.cache.m
    const f = this.f,
      p = this.proc,
      n = f.planNumbers()
    const inc = done('incision'),
      saw = done('saw'),
      dur = done('duracut')
    const c = this.holes.length ? this.holes : null
    const m: Measures = {
      incisionMm: inc ? n.incisionMm : null,
      baseMm: inc ? n.baseMm : null,
      heightMm: inc ? n.heightMm : null,
      ratio: inc ? n.heightMm! / n.baseMm! : null,
      staMm: inc ? staDistance(f, p.incision).mm : null,
      midlineMm: inc ? this.midline(p.incision) : null,
      holes: this.holes.length,
      gapsMm: this.gaps(),
      boneCm2: saw ? n.boneAreaMm2 / 100 : null,
      boneShare: saw ? n.boneAreaMm2 / f.areaMm2(PLAN.bone!, 'bone') : null,
      boneMm: c ? c.reduce((x, h) => x + (f.surface('bone')(...h.c) - f.grid!.inner(...h.c)) / c.length, 0) : null,
      sinusMm: saw ? f.sinusMm(p.bone!) : null,
      duraCm2: dur ? n.duraAreaMm2 / 100 : null,
      cuffMm: dur ? edgeDistance(f, p.duraCuts!.flat(), p.bone!).mm : null,
    }
    this.cache = { key, m }
    return m
  }

  view(): ScenarioView {
    return {
      steps: this.steps,
      todo: this.todo,
      auto: [...this.auto],
      busy: !!this.raf,
      canFinish: this.step === 'incision' ? this.closable() : this.step === 'burr' ? this.holes.filter((h) => h.depth >= 1).length >= 2 : false,
      faults: this.faults,
      measures: this.measures(),
      drill: this.drill,
      guide: this.guide,
      seconds: ((this.tEnd ?? performance.now()) - this.t0) / 1000,
      strokes:
        this.step === 'incision'
          ? this.strokes.length
          : this.step === 'saw'
            ? this.kerfs.length
            : this.step === 'duracut'
              ? this.dura.length
              : this.step === 'burr'
                ? this.holes.length
                : 0,
    }
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.rig.dispose()
    this.host.removeEventListener('wheel', this.onWheel, true)
    window.removeEventListener('keydown', this.onKey)
    this.host.removeEventListener('pointerdown', this.onDown, true)
    this.host.removeEventListener('pointermove', this.onMove, true)
    this.host.removeEventListener('pointerup', this.onUp, true)
    this.host.removeEventListener('pointercancel', this.onUp, true)
    this.host.style.cursor = ''
    this.f.onApply = null
    this.f.setFilm(0)
    this.overlay.dispose()
    useCraniotomy.setState({ message: null })
  }
}

function edgeNear(q: P2, p: P2[]) {
  let d = Infinity
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const du = p[i][0] - p[j][0],
      dv = p[i][1] - p[j][1]
    const t = Math.max(0, Math.min(1, ((q[0] - p[j][0]) * du + (q[1] - p[j][1]) * dv) / (du * du + dv * dv || 1)))
    d = Math.min(d, Math.hypot(q[0] - p[j][0] - du * t, q[1] - p[j][1] - dv * t))
  }
  return d
}
