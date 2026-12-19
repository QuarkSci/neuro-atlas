import * as T from 'three'
import { gapeMm, inPoly, pathLength, partialPath, type P2 } from '../anatomy/exposure'
import type { OperativeField } from '../anatomy/operativeField'
import { STA, type Fault, type Kerf } from './plan'
import { defaultProps, disposeObject, type CraniotomyProps } from './props'

export interface OverlayState {
  /** Show the planned lines (incision, holes, saw line, dural cuts). */
  guide: boolean
  faults: Fault[]
  kerfs: Kerf[]
  /** Planned lines that fit the surgeon's own flap. */
  plan: { burrs: P2[]; bone: P2[]; dura: P2[][] }
}

const up = new T.Vector3(0, 1, 0)

/** A ribbon whose vertices are written in place: a live line under the pointer costs microseconds and no allocation. */
class LiveLine {
  readonly mesh: T.Mesh
  private pos: T.BufferAttribute
  private n = 0
  private last: T.Vector3 | null = null
  private side = new T.Vector3()
  private max: number
  private half: number
  constructor(color: number, half: number, max = 1400) {
    this.max = max
    this.half = half
    const g = new T.BufferGeometry()
    this.pos = new T.BufferAttribute(new Float32Array(max * 6), 3)
    this.pos.setUsage(T.DynamicDrawUsage)
    g.setAttribute('position', this.pos)
    const idx: number[] = []
    for (let i = 1; i < max; i++) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2)
    g.setIndex(idx)
    g.setDrawRange(0, 0)
    this.mesh = new T.Mesh(g, new T.MeshBasicMaterial({ color, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    this.mesh.frustumCulled = false
    this.mesh.raycast = () => {}
    this.mesh.renderOrder = 4
  }
  clear() {
    this.n = 0
    this.last = null
    this.mesh.geometry.setDrawRange(0, 0)
  }
  /** `normal` = the surface normal at the point. */
  add(p: T.Vector3, normal: T.Vector3) {
    if (this.n >= this.max) return
    if (this.last) this.side.copy(p).sub(this.last).cross(normal).normalize().multiplyScalar(this.half)
    const put = (i: number) => {
      this.pos.setXYZ(i * 2, p.x + this.side.x, p.y + this.side.y, p.z + this.side.z)
      this.pos.setXYZ(i * 2 + 1, p.x - this.side.x, p.y - this.side.y, p.z - this.side.z)
    }
    put(this.n)
    if (this.n === 1) {
      // The first pair had no direction yet.
      const q = this.last!
      this.pos.setXYZ(0, q.x + this.side.x, q.y + this.side.y, q.z + this.side.z)
      this.pos.setXYZ(1, q.x - this.side.x, q.y - this.side.y, q.z - this.side.z)
    }
    this.n++
    this.last = p.clone()
    this.pos.needsUpdate = true
    this.mesh.geometry.setDrawRange(0, Math.max(0, (this.n - 1) * 6))
  }
}

/** Everything the scenario lays on and in the operative field: marks, artery, clips, hooks, sutures, plates, the instrument in the hand. */
export class Overlay {
  readonly group = new T.Group()
  readonly live = new LiveLine(0x8e1a14, 0.6)
  readonly liveDura = new LiveLine(0x6e1411, 0.5)
  private parts = new Map<string, { key: string; objs: T.Object3D[] }>()
  private clipMesh: { outer: T.InstancedMesh; flap: T.InstancedMesh; at: { q: P2; n: P2 }[]; key: string } | null = null
  private tools = new Map<string, T.Object3D>()
  private f: OperativeField
  private props: CraniotomyProps

  constructor(f: OperativeField, props: CraniotomyProps = defaultProps) {
    this.f = f
    this.props = props
    this.group.name = 'craniotomy-overlay'
    this.group.add(this.live.mesh, this.liveDura.mesh)
  }

  // ── Small builders ─────────────────────────────────────────────────

  private part(id: string, key: string, make: () => T.Object3D[]) {
    const cur = this.parts.get(id)
    if (cur?.key === key) return
    for (const o of cur?.objs ?? []) disposeObject(o)
    const objs = key ? make() : []
    for (const o of objs) {
      o.traverse((x) => ((x.raycast = () => {}), (x.frustumCulled = false)))
      this.group.add(o)
    }
    this.parts.set(id, { key, objs })
  }

  private tube(pts: T.Vector3[], r: number, mat: T.Material, seg = 3) {
    const c = new T.CatmullRomCurve3(pts)
    return new T.Mesh(new T.TubeGeometry(c, Math.max(8, pts.length * seg), r, 8), mat)
  }

  /** Points every `step` patch mm along a path. */
  private along(p: P2[], step: number): { q: P2; t: P2 }[] {
    const L = pathLength(p)
    const n = Math.max(1, Math.round(L / step))
    const out: { q: P2; t: P2 }[] = []
    for (let i = 0; i <= n; i++) {
      const a = partialPath(p, i / n),
        q = a[a.length - 1]
      const b = partialPath(p, Math.min(1, (i + 0.5) / n))
      const c = partialPath(p, Math.max(0, (i - 0.5) / n))
      const d: P2 = [b[b.length - 1][0] - c[c.length - 1][0], b[b.length - 1][1] - c[c.length - 1][1]]
      const l = Math.hypot(...d) || 1
      out.push({ q, t: [d[0] / l, d[1] / l] })
    }
    return out
  }

  /** A dashed line painted on a surface. */
  private dashed(p: P2[], which: 'scalp' | 'bone' | 'dura', color: number, half: number, dash = 3.2, gap = 2.4, lift = 0.3) {
    const r = this.f.surface(which)
    const pos: number[] = [],
      idx: number[] = []
    const P = new T.Vector3()
    const L = pathLength(p)
    for (let s = 0; s < L; s += dash + gap) {
      const a = partialPath(p, s / L),
        b = partialPath(p, Math.min(1, (s + dash) / L))
      const q0 = a[a.length - 1],
        q1 = b[b.length - 1]
      const l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1
      const nx = (-(q1[1] - q0[1]) / l) * half,
        ny = ((q1[0] - q0[0]) / l) * half
      const o = pos.length / 3
      for (const q of [q0, q1])
        for (const k of [-1, 1]) {
          const u = q[0] + nx * k,
            v = q[1] + ny * k
          this.f.frame!.point(u, v, r(u, v) + lift, P)
          pos.push(P.x, P.y, P.z)
        }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true, opacity: 0.85 }))
    m.renderOrder = 3
    return m
  }

