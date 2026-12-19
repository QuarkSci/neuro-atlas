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
const BED_CLIP = 3.2

export interface GripLive {
  id: GripId
  /** Angle between the shaft and the surface, degrees (90 = perpendicular). */
  angle: number
  /** Off the recommended range. */
  off: boolean
  fit: HandFit | null
}

interface Swing {
  da: number
  de: number
}

export class SurgeonRig implements HandsWorld {
  private f: OperativeField
  private overlay: Overlay
  private hands: SurgeonHands | null
  readonly eye = new T.Vector3()
  readonly target = new T.Vector3()
  /** From the patient's head to the surgeon's right hand, and to the left one, in the plane of the field. */
  private base = { dom: new T.Vector3(), sec: new T.Vector3() }
  private right = new T.Vector3()
  private swing: Record<'dom' | 'sec', Swing> = { dom: { da: 0, de: 0 }, sec: { da: 0, de: 0 } }
  private azimuth: number | null = null
  /** Degrees the user leans the handle away from its usual angle (mouse wheel). */
  lean = 0
  /** The perforator's tilt (a drag while drilling), in the plane of the bone, degrees along each scene axis. */
  readonly tilt = new T.Vector3()
  live: GripLive | null = null
  private flap: { key: string; bvh: MeshBVH; half: Float32Array; index: ArrayLike<number> } | null = null

  constructor(f: OperativeField, overlay: Overlay, hands: SurgeonHands | null) {
    this.f = f
    this.overlay = overlay
    this.hands = hands
    const p = f.pose('surgeon')!
    this.eye.copy(p.pos)
    this.target.copy(p.target)
    const look = this.target.clone().sub(this.eye).normalize()
    this.right.crossVectors(look, new T.Vector3(0, 0, 1)).normalize()
    const down = new T.Vector3().crossVectors(look, this.right).normalize()
    this.base.dom.copy(this.right).multiplyScalar(0.62).addScaledVector(down, 0.78).normalize()
    this.base.sec.copy(this.right).multiplyScalar(-0.8).addScaledVector(down, 0.6).normalize()
    hands?.drive(this)
  }

  // ── What the hands must not enter ────────────────────────────────────

