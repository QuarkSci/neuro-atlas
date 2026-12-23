import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { inPoly, segDist, type P2 } from '../anatomy/exposure'
import type { OperativeField } from '../anatomy/operativeField'
import type { DrivenTool, HandFit, HandsWorld, SurgeonHands } from '../hands3d/SurgeonHands'
import type { InstrumentId } from '../hands3d/instruments'
import { GRIPS, type GripId } from './grips'
import type { Overlay } from './overlay'

/**
 * The surgeon at the craniotomy (RL-C2): how every instrument is presented to the tissue, and the hands that hold it.
 *
 * The pose of an instrument comes from the surface it works on (true local normal), the direction of travel and the side the surgeon
 * stands on. A hand then takes it (src/or/hands3d); if the hand would be inside the cloth, the folded flap, a hook or the other hand, the
 * handle is turned or raised until it is clear, as a surgeon shifts the elbow. Without hands the same poses draw the bare instrument.
 */

const MODEL: Record<GripId, InstrumentId> = {
  scalpel: 'cr-scalpel',
  clips: 'cr-applier',
  perforator: 'cr-perforator',
  craniotome: 'cr-craniotome',
  scissors: 'cr-scissors',
  forceps: 'cr-forceps',
}
const RAD = Math.PI / 180
/** Clearance a posed hand must keep, mm. */
const CLEAR = 1
/** Time one mouse move may spend on looking for an easier pose, ms. */
const SEARCH_MS = 3
const BED_CLIP = 3.2
const BED_MM = 100
const BED_CELL = 2
const BED_N = (2 * BED_MM) / BED_CELL + 1

export interface GripLive {
  id: GripId
  /** Angle between the shaft and the surface, degrees (90 = perpendicular). */
  angle: number
  /** Off the recommended range. */
  off: boolean
  fit: HandFit | null
}

interface Swing {
  /** Turn of the handle about the normal and its raise, degrees: now, and where it is heading. */
  da: number
  de: number
  ga: number
  ge: number
  /** Where the last search was made. */
  at: T.Vector3 | null
  cost: number
  /** Candidates still to be tried, and the best so far. */
  queue: [number, number][]
  best: { a: number; e: number; cost: number }
  /** Everything tried in this search, for the round handles that are checked again with the whole hand. */
  tried: { a: number; e: number; cost: number }[]
}
const swing = (): Swing => ({ da: 0, de: 0, ga: 0, ge: 0, at: null, cost: 0, queue: [], best: { a: 0, e: 0, cost: 1e9 }, tried: [] })

export class SurgeonRig implements HandsWorld {
  private f: OperativeField
  private overlay: Overlay
  private hands: SurgeonHands | null
  readonly eye = new T.Vector3()
  readonly target = new T.Vector3()
  /** From the patient's head to the surgeon's right hand, and to the left one, in the plane of the field. */
  private base = { dom: new T.Vector3(), sec: new T.Vector3() }
  private right = new T.Vector3()
  private swing: Record<'dom' | 'sec', Swing> = { dom: swing(), sec: swing() }
  private azimuth: number | null = null
  step = 0
  readonly up = new T.Vector3()
  private away = false
  private aside = 0
  /** Degrees the user leans the handle away from its usual angle (mouse wheel). */
  lean = 0
  /** The perforator's tilt (a drag while drilling), in the plane of the bone, degrees along each scene axis. */
  readonly tilt = new T.Vector3()
  live: GripLive | null = null
  private flap: { key: string; bvh: MeshBVH; half: Float32Array; index: ArrayLike<number>; box: T.Box3; thick: number } | null = null

  constructor(f: OperativeField, overlay: Overlay, hands: SurgeonHands | null) {
    this.f = f
    this.overlay = overlay
    this.hands = hands
    const p = f.pose('surgeon')!
    this.eye.copy(p.pos)
    this.target.copy(p.target)
    this.up.copy(f.frame!.n)
    const look = this.target.clone().sub(this.eye).normalize()
    this.right.crossVectors(look, new T.Vector3(0, 0, 1)).normalize()
    const down = new T.Vector3().crossVectors(look, this.right).normalize()
    this.base.dom.copy(this.right).multiplyScalar(0.62).addScaledVector(down, 0.78).normalize()
    this.base.sec.copy(this.right).multiplyScalar(-0.8).addScaledVector(down, 0.6).normalize()
    hands?.drive(this)
  }