  /** Orientation on a surface: y = outward normal, x = the tangent `t` (patch direction). */
  private basisAt(q: P2, t: P2, point: (u: number, v: number, off: number) => T.Vector3) {
    const p = point(q[0], q[1], 0)
    const y = p
      .clone()
      .sub(point(q[0], q[1], -2))
      .normalize()
    const x = point(q[0] + t[0], q[1] + t[1], 0)
      .sub(point(q[0] - t[0], q[1] - t[1], 0))
      .normalize()
    const z = new T.Vector3().crossVectors(x, y).normalize()
    x.crossVectors(y, z).normalize()
    return { p, x, y, z }
  }
  private onSurface(which: 'scalp' | 'bone' | 'dura') {
    const r = this.f.surface(which)
    return (u: number, v: number, off: number) => this.f.frame!.point(u, v, r(u, v) + off)
  }

  // ── Following the state ────────────────────────────────────────────

  apply(st: OverlayState) {
    const f = this.f,
      p = f.progress,
      proc = f.proc!
    f.setFilm(p.drape)
    const closed = p.skinclose >= 1
    const skinUncut = p.incision === 0

    this.part('plan', skinUncut && st.guide ? 'on' : '', () => [this.dashed(proc.window!, 'scalp', 0x4b2a86, 0.6)])
    // Doppler mark of the artery on the skin.
    this.part('doppler', p.flap === 0 && st.guide && !closed ? 'on' : '', () => STA.map((s) => this.dashed(s.pts, 'scalp', 0xb3201c, s.id === 'trunk' ? 0.7 : 0.5, 1.8, 1.8)))

    this.anaesthetic(p.anaes, skinUncut)
    this.clips()
    this.artery(st.faults.some((x) => x.id === 'sta'))
    this.hooks()

    // Planned burr holes and saw line on the bone.
    const onBone = p.flap >= 1 && p.boneoff === 0 && p.duraclose === 0 && p.boneback === 0
    this.part('planBurr', onBone && p.burr < 1 && st.guide ? JSON.stringify(st.plan.burrs) : '', () =>
      st.plan.burrs.map((c) => this.dashed(ring(c, 7.4), 'bone', 0x3467b5, 0.45, 2.4, 1.6)),
    )
    this.part('planSaw', onBone && p.burr >= 1 && p.saw < 1 && st.guide ? JSON.stringify(st.plan.bone) : '', () => [
      this.dashed([...st.plan.bone, st.plan.bone[0]], 'bone', 0x3467b5, 0.4),
    ])
    const duraOpenable = p.boneoff >= 1 && p.duracut < 1 && p.duraclose === 0
    this.part('planDura', duraOpenable && st.guide ? JSON.stringify(st.plan.dura) : '', () => st.plan.dura.map((c) => this.dashed(c, 'dura', 0x3467b5, 0.35)))

    this.tears(st.faults)
    this.leafStays()
    this.duraSutures(p.duraclose)
    this.plates(p.plates)
    this.staples(p.skinclose)
  }