  clearance(p: T.Vector3): number {
    const f = this.f,
      g = f.progress
    const F = f.frame!
    const d = p.clone().sub(F.c)
    const r = d.length()
    if (r > 260) return r - 130
    d.divideScalar(r || 1)
    let bed = f.clothRadius(d)
    const uv = F.uv(p)
    if (uv && Math.abs(uv[0]) < 100 && Math.abs(uv[1]) < 100) {
      const ring = f.proc!.incision
      const open = g.flap > 0.5 && g.skinclose < 0.5 && inPoly(uv[0], uv[1], ring)
      if (open) {
        const bone = f.proc!.bone
        const gone = g.boneoff >= 1 && g.boneback === 0 && bone && inPoly(uv[0], uv[1], bone)
        bed = f.surface(gone ? 'dura' : 'bone')(uv[0], uv[1])
      } else bed = Math.max(bed, f.surface('scalp')(uv[0], uv[1]))
      if (g.clips > 0 && g.skinclose === 0 && near(uv, ring) < 8) bed = Math.max(bed, f.surface('scalp')(uv[0], uv[1]) + BED_CLIP)
    }
    let out = (r - bed) * 0.94
    if (out > 40) return out
    const s = this.flapSheet()
    if (s) {
      const hit = s.bvh.closestPointToPoint(p, undefined, 0, 45)
      if (hit) out = Math.min(out, hit.distance - s.half[s.index[hit.faceIndex * 3]])
    }
    for (const c of this.overlay.hookCaps) out = Math.min(out, capsule(p, c.a, c.b) - c.r)
    return out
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
    this.flap = { key, bvh, half: new Float32Array(half), index: geo.index!.array }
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
   * Let a hand take the instrument. `make(da, de)` builds it with the handle swung by da degrees about the normal and raised by de; the
   * smallest change that keeps the hand clear is used, and it is given back as soon as there is room again.
   */
  private settle(which: 'dom' | 'sec', make: (da: number, de: number) => DrivenTool): DrivenTool {
    const h = this.hands
    const s = this.swing[which]
    const clear = (a: number, e: number) => h?.fit(which, make(a, e))?.clearMm ?? 99
    if (!h || clear(0, 0) >= CLEAR) {
      s.da *= 0.6
      s.de *= 0.6
      if (Math.abs(s.da) + Math.abs(s.de) < 1 || clear(s.da, s.de) < CLEAR) s.da = s.de = 0
      return make(s.da, s.de)
    }
    if (clear(s.da, s.de) >= CLEAR) {
      const a = s.da * 0.85,
        e = s.de * 0.85
      if (clear(a, e) >= CLEAR + 0.5) ((s.da = a), (s.de = e))
      return make(s.da, s.de)
    }
    let best = { a: s.da, e: s.de, c: -1e9, cost: 1e9 }
    for (const e of [0, 8, 16, 26, 38, 50])
      for (const a of [0, 15, -15, 30, -30, 50, -50, 75, -75]) {
        const c = clear(a, e)
        const cost = (c >= CLEAR ? 0 : 1000 - c * 10) + Math.abs(a) + e * 1.4 + (Math.abs(a - s.da) + Math.abs(e - s.de)) * 0.3
        if (cost < best.cost) best = { a, e, c, cost }
      }
    s.da = best.a
    s.de = best.e
    return make(s.da, s.de)
  }

  /** Show instrument `id` at a point of the field. `heading`: direction of travel; `mm`: travelled since the last call. */
  present(id: GripId, q: P2, p: T.Vector3, heading: T.Vector3, o: { sink?: number; mm?: number; close?: number } = {}) {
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
      // The blade stands in the plane of the normal and the cut: square to the skin, its belly down.
      dom = this.settle('dom', (a, e) => tool(id, this.frame(n, this.side('dom', n, az + a * 0.35), clampEl(GRIPS.scalpel.angle + this.lean + e), n.clone().negate())))
    } else if (id === 'perforator') {
      const t = this.tilt.clone().addScaledVector(n, -this.tilt.dot(n))
      const deg = Math.min(40, t.length())
      const y = n.clone()
      if (deg > 0.2) y.applyAxisAngle(new T.Vector3().crossVectors(n, t.normalize()).normalize(), deg * RAD)
      const quat = new T.Quaternion().setFromUnitVectors(UP, y)
      dom = tool(id, quat, tip, { roll: 'free' })
      this.hands?.fit('dom', dom)
    } else if (id === 'craniotome') {
      // The footplate leads along the cut (tool x); the shaft leans back a little.
      const h = heading.clone().addScaledVector(n, -heading.dot(n))
      if (h.lengthSq() < 0.05) h.copy(this.side('dom', n)).negate()
      h.normalize()
      dom = this.settle('dom', (a, e) => {
        const back = h
          .clone()
          .negate()
          .lerp(this.side('dom', n, a), 0.25 + Math.min(0.75, e / 30))
          .normalize()
        return tool(id, this.frame(n, back, clampEl(GRIPS.craniotome.angle + this.lean - Math.max(0, e - 30)), h), tip, { roll: 'free', rest: true })
      })
    } else if (id === 'clips') {
      const x = heading.clone().addScaledVector(n, -heading.dot(n)).normalize()
      if (x.dot(this.right) < 0) x.negate()
      x.lerp(this.right.clone().addScaledVector(n, -this.right.dot(n)).normalize(), 0.55)
      dom = this.settle('dom', (a, e) => tool(id, this.frame(n, this.side('dom', n, a), clampEl(GRIPS.clips.angle + e), x), tip, { close: o.close }))
    } else {
      const az = this.follow(n, heading, mm, true, 100)
      dom = this.settle('dom', (a, e) =>
        tool('scissors', this.frame(n, this.side('dom', n, az + a), clampEl(GRIPS.scissors.angle + this.lean + e), n.clone().negate()), tip, { close: o.close, rest: true }),
      )
      // The other hand lifts the edge of the dura beside the cut.
      const left = this.side('sec', n)
      const at = tip.clone().addScaledVector(left, 11)
      const uv = this.f.frame!.uv(at)
      if (uv) this.f.frame!.point(uv[0], uv[1], this.f.surface('dura')(uv[0], uv[1]) + 0.4, at)
      // The working hand is placed first: the second one keeps clear of it.
      this.hands?.lead(dom)
      sec = this.settle('sec', (a, e) =>
        tool('forceps', this.frame(n, this.side('sec', n, a), clampEl(GRIPS.forceps.angle + e), this.right), at, { close: mm > 0 ? 1 : 0.4, roll: 'with', rest: true }),
      )
    }
    this.overlay.showTools(id === 'scissors' ? ['scissors', 'forceps'] : [id])
    if (this.hands) this.hands.hold(dom, sec)
    else for (const d of [dom, sec]) if (d?.model) (d.model.position.copy(d.tip), d.model.quaternion.copy(d.quat))
    for (const d of [dom, sec]) (d?.model?.userData.squeeze as ((f: number) => void) | undefined)?.(d!.close ?? 0)
    const y = UP.clone().applyQuaternion(dom.quat)
    const angle = Math.asin(Math.min(1, Math.abs(y.dot(n)))) / RAD
    const [lo, hi] = GRIPS[id].range
    this.live = { id, angle, off: angle < lo - 0.5 || angle > hi + 0.5, fit: this.hands?.lastFit('dom') ?? null }
  }

  hide() {
    this.overlay.showTools([])
    this.hands?.hold(null, null)
    this.live = null
  }
  /** A new stroke or step: the arm starts from the surgeon's own side again. */
  reset() {
    this.azimuth = null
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