  // ── What the hands must not enter ────────────────────────────────────

  clearance(p: T.Vector3): number {
    const f = this.f
    const F = f.frame!
    const d = p.clone().sub(F.c)
    const r = d.length()
    if (r > 260) return r - 130
    d.divideScalar(r || 1)
    const uv = F.uv(p)
    const bed = uv && Math.abs(uv[0]) < BED_MM - BED_CELL && Math.abs(uv[1]) < BED_MM - BED_CELL ? this.bedAt(uv[0], uv[1]) : f.clothRadius(d)
    let out = (r - bed) * 0.94
    if (out > 40) return out
    const s = this.flapSheet()
    if (s) {
      const hit = s.box.distanceToPoint(p) < out + s.thick ? s.bvh.closestPointToPoint(p, undefined, 0, Math.max(0.1, out + s.thick)) : null
      if (hit) out = Math.min(out, hit.distance - s.half[s.index[hit.faceIndex * 3]])
    }
    for (const c of this.overlay.hookCaps) out = Math.min(out, capsule(p, c.a, c.b) - c.r)
    return out
  }

  /** Radius of the top of cloth, skin, clips or opened bone over a patch point: looked up once per cell of a 2 mm grid, then blended. */
  private bedAt(u: number, v: number) {
    const x = (u + BED_MM) / BED_CELL,
      y = (v + BED_MM) / BED_CELL
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = x - i,
      b = y - j
    const at = (i: number, j: number) => {
      const k = i * BED_N + j
      const c = this.bed[k]
      return c === c ? c : (this.bed[k] = this.bedRaw(i * BED_CELL - BED_MM, j * BED_CELL - BED_MM))
    }
    return (at(i, j) * (1 - b) + at(i, j + 1) * b) * (1 - a) + (at(i + 1, j) * (1 - b) + at(i + 1, j + 1) * b) * a
  }
  private bed = new Float32Array(BED_N * BED_N).fill(NaN)
  private bedKey = ''
  private bedRaw(u: number, v: number) {
    const f = this.f,
      g = f.progress
    const F = f.frame!
    const ring = f.proc!.incision
    if (g.flap > 0.5 && g.skinclose < 0.5 && inPoly(u, v, ring)) {
      const bone = f.proc!.bone
      const gone = g.boneoff >= 1 && g.boneback === 0 && bone && inPoly(u, v, bone)
      return f.surface(gone ? 'dura' : 'bone')(u, v)
    }
    const skin = f.surface('scalp')(u, v)
    const clip = g.clips > 0 && g.skinclose === 0 && near([u, v], ring) < 8 ? skin + BED_CLIP : skin
    return Math.max(f.clothRadius(F.dir(u, v)), clip)
  }
  /** The field has changed (a step, a cut): the beds are looked up afresh. */
  private freshen() {
    const g = this.f.progress
    const ring = this.f.proc!.incision
    const key = [g.flap > 0.5, g.skinclose < 0.5, g.skinclose === 0, g.boneoff >= 1, g.boneback === 0, g.clips > 0, ring.length, ring[0], this.f.proc!.bone?.length].join()
    if (key !== this.bedKey) this.bed.fill(NaN)
    this.bedKey = key
  }