  private anaesthetic(k: number, show: boolean) {
    // Wheals along the line as the needle walks it, the syringe at the last one.
    const spots = this.along(this.f.proc!.window!, 15)
    const n = show ? Math.round(k * spots.length) : 0
    this.part('wheals', n ? String(n) : '', () => {
      const own = new T.MeshPhysicalMaterial({ color: new T.Color(0xe2b08a), roughness: 0.4, metalness: 0, clearcoat: 0, transparent: true, opacity: 0.9 })
      const objs: T.Object3D[] = spots.slice(0, n).map(({ q, t }) => {
        const g = new T.SphereGeometry(5.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)
        g.scale(1.25, 0.3, 1)
        const m = new T.Mesh(g, own)
        const b = this.basisAt(q, t, this.onSurface('scalp'))
        m.matrixAutoUpdate = false
        m.matrix.makeBasis(b.x, b.y, b.z).setPosition(b.p.addScaledVector(b.y, -0.35))
        return m
      })
      const last = spots[n - 1]
      const b = this.basisAt(last.q, last.t, this.onSurface('scalp'))
      const s = this.props.syringe()
      s.position.copy(b.p).addScaledVector(b.y, -2)
      s.quaternion.setFromUnitVectors(up, b.y.clone().multiplyScalar(0.62).addScaledVector(b.x, 0.5).addScaledVector(this.f.frame!.v, 0.5).normalize())
      objs.push(s)
      return objs
    })
  }

