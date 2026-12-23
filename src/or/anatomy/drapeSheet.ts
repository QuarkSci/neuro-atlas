import * as T from 'three'
import { unionSdf, type P2, type Shape } from './exposure'
import type { FieldFrame } from './fieldGrid'

/**
 * The sterile sheet (RL-D1): cloth laid over the whole head with one window. A polar mesh around the window, so the hem follows the
 * opening exactly (no masking, nothing of the head can show through); it lies on the skin at the hem, is tented over the face, the ear
 * and the clamp further out, falls in radial folds, and runs off past the head so that only the operative window is open.
 */
const N_PHI = 176
const N_A = 44
const A_MAX = (102 * Math.PI) / 180
/** Cloth over the skin at the hem, mm. */
const LIFT = 1.2
const R_CAP = 128

const smooth01 = (x: number) => {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}

export interface DrapeSheet {
  geometry: T.BufferGeometry
  /** Outer radius of the cloth over a patch point (the bed of a folded flap). Inside the window: the skin. */
  radius: (u: number, v: number) => number
  /** The same for a direction from the head centre. */
  radiusAt: (dir: T.Vector3) => number
}

export function drapeSheet(frame: FieldFrame, window: Shape[], centre: P2, scalpAt: (dir: T.Vector3) => T.Vector3, over?: (p: T.Vector3) => T.Vector3): DrapeSheet {
  const n = frame.dir(centre[0], centre[1])
  const eu = frame.u.clone().addScaledVector(n, -frame.u.dot(n)).normalize()
  const ev = new T.Vector3().crossVectors(n, eu)
  if (ev.dot(frame.v) < 0) ev.negate()
  const dirAt = (phi: number, a: number, out = new T.Vector3()) =>
    out
      .copy(n)
      .multiplyScalar(Math.cos(a))
      .addScaledVector(eu, Math.cos(phi) * Math.sin(a))
      .addScaledVector(ev, Math.sin(phi) * Math.sin(a))
  const sdf = (d: T.Vector3) => {
    const k = d.dot(frame.n)
    return k > 0.15 ? unionSdf(window, (frame.R * d.dot(frame.u)) / k, (frame.R * d.dot(frame.v)) / k) : 99
  }
  const skin = (d: T.Vector3) => Math.min(R_CAP, scalpAt(d).distanceTo(frame.c))
  const D = new T.Vector3()

  // The hem: where each ray from the middle of the window leaves it.
  const hem = new Float32Array(N_PHI)
  for (let i = 0; i < N_PHI; i++) {
    const phi = (i / N_PHI) * Math.PI * 2
    let lo = 0,
      hi = 0
    while (hi < 1.2 && sdf(dirAt(phi, hi, D)) < 0) hi += 0.02
    lo = Math.max(0, hi - 0.02)
    for (let k = 0; k < 10; k++) {
      const m = (lo + hi) / 2
      if (sdf(dirAt(phi, m, D)) < 0) lo = m
      else hi = m
    }
    hem[i] = hi
  }

  // Envelope of the head on the polar grid: the cloth bridges hollows (max filter) and is stiff (blur).
  const at = (a: Float32Array, i: number, j: number) => a[Math.max(0, Math.min(N_A, j)) * N_PHI + ((i + N_PHI) % N_PHI)]
  let env = new Float32Array((N_A + 1) * N_PHI)
  const raw = env
  for (let j = 0; j <= N_A; j++) for (let i = 0; i < N_PHI; i++) raw[j * N_PHI + i] = skin(dirAt((i / N_PHI) * Math.PI * 2, (j / N_A) * A_MAX, D))
  const filter = (a: Float32Array, rad: number, max: boolean) => {
    const o = new Float32Array(a.length)
    for (let j = 0; j <= N_A; j++) {
      // Cells narrow toward the pole: widen the azimuth reach there so the filter stays round.
      const ri = Math.min(24, Math.round(rad / Math.max(0.15, Math.sin((j / N_A) * A_MAX))))
      for (let i = 0; i < N_PHI; i++) {
        let s = max ? 0 : 0,
          c = 0
        for (let dj = -rad; dj <= rad; dj++)
          for (let di = -ri; di <= ri; di += Math.max(1, ri >> 2)) {
            const v = at(a, i + di, j + dj)
            if (max) s = Math.max(s, v)
            else ((s += v), c++)
          }
        o[j * N_PHI + i] = max ? s : s / c
      }
    }
    return o
  }
  env = filter(env, 3, true)
  env = filter(env, 2, false)
  env = filter(env, 2, false)
  env = filter(env, 2, false)
  const envAt = (phi: number, a: number) => {
    const fi = (phi / (Math.PI * 2)) * N_PHI,
      fj = Math.min(N_A - 0.001, (a / A_MAX) * N_A)
    const i = Math.floor(fi),
      j = Math.floor(fj),
      x = fi - i,
      y = fj - j
    return (at(env, i, j) * (1 - x) + at(env, i + 1, j) * x) * (1 - y) + (at(env, i, j + 1) * (1 - x) + at(env, i + 1, j + 1) * x) * y
  }
  const hemAt = (phi: number) => {
    const f = (((phi / (Math.PI * 2)) % 1) + 1) % 1
    const i = Math.floor(f * N_PHI),
      x = f * N_PHI - i
    return hem[i % N_PHI] * (1 - x) + hem[(i + 1) % N_PHI] * x
  }
  const folds = (phi: number, a: number) =>
    1.5 * Math.sin(phi * 7 + 2.2 * Math.sin(phi * 2 + a)) + 1.1 * Math.sin(phi * 13 + 1.7 + a * 1.5) + 0.7 * Math.sin(phi * 23 + a * 3.1) + 0.8 * Math.sin(a * 17 + phi * 3)
  const rCloth = (phi: number, a: number, d: T.Vector3) => {
    const past = a - hemAt(phi)
    const tent = smooth01(past / 0.42)
    const s = skin(d) + LIFT
    const e = Math.max(envAt(phi, a) + LIFT + 1.2, s)
    const r = s * (1 - tent) + e * tent + 1.0 * smooth01((past - 0.08) / 0.4) * (folds(phi, a) + 2.4)
    return Math.max(r, s)
  }

  const rows = 64
  const flare = 44
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  const P = new T.Vector3(),
    last: T.Vector3[] = []
  for (let k = 0; k <= rows + flare + 1; k++)
    for (let i = 0; i <= N_PHI; i++) {
      const phi = ((i % N_PHI) / N_PHI) * Math.PI * 2
      if (k <= rows + 1) {
        // Row 0 is the turned hem (down to the skin), then the cloth itself.
        const t = k === 0 ? 0 : (k - 1) / rows
        const a = hem[i % N_PHI] + (A_MAX - hem[i % N_PHI]) * Math.pow(t, 1.25)
        dirAt(phi, a, D)
        P.copy(D)
          .multiplyScalar(k === 0 ? skin(D) + 0.05 : rCloth(phi, a, D))
          .add(frame.c)
        if (k === rows + 1) last[i] = P.clone()
      } else {
        // Past the head the sheet runs outward and away from the surgeon.
        const t = (k - rows - 1) / flare
        const len = 950 * t * (0.6 + 0.4 * t)
        const out = dirAt(phi, Math.PI / 2, D)
        P.copy(last[i])
          .addScaledVector(out, len * 0.86)
          .addScaledVector(n, -len * 0.42 + 14 * smooth01(t * 3) * Math.sin(phi * 11 + 2 * Math.sin(phi * 3)) + 5 * smooth01(t * 3) * Math.sin(phi * 29))
      }
      // The body on the table lies under the sheet too.
      if (over && k > 8) over(P)
      pos.push(P.x, P.y, P.z)
      const rel = P.clone().sub(frame.c)
      const h = Math.acos(Math.max(-1, Math.min(1, rel.dot(n) / rel.length()))) * 100 + (k > rows + 1 ? (k - rows - 1) * (352 / flare) : 0)
      uv.push((h * Math.cos(phi)) / 40, (h * Math.sin(phi)) / 40)
    }
  const W = N_PHI + 1
  for (let k = 0; k <= rows + flare; k++)
    for (let i = 0; i < N_PHI; i++) {
      const a = k * W + i
      idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W)
    }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  // Close the seam in azimuth.
  const nor = geometry.getAttribute('normal') as T.BufferAttribute
  for (let k = 0; k <= rows + flare + 1; k++) {
    const a = k * W,
      b = a + N_PHI
    D.set(nor.getX(a) + nor.getX(b), nor.getY(a) + nor.getY(b), nor.getZ(a) + nor.getZ(b)).normalize()
    nor.setXYZ(a, D.x, D.y, D.z)
    nor.setXYZ(b, D.x, D.y, D.z)
  }
  const Q = new T.Vector3()
  const radiusAt = (d: T.Vector3) => {
    const a = Math.acos(Math.max(-1, Math.min(1, d.dot(n))))
    let phi = Math.atan2(d.dot(ev), d.dot(eu))
    if (phi < 0) phi += Math.PI * 2
    return a < hemAt(phi) ? skin(d) : rCloth(phi, Math.min(a, A_MAX), d)
  }
  return { geometry, radiusAt, radius: (u, v) => radiusAt(frame.dir(u, v, Q)) }
}