  /** The folded flap as its middle sheet and half its thickness there (rebuilt when it has come to rest somewhere else). */
  private flapSheet() {
    const g = this.f.progress
    if (g.flap < 1 || g.skinclose >= 1) return null
    const ring = this.f.proc!.incision
    const key = `${ring.length}:${ring[0]}:${ring[ring.length >> 1]}:${g.skinclose > 0 ? g.skinclose.toFixed(2) : 0}`
    if (this.flap?.key === key) return this.flap
    const step = 4
    const us = ring.map((q) => q[0]),
      vs = ring.map((q) => q[1])
    const u0 = Math.min(...us),
      v0 = Math.min(...vs)
    const nu = Math.ceil((Math.max(...us) - u0) / step) + 1,
      nv = Math.ceil((Math.max(...vs) - v0) / step) + 1
    const pos: number[] = [],
      half: number[] = [],
      idx: number[] = []
    const id = new Int32Array(nu * nv).fill(-1)
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const u = u0 + i * step,
          v = v0 + j * step
        if (!inPoly(u, v, ring)) continue
        const depth = this.f.depths(u, v).floor
        const a = this.f.flapPoint(u, v, 0),
          b = this.f.flapPoint(u, v, -depth)
        id[i * nv + j] = pos.length / 3
        half.push(a.distanceTo(b) / 2)
        a.add(b).multiplyScalar(0.5)
        pos.push(a.x, a.y, a.z)
      }
    for (let i = 0; i + 1 < nu; i++)
      for (let j = 0; j + 1 < nv; j++) {
        const q = [id[i * nv + j], id[(i + 1) * nv + j], id[(i + 1) * nv + j + 1], id[i * nv + j + 1]]
        if (q[0] >= 0 && q[1] >= 0 && q[2] >= 0) idx.push(q[0], q[1], q[2])
        if (q[0] >= 0 && q[2] >= 0 && q[3] >= 0) idx.push(q[0], q[2], q[3])
      }
    if (!idx.length) return null
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)
    const bvh = new MeshBVH(geo)
    this.flap = {
      key,
      bvh,
      half: new Float32Array(half),
      index: geo.index!.array,
      box: new T.Box3().setFromBufferAttribute(geo.attributes.position as T.BufferAttribute),
      thick: Math.max(...half),
    }
    return this.flap
  }

  // ── Presenting an instrument ─────────────────────────────────────────

  /** Outward normal of a surface at a patch point, from its real shape within ±5 mm. */
  normal(q: P2, which: 'scalp' | 'bone' | 'dura') {
    const r = this.f.surface(which),
      F = this.f.frame!
    const at = (u: number, v: number) => F.point(u, v, r(u, v))
    const n = at(q[0] + 5, q[1])
      .sub(at(q[0] - 5, q[1]))
      .cross(at(q[0], q[1] + 5).sub(at(q[0], q[1] - 5)))
      .normalize()
    return n.dot(at(q[0], q[1]).sub(F.c)) < 0 ? n.negate() : n
  }

  /** A direction in the surface: `base` turned by `deg` about the normal. */
  private side(which: 'dom' | 'sec', n: T.Vector3, deg = 0) {
    const b = this.base[which].clone()
    return b
      .addScaledVector(n, -b.dot(n))
      .normalize()
      .applyAxisAngle(n, deg * RAD)
  }

  /** The angle (degrees about the normal) from the surgeon's own side to the line of travel, either way along it, followed smoothly. */
  private follow(n: T.Vector3, heading: T.Vector3, mm: number, backwards: boolean, limit: number) {
    const b = this.side('dom', n)
    const h = heading.clone().addScaledVector(n, -heading.dot(n))
    let want = 0
    if (h.lengthSq() > 0.05) {
      h.normalize()
      if (backwards) h.negate()
      want = Math.atan2(new T.Vector3().crossVectors(b, h).dot(n), b.dot(h)) / RAD
      // A blade cuts towards or away from the surgeon alike: the nearer of the two, with some loyalty to the present one.
      if (!backwards) {
        const now = this.azimuth ?? 0
        const alt = want > 0 ? want - 180 : want + 180
        if (Math.abs(alt - now) + Math.abs(alt) * 0.3 < Math.abs(want - now) + Math.abs(want) * 0.3) want = alt
      }
    }
    want = Math.max(-limit, Math.min(limit, want))
    if (this.azimuth === null) this.azimuth = want
    const max = 1.5 + mm * 5
    this.azimuth += Math.max(-max, Math.min(max, want - this.azimuth))
    return this.azimuth
  }

  /** Shaft orientation: leaving the tissue towards `az` at `el` degrees; `x` is the instrument's own x axis, made square to the shaft. */
  private frame(n: T.Vector3, az: T.Vector3, el: number, x: T.Vector3) {
    const y = az
      .clone()
      .multiplyScalar(Math.cos(el * RAD))
      .addScaledVector(n, Math.sin(el * RAD))
      .normalize()
    const X = x.clone().addScaledVector(y, -x.dot(y)).normalize()
    return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(X, y, new T.Vector3().crossVectors(X, y)))
  }

  /**
   * Let a hand take the instrument. `make(da, de)` builds it with the handle swung by da degrees about the normal and raised by de. The
   * easiest pose is looked for: clear of everything, the wrist not forced, the tip in view. A search is made when the instrument has moved
   * on a little; in between the handle glides to what was found.
   */
  private settle(which: 'dom' | 'sec', make: (da: number, de: number) => DrivenTool): DrivenTool {
    const h = this.hands
    const s = this.swing[which]
    const first = make(s.da, s.de)
    const now = h?.fit(which, first)
    if (!h || !now) return make(0, 0)
    const free = first.roll === 'free'
    // The whole hand, not only its coarse points: a finger beside the tip is the first to touch the edge of the wound.
    const whole = first.roll !== 'fixed'
    const room = (d: DrivenTool, f = h.fit(which, d)!) => (whole ? this.room(which, d, f.clearMm) : f.clearMm)
    const tight = room(first, now) < CLEAR
    const moved = s.at ? s.at.distanceTo(first.tip) : Infinity
    if (moved > 12 || (moved > 2.5 && tight) || (moved > 5 && now.cost > s.cost + 0.35)) {
      const now0 = !s.at || (whole ? tight : now.clearMm < 0)
      s.at = first.tip.clone()
      s.best = { a: 0, e: 0, cost: 1e9 }
      s.queue = []
      s.tried = []
      for (const e of free ? [0, 12, 24] : [0, 12, 26, 40]) for (const a of free ? [0, 60, -60, 120, -120, 180] : [0, 20, -20, 40, -40, 65, -65]) s.queue.push([a, e])
      if (now0) this.search(which, make, Infinity)
      if (moved === Infinity) ((s.da = s.ga), (s.de = s.ge))
    }
    // Otherwise a few at a time, so that the instrument stays under the mouse.
    if (s.queue.length) this.search(which, make, SEARCH_MS)
    const glide = (x: number, g: number) => x + Math.max(-9, Math.min(9, g - x))
    const a = glide(s.da, s.ga),
      e = glide(s.de, s.ge)
    // On the way there the handle must not pass through anything: then it goes straight over.
    const ok = (a === s.ga && e === s.ge) || room(make(a, e)) >= (whole ? CLEAR : 0)
    s.da = ok ? a : s.ga
    s.de = ok ? e : s.ge
    return make(s.da, s.de)
  }

  /** Room of the whole hand, and for the second hand of its forearm too (`fit`): the coarse points alone let a finger into the working hand. */
  private room(which: 'dom' | 'sec', d: DrivenTool, fitMm: number) {
    const mm = this.hands!.spare(which, d)
    return which === 'sec' ? Math.min(mm, fitMm) : mm
  }

  private search(which: 'dom' | 'sec', make: (da: number, de: number) => DrivenTool, ms: number) {
    const h = this.hands!,
      s = this.swing[which]
    const t0 = performance.now()
    h.wide = make(0, 0).roll !== 'fixed'
    while (s.queue.length && performance.now() - t0 < ms) {
      const [a, e] = s.queue.shift()!
      const c = h.fit(which, make(a, e))!.cost + Math.abs(a) * 0.006 + e * 0.012 + (Math.abs(a - s.da) + Math.abs(e - s.de)) * 0.003
      s.tried.push({ a, e, cost: c })
      if (c < s.best.cost) s.best = { a, e, cost: c }
    }
    h.wide = false
    if (s.queue.length) return
    if (make(0, 0).roll !== 'fixed') {
      // The easiest one with room for the whole hand; failing that, the one with the most room.
      let most = -99
      for (const t of s.tried.sort((x, y) => x.cost - y.cost)) {
        const d = make(t.a, t.e)
        const room = this.room(which, d, h.fit(which, d)!.clearMm)
        if (room > most) ((most = room), (s.best = t))
        if (room >= CLEAR) break
      }
    }
    s.ga = s.best.a
    s.ge = s.best.e
    s.cost = s.best.cost
  }

  /** Show instrument `id` at a point of the field. `heading`: direction of travel; `mm`: travelled since the last call. */
  present(id: GripId, q: P2, p: T.Vector3, heading: T.Vector3, o: { sink?: number; mm?: number; close?: number } = {}) {
    this.freshen()
    // Working at the far side of the field the surgeon stands further that way, so that the arm does not cross the line of sight.
    const b = this.side('dom', this.up)
    const way = Math.sign(new T.Vector3().crossVectors(b, this.right).dot(this.up))
    this.aside = Math.max(-28, Math.min(28, (p.clone().sub(this.target).dot(this.right) / 80) * 30)) * way
    this.turn(0)
    const which = id === 'perforator' || id === 'craniotome' ? 'bone' : id === 'scissors' ? 'dura' : 'scalp'
    const n = this.normal(q, which)
    const tip = p.clone().addScaledVector(n, -(o.sink ?? 0))
    const mm = o.mm ?? 0
    const tool = (g: GripId, quat: T.Quaternion, at = tip, extra: Partial<DrivenTool> = {}): DrivenTool => ({
      id: MODEL[g],
      tip: at,
      quat,
      roll: 'fixed',
      model: this.overlay.tool(g),
      ...extra,
    })
    let dom: DrivenTool,
      sec: DrivenTool | null = null
    if (id === 'scalpel') {
      const az = this.follow(n, heading, mm, false, 90)
      this.turn(az)
      // The blade stands in the plane of the normal and the cut: square to the skin, its belly down.
      dom = this.settle('dom', (a, e) =>
        tool(id, this.frame(n, this.side('dom', n, az + a * 0.35), clampEl(Math.min(GRIPS.scalpel.range[1], GRIPS.scalpel.angle + e) + this.lean), n.clone().negate())),
      )
    } else if (id === 'perforator') {
      const t = this.tilt.clone().addScaledVector(n, -this.tilt.dot(n))
      const deg = Math.min(40, t.length())
      const y = n.clone()
      if (deg > 0.2) y.applyAxisAngle(new T.Vector3().crossVectors(n, t.normalize()).normalize(), deg * RAD)
      const quat = new T.Quaternion().setFromUnitVectors(UP, y)
      dom = tool(id, quat, tip, { roll: 'free' })
    } else if (id === 'craniotome') {
      // The footplate leads along the cut (tool x); the shaft leans back a little.
      const h = heading.clone().addScaledVector(n, -heading.dot(n))
      if (h.lengthSq() < 0.05) h.copy(this.side('dom', n)).negate()
      h.normalize()
      dom = this.settle('dom', (a, e) => {
        // The body leans back along the cut and towards the surgeon; `e` takes it from the usual angle to the lowest one allowed.
        const back = this.side('dom', n, a)
          .addScaledVector(h, Math.abs(a) > 90 ? 0 : -1)
          .normalize()
        return tool(id, this.frame(n, back, clampEl(GRIPS.craniotome.angle + this.lean - e * 0.5), h), tip, { roll: 'free', rest: true })
      })
    } else if (id === 'clips') {
      const x = heading.clone().addScaledVector(n, -heading.dot(n)).normalize()
      if (x.dot(this.right) < 0) x.negate()
      x.lerp(this.right.clone().addScaledVector(n, -this.right.dot(n)).normalize(), 0.55)
      dom = this.settle('dom', (a, e) =>
        tool(id, this.frame(n, this.side('dom', n, a), clampEl(Math.min(GRIPS.clips.range[1], GRIPS.clips.angle + e)), x), tip, { close: o.close }),
      )
    } else {
      const az = this.follow(n, heading, mm, true, 65)
      dom = this.settle('dom', (a, e) =>
        tool('scissors', this.frame(n, this.side('dom', n, az + a), clampEl(Math.min(GRIPS.scissors.range[1], GRIPS.scissors.angle + e) + this.lean), n.clone().negate()), tip, {
          close: o.close,
        }),
      )
      // The other hand lifts the edge of the dura beside the cut.
      const left = this.side('sec', n)
      const at = tip.clone().addScaledVector(left, 11)
      const uv = this.f.frame!.uv(at)
      if (uv) this.f.frame!.point(uv[0], uv[1], this.f.surface('dura')(uv[0], uv[1]) + 0.4, at)
      this.turn(az + this.swing.dom.da)
      // The working hand is placed first: the second one keeps clear of it.
      this.hands?.lead(dom)
      sec = this.settle('sec', (a, e) =>
        tool('forceps', this.frame(n, this.side('sec', n, a), clampEl(Math.min(GRIPS.forceps.range[1], GRIPS.forceps.angle + e)), this.right), at, {
          close: mm > 0 ? 1 : 0.4,
          roll: 'with',
        }),
      )
      // No room beside the working hand: the second one is withdrawn, and comes back when there is.
      const gap = this.hands ? this.room('sec', sec, this.hands.fit('sec', sec)?.clearMm ?? 99) : 99
      this.away = gap < (this.away ? 4 : CLEAR)
      if (this.away) sec = null
    }
    this.overlay.showTools(sec ? ['scissors', 'forceps'] : [id])
    if (this.hands) this.hands.hold(dom, sec)
    else for (const d of [dom, sec]) if (d?.model) (d.model.position.copy(d.tip), d.model.quaternion.copy(d.quat))
    for (const d of [dom, sec]) (d?.model?.userData.squeeze as ((f: number) => void) | undefined)?.(d!.close ?? 0)
    const y = UP.clone().applyQuaternion(dom.quat)
    const angle = Math.asin(Math.min(1, Math.abs(y.dot(n)))) / RAD
    const [lo, hi] = GRIPS[id].range
    this.live = { id, angle, off: angle < lo - 0.5 || angle > hi + 0.5, fit: this.hands?.lastFit('dom') ?? null }
  }

  /** The surgeon steps round with the instrument: part of its turn is taken by the feet, not the wrist. */
  private turn(azimuth: number) {
    this.step = Math.round(Math.max(-34, Math.min(34, azimuth * 0.45 + this.aside)) / 2) * 2 * RAD
  }

  hide() {
    this.overlay.showTools([])
    this.hands?.hold(null, null)
    this.live = null
  }
  /** A new stroke or step: the arm starts from the surgeon's own side again. */
  reset() {
    this.azimuth = null
    this.step = 0
    for (const s of [this.swing.dom, this.swing.sec]) Object.assign(s, swing())
    this.lean = 0
    this.tilt.set(0, 0, 0)
  }
  soil(wet: number, blood: number) {
    this.hands?.setSoil(wet, blood)
  }

  dispose() {
    this.hands?.drive(null)
    this.flap = null
  }
}

const UP = new T.Vector3(0, 1, 0)
const clampEl = (d: number) => Math.max(18, Math.min(88, d))
const near = (q: P2, p: P2[]) => {
  let d = Infinity
  for (let i = 0; i + 1 < p.length; i++) d = Math.min(d, segDist(q[0], q[1], p[i], p[i + 1]))
  return d
}
const _a = new T.Vector3(),
  _b = new T.Vector3()
const capsule = (p: T.Vector3, a: T.Vector3, b: T.Vector3) => {
  _a.subVectors(b, a)
  _b.subVectors(p, a)
  const t = Math.min(1, Math.max(0, _b.dot(_a) / (_a.lengthSq() || 1)))
  return _b.addScaledVector(_a, -t).length()
}