  /** Raney clips: one row stays on the outer wound edge, the other travels with the flap. */
  private clips() {
    const p = this.f.progress,
      proc = this.f.proc!
    const on = p.clips > 0 && p.skinclose === 0
    const key = JSON.stringify(proc.incision)
    if (!on) {
      if (this.clipMesh) this.clipMesh.outer.visible = this.clipMesh.flap.visible = false
      return
    }
    if (!this.clipMesh || this.clipMesh.key !== key) {
      if (this.clipMesh) for (const m of [this.clipMesh.outer, this.clipMesh.flap]) disposeObject(m)
      const { geometry, material, pitchMm } = this.props.raneyClip()
      // Real spacing: patch mm stretch outward, so the pitch is laid off on the skin.
      const at: { q: P2; n: P2 }[] = []
      const L = this.f.arcMm(proc.incision, 'scalp')
      const n = Math.floor(L / pitchMm)
      const cum = [0]
      for (let i = 1; i < proc.incision.length; i++) cum.push(cum[i - 1] + this.f.arcMm([proc.incision[i - 1], proc.incision[i]], 'scalp'))
      const inside = polyTest(proc.incision)
      for (let i = 0; i < n; i++) {
        const s = ((i + 0.5) / n) * cum[cum.length - 1]
        let k = 1
        while (k < cum.length - 1 && cum[k] < s) k++
        const w = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1)
        const a = proc.incision[k - 1],
          b = proc.incision[k]
        const q: P2 = [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        let nn: P2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
        if (!inside(q[0] + nn[0] * 3, q[1] + nn[1] * 3)) nn = [-nn[0], -nn[1]]
        at.push({ q, n: nn })
      }
      const mk = (name: string) => {
        const m = new T.InstancedMesh(geometry.clone(), (material as T.Material).clone(), at.length)
        m.name = name
        m.raycast = () => {}
        m.frustumCulled = false
        this.group.add(m)
        return m
      }
      geometry.dispose()
      material.dispose()
      this.clipMesh = { outer: mk('clips-outer'), flap: mk('clips-flap'), at, key }
    }
    const c = this.clipMesh
    const n = Math.round(p.clips * c.at.length)
    c.outer.visible = c.flap.visible = true
    c.outer.count = c.flap.count = n
    const gape = gapeMm(p)
    const M = new T.Matrix4()
    for (let i = 0; i < n; i++) {
      const { q, n: ni } = c.at[i]
      for (const inner of [false, true]) {
        // The flap's edge is the incision line once it is raised; before that both edges stand back by the gape.
        const g = inner ? (p.flap > 0 ? 0.2 : gape) : -gape
        const e: P2 = [q[0] + ni[0] * g, q[1] + ni[1] * g]
        const into: P2 = inner ? ni : [-ni[0], -ni[1]]
        const at = inner ? (u: number, v: number, off: number) => this.f.flapPoint(u, v, off) : this.onSurface('scalp')
        const b = this.basisAt(e, into, at)
        // basisAt put `into` on x; the clip wants it on z.
        M.makeBasis(b.z, b.y, b.x.clone()).setPosition(b.p)
        if (M.determinant() < 0) M.makeBasis(b.z.negate(), b.y, b.x).setPosition(b.p)
        ;(inner ? c.flap : c.outer).setMatrixAt(i, M)
      }
    }
    c.outer.instanceMatrix.needsUpdate = c.flap.instanceMatrix.needsUpdate = true
  }

  /** The artery in the flap: seen in the open wound and on the flap's underside, carried with it. */
  private artery(cut: boolean) {
    const p = this.f.progress
    const show = p.flap > 0 && p.skinclose < 1
    this.part('sta', show ? `${p.flap.toFixed(3)}|${cut}` : '', () => {
      const mat = new T.MeshPhysicalMaterial({ color: 0xa82a24, roughness: 0.28, metalness: 0, clearcoat: 0 })
      const inside = polyTest(this.f.proc!.incision)
      return STA.flatMap((s) => {
        const pts = this.along(s.pts, 3)
          .filter(({ q }) => inside(q[0], q[1]))
          .map(({ q }) => this.f.flapPoint(q[0], q[1], -(this.f.depths(q[0], q[1]).floor - 0.3) - s.r * 0.35))
        return pts.length > 2 ? [this.tube(pts, s.r, mat)] : []
      })
    })
    this.part('bleed', cut && p.incision > 0 && p.skinclose < 1 ? String(p.flap > 0) : '', () => {
      const x = this.faultAt('sta')
      return x ? [this.pool(x, 'scalp', 9)] : []
    })
  }
  private faultsNow: Fault[] = []
  private faultAt(id: Fault['id']) {
    return this.faultsNow.find((x) => x.id === id)?.at
  }

  /** A pool of blood: an irregular glossy blot on a surface. */
  private pool(c: P2, which: 'scalp' | 'bone' | 'dura', r: number) {
    const s = this.onSurface(which)
    const n = 40
    const pos: number[] = [],
      idx: number[] = []
    const put = (p: T.Vector3) => pos.push(p.x, p.y, p.z)
    put(s(c[0], c[1], 1.1))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const k = r * (0.75 + 0.22 * Math.sin(a * 3 + 1) + 0.12 * Math.sin(a * 7))
      put(s(c[0] + k * Math.cos(a), c[1] + k * Math.sin(a), 0.35))
      idx.push(0, 1 + i, 1 + ((i + 1) % n))
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return new T.Mesh(g, new T.MeshPhysicalMaterial({ color: 0x7d0d0a, roughness: 0.12, metalness: 0, clearcoat: 0, side: T.DoubleSide }))
  }

