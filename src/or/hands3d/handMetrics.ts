import { ldj, type TimedPoint } from '../skill'
import { tremorRms } from '../evd/score'

/**
 * Skill measures from the hands (RL-C1), docs/research/sim-metrics.md style: what a surgeon-trainer reads off two hands.
 * Fed with the RAW input (before the drawn tremor is added), so with a mouse the tremor is ≈ 0 and with a tracked hand or pen
 * (SX-5) it is the learner's own. Smoothness is the LDJ of src/or/skill.ts; tremor is the 4–12 Hz RMS of src/or/evd/score.ts.
 */
export interface HandSkill {
  seconds: number
  /** Path length of the dominant tip / wrist and of the other hand's wrist, mm. */
  tipPathMm: number
  wristPathMm: number
  otherPathMm: number
  /** Smoothness (higher = smoother) and tremor of the dominant hand; null / 0 below 1 s of data. */
  ldj: number | null
  tremorRmsMm: number
  /** Share of the time the assisting hand is held still (< 10 mm/s): a steady retractor / suction is a skill. */
  otherStillPct: number
  /** Mean distance between the two instrument tips, mm, and the share of the time they work together (< 60 mm). */
  tipGapMm: number
  togetherPct: number
  /** Largest wrist bend needed, degrees (a cramped posture shows here). */
  maxWristDeg: number
}

type V3 = [number, number, number]
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const MAX = 6000

export class HandMetrics {
  private tip: TimedPoint[] = []
  private wrist: TimedPoint[] = []
  private other: TimedPoint[] = []
  private gap: number[] = []
  private maxWrist = 0
  private t0 = 0

  reset() {
    this.tip.length = this.wrist.length = this.other.length = this.gap.length = 0
    this.maxWrist = 0
    this.t0 = performance.now()
  }

  push(tip: V3, wrist: V3, otherTip: V3 | null, otherWrist: V3 | null, wristDeg: number, now = performance.now()) {
    if (!this.t0) this.t0 = now
    const t = (now - this.t0) / 1000
    const last = this.tip[this.tip.length - 1]
    if (last && t - last.t < 0.008) return
    if (this.tip.length >= MAX) {
      this.tip.shift()
      this.wrist.shift()
      this.other.shift()
      this.gap.shift()
    }
    this.tip.push({ t, p: tip })
    this.wrist.push({ t, p: wrist })
    this.other.push({ t, p: otherWrist ?? wrist })
    this.gap.push(otherTip ? dist(tip, otherTip) : NaN)
    this.maxWrist = Math.max(this.maxWrist, wristDeg)
  }

  snapshot(): HandSkill {
    const path = (tr: TimedPoint[]) => {
      let s = 0
      for (let i = 1; i < tr.length; i++) s += dist(tr[i].p as V3, tr[i - 1].p as V3)
      return s
    }
    let still = 0,
      moving = 0
    for (let i = 1; i < this.other.length; i++) {
      const dt = this.other[i].t - this.other[i - 1].t
      if (dt <= 0) continue
      const v = dist(this.other[i].p as V3, this.other[i - 1].p as V3) / dt
      if (v < 10) still += dt
      else moving += dt
    }
    const gaps = this.gap.filter((g) => Number.isFinite(g))
    const n = this.tip.length
    return {
      seconds: n ? this.tip[n - 1].t - this.tip[0].t : 0,
      tipPathMm: path(this.tip),
      wristPathMm: path(this.wrist),
      otherPathMm: path(this.other),
      ldj: ldj(this.tip),
      tremorRmsMm: tremorRms(this.wrist),
      otherStillPct: still + moving > 0 ? (100 * still) / (still + moving) : 100,
      tipGapMm: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0,
      togetherPct: gaps.length ? (100 * gaps.filter((g) => g < 60).length) / gaps.length : 0,
      maxWristDeg: this.maxWrist,
    }
  }
}