  /** Three hooks on elastic bands hold the folded flap. */
  private hooks() {
    const p = this.f.progress,
      proc = this.f.proc!
    const on = p.flap >= 1 && p.skinclose === 0
    this.part('hooks', on ? JSON.stringify(proc.incision) : '', () => {
      const spec = proc.incision
      const a = spec[spec.length - 1],
        b = spec[0]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      const t: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
      const band = new T.MeshPhysicalMaterial({ color: 0xe9e4d8, roughness: 0.6, metalness: 0, clearcoat: 0 })
      const objs: T.Object3D[] = []
      for (const k of [0.22, 0.5, 0.78]) {
        // The free edge point whose projection on the base is at fraction k.
        const s = k * l
        let best: P2 = spec[0],
          bd = -1
        for (const q of spec) {
          const along = (q[0] - a[0]) * t[0] + (q[1] - a[1]) * t[1]
          const h = Math.abs((q[0] - a[0]) * -t[1] + (q[1] - a[1]) * t[0])
          if (Math.abs(along - s) < 7 && h > bd) ((bd = h), (best = q))
        }
        if (bd < 0) continue
        const edge = this.f.flapPoint(best[0], best[1], -this.f.depths(best[0], best[1]).galea)
        const top = this.f.flapPoint(best[0], best[1], -this.f.depths(best[0], best[1]).floor)
        const foot: P2 = [a[0] + t[0] * s, a[1] + t[1] * s]
        const base = this.f.flapPoint(foot[0], foot[1], 0)
        const out = edge.clone().sub(base).normalize()
        const hook = this.props.towelHook()
        hook.position.copy(top)
        const n = top.clone().sub(edge).normalize()
        const x = new T.Vector3().crossVectors(out, n).normalize()
        hook.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, out, new T.Vector3().crossVectors(x, out)))
        const eye = top.clone().addScaledVector(out, 22)
        // The band runs on over the cloth to its clamp.
        const c = this.f.frame!.c
        const run = Array.from({ length: 9 }, (_, i) => {
          const q = eye.clone().addScaledVector(out, i * 9)
          const d = q.clone().sub(c)
          const r = d.length()
          d.normalize()
          return i ? c.clone().addScaledVector(d, Math.max(r - i * 3, this.f.clothRadius(d) + 1.6)) : q
        })
        objs.push(hook, this.tube(run, 1.1, band, 4))
      }
      return objs
    })
  }

  /** Dural tears (a plunge, a fast craniotome) and the bleeding of a cut meningeal branch. */
  private tears(faults: Fault[]) {
    this.faultsNow = faults
    const p = this.f.progress
    const list = faults.filter((x) => x.at && (x.id === 'plunge' || x.id === 'sawFast' || x.id === 'mma'))
    const visible = p.boneoff >= 1 && p.duraflap === 0
    this.part('tears', visible && list.length ? JSON.stringify(list.map((x) => [x.id, x.at])) : '', () =>
      list.map((x) => {
        if (x.id === 'mma') return this.pool(x.at!, 'dura', 3.2)
        const [u, v] = x.at!
        const m = this.dashed(
          [
            [u - 3.5, v - 1],
            [u - 1, v + 0.8],
            [u + 1.5, v - 0.4],
            [u + 4, v + 1],
          ],
          'dura',
          0x3d0f0e,
          0.8,
          9,
          0.01,
          0.16,
        )
        return m
      }),
    )
  }

  /** Stay sutures: each dural leaf is held back by a thread through its tip. */
  private leafStays() {
    const p = this.f.progress,
      proc = this.f.proc!
    const on = p.duraflap >= 1 && proc.dura.length === 4
    this.part('stays', on ? JSON.stringify(proc.dura.map((d) => d.hinge)) : '', () => {
      const silk = new T.MeshPhysicalMaterial({ color: 0x1d2330, roughness: 0.6, metalness: 0, clearcoat: 0 })
      return proc.dura.flatMap((d, i) => {
        const tip = this.f.leafPoint(i, d.pts[0][0], d.pts[0][1])
        if (!tip) return []
        const m: P2 = [(d.hinge[0][0] + d.hinge[1][0]) / 2, (d.hinge[0][1] + d.hinge[1][1]) / 2]
        const o: P2 = [m[0] - d.pts[0][0], m[1] - d.pts[0][1]]
        const l = Math.hypot(...o)
        // Over the bone to the wound edge.
        const uv = this.f.frame!.uv(tip)!
        const pts = [tip, 0.35, 0.7, 1].map((k) => {
          if (typeof k !== 'number') return k
          const q: P2 = [uv[0] + (o[0] / l) * 26 * k, uv[1] + (o[1] / l) * 26 * k]
          return this.f.frame!.point(q[0], q[1], this.f.surface('bone')(q[0], q[1]) + 1.2 + 4 * k)
        })
        return [this.tube(pts, 0.28, silk, 5)]
      })
    })
  }

  /** Interrupted stitches across a line on a surface: thread arcs every `pitch` patch mm. */
  private stitches(lines: P2[][], which: 'scalp' | 'dura', k: number, pitch: number, half: number, r: number, color: number) {
    const mat = new T.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, clearcoat: 0 })
    const s = this.onSurface(which)
    const all = lines.flatMap((l) => this.along(l, pitch))
    return all.slice(0, Math.round(k * all.length)).map(({ q, t }) => {
      const n: P2 = [-t[1] * half, t[0] * half]
      return this.tube([s(q[0] - n[0], q[1] - n[1], -0.1), s(q[0], q[1], r * 2.4), s(q[0] + n[0], q[1] + n[1], -0.1)], r, mat, 4)
    })
  }

  private duraSutures(k: number) {
    const proc = this.f.proc!
    const show = k > 0 && this.f.progress.boneback < 1
    this.part('duraSut', show ? `${Math.round(k * 24)}|${JSON.stringify(proc.duraCuts)}` : '', () => this.stitches(proc.duraCuts ?? [], 'dura', k, 4, 1.7, 0.24, 0x2b3550))
  }

  private staples(k: number) {
    const proc = this.f.proc!
    // The skin is sewn when the flap is nearly down.
    const s = Math.max(0, (k - 0.6) / 0.4)
    this.part('staples', s > 0 ? `${Math.round(s * 24)}|${JSON.stringify(proc.incision)}` : '', () => [
      this.dashed(proc.incision, 'scalp', 0x7c2a22, 0.35, 4, 0.01, 0.12),
      ...this.stitches([proc.incision], 'scalp', s, 6.5, 2.6, 0.38, 0x20283c),
    ])
  }

  private plates(k: number) {
    const proc = this.f.proc!
    const ringP = proc.bone
    const show = k > 0 && this.f.progress.skinclose < 1 && ringP
    if (!show) return this.part('plates', '', () => [])
    const covers = proc.burrs.filter((_, i) => (proc.burrDepth?.[i] ?? 1) >= 1)
    // Straight plates midway between the holes, on the longest free stretches of the kerf.
    const loop = [...ringP, ringP[0]]
    const spots = this.along(loop, 6).slice(0, -1)
    const free = (q: P2) => Math.min(...covers.map((c) => Math.hypot(q[0] - c[0], q[1] - c[1])), 99)
    const bars: { q: P2; t: P2 }[] = []
    for (const s of spots.slice().sort((a, b) => free(b.q) - free(a.q))) {
      if (bars.length >= 4) break
      if (free(s.q) > 15 && bars.every((b) => Math.hypot(b.q[0] - s.q[0], b.q[1] - s.q[1]) > 34)) bars.push(s)
    }
    const items = [...covers.map((c) => ({ kind: 'cover' as const, q: c, t: [1, 0] as P2 })), ...bars.map((b) => ({ kind: 'bar' as const, q: b.q, t: [-b.t[1], b.t[0]] as P2 }))]
    const n = Math.round(k * items.length)
    this.part('plates', `${n}|${JSON.stringify(items)}`, () =>
      items.slice(0, n).map((it) => {
        const o = it.kind === 'cover' ? this.props.burrCover() : this.props.plate()
        const b = this.basisAt(it.q, it.t, this.onSurface('bone'))
        // The surgeon bends a plate to the skull: every vertex keeps its height over the bone.
        const r = this.f.surface('bone'),
          F = this.f.frame!
        const P = new T.Vector3()
        o.traverse((x) => {
          const g = (x as T.Mesh).geometry as T.BufferGeometry | undefined
          if (!g) return
          const a = g.getAttribute('position')
          for (let i = 0; i < a.count; i++) {
            const h = a.getY(i)
            P.copy(b.p).addScaledVector(b.x, a.getX(i)).addScaledVector(b.z, a.getZ(i))
            const uv = F.uv(P)
            if (!uv) continue
            F.point(uv[0], uv[1], r(uv[0], uv[1]) + 0.15 + h, P)
            a.setXYZ(i, P.x, P.y, P.z)
          }
          g.computeVertexNormals()
          g.computeBoundingSphere()
        })
        return o
      }),
    )
  }

  // ── The instrument at the pointer ──────────────────────────────────

  /** Pose the instrument of a manual step at a scene point (null hides it). `sink` pushes the tip below the surface. */
  hold(id: 'scalpel' | 'perforator' | 'craniotome' | null, p?: T.Vector3, camera?: T.Camera, sink = 0, heading?: T.Vector3) {
    for (const [k, o] of this.tools) o.visible = k === id && !!p
    if (!id || !p || !camera) return
    let o = this.tools.get(id)
    if (!o) {
      o = this.props[id]()
      o.traverse((x) => (x.raycast = () => {}))
      this.tools.set(id, o)
      this.group.add(o)
    }
    o.visible = true
    const n = p.clone().sub(this.f.frame!.c).normalize()
    // Held from the surgeon's lower right, so the working tip stays in view.
    const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    const down = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).negate()
    const lean = id === 'scalpel' ? 0.95 : 0.22
    const axis = n
      .clone()
      .addScaledVector(right, lean * 0.8)
      .addScaledVector(down, lean * 0.6)
      .normalize()
    o.position.copy(p).addScaledVector(n, -sink)
    const q = new T.Quaternion().setFromUnitVectors(up, axis)
    if (heading && heading.lengthSq() > 0.01) {
      // Turn the edge / footplate along the direction of travel.
      const x = new T.Vector3(1, 0, 0).applyQuaternion(q)
      const h = heading.clone().addScaledVector(axis, -heading.dot(axis)).normalize()
      const a = Math.atan2(new T.Vector3().crossVectors(x, h).dot(axis), x.dot(h))
      q.premultiply(new T.Quaternion().setFromAxisAngle(axis, a))
    }
    o.quaternion.copy(q)
  }
  spin(angle: number) {
    const o = this.tools.get('perforator')
    for (const c of o?.children.slice(0, 2) ?? []) c.rotation.y = angle
  }

  dispose() {
    for (const p of this.parts.values()) for (const o of p.objs) disposeObject(o)
    this.parts.clear()
    if (this.clipMesh) for (const m of [this.clipMesh.outer, this.clipMesh.flap]) disposeObject(m)
    this.clipMesh = null
    for (const o of this.tools.values()) disposeObject(o)
    this.tools.clear()
    disposeObject(this.live.mesh)
    disposeObject(this.liveDura.mesh)
    this.group.removeFromParent()
  }
}

const ring = (c: P2, r: number): P2[] => Array.from({ length: 41 }, (_, i) => [c[0] + r * Math.cos((i / 40) * Math.PI * 2), c[1] + r * Math.sin((i / 40) * Math.PI * 2)] as P2)
const polyTest = (p: P2[]) => (u: number, v: number) => inPoly(u, v, p)
