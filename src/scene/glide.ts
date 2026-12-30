/**
 * The camera's way from one view to another: around the model, never through it. Direction (azimuth, height), distance, pivot and the
 * frame's offset each follow a fifth-order curve that starts at the speed the camera already has and ends at rest, so nothing jerks
 * at either end, or when another view is asked for on the way.
 */
export interface Pose {
  /** Around the vertical axis from the front, radians; the subject's left is positive. */
  azimuth: number
  /** From straight above, radians. */
  polar: number
  distance: number
  target: [number, number, number]
  /** Shift of the picture inside the window that leaves room for the panels, px. */
  offset: [number, number]
}

const TAU = Math.PI * 2
const pack = (p: Pose) => [p.azimuth, p.polar, Math.log(p.distance), ...p.target, ...p.offset]
const unpack = (v: number[]): Pose => ({ azimuth: v[0], polar: v[1], distance: Math.exp(v[2]), target: [v[3], v[4], v[5]], offset: [v[6], v[7]] })

/** Shortest way round; between opposite sides, past the face rather than the back of the head. */
function turn(from: number, to: number) {
  const a = from - TAU * Math.round(from / TAU)
  const b = to - TAU * Math.round(to / TAU)
  const d = b - a
  if (Math.abs(Math.abs(d) - Math.PI) < 0.02) return d
  return d - TAU * Math.round(d / TAU)
}

/** Seconds a change of view takes: longer for a wider turn, but less than in proportion. */
export function glideTime(a: Pose, b: Pose) {
  const across = Math.hypot(b.polar - a.polar, turn(a.azimuth, b.azimuth) * Math.sin((a.polar + b.polar) / 2))
  return 0.5 + 0.45 * Math.sqrt(Math.min(1.8, across / (Math.PI / 2)))
}

export class Glide {
  /** Where it is going. */
  readonly goal: Pose
  private readonly from: number[]
  private readonly delta: number[]
  private readonly speed: number[]
  private readonly time: number
  private t = 0
  /** The user took hold of the camera: only the frame's offset still settles. */
  released = false

  constructor(from: Pose, goal: Pose, before?: Glide | null) {
    const to = goal
    this.goal = goal
    this.from = pack(from)
    const end = pack(to)
    this.delta = end.map((v, i) => v - this.from[i])
    this.delta[0] = turn(from.azimuth, to.azimuth)
    this.time = glideTime(from, to)
    const v = before && !before.done ? before.velocity() : this.from.map(() => 0)
    this.speed = before?.released ? v.map((x, i) => (i < 6 ? 0 : x)) : v
  }

  get done() {
    return this.t >= this.time
  }

  /** Move the frame at once (the window the picture stands in moves with the page) and scale the distance, without breaking the turn. */
  reframe([x, y]: [number, number], k: number) {
    for (const [i, v] of [[6, x], [7, y]] as const) {
      this.from[i] = v
      this.delta[i] = this.speed[i] = 0
    }
    this.from[2] += Math.log(k)
    this.goal.offset = [x, y]
    this.goal.distance *= k
  }

  /** x(s) = v s + a s³ + b s⁴ + c s⁵ over s = 0…1, at rest at the end. */
  private curve(i: number) {
    const v = this.speed[i] * this.time
    const d = this.delta[i]
    return { v, a: 10 * d - 6 * v, b: -15 * d + 8 * v, c: 6 * d - 3 * v }
  }

  /** Units per second, per channel. */
  velocity() {
    const s = Math.min(1, this.t / this.time)
    return this.from.map((_, i) => {
      const { v, a, b, c } = this.curve(i)
      return (v + 3 * a * s ** 2 + 4 * b * s ** 3 + 5 * c * s ** 4) / this.time
    })
  }

  step(dt: number): Pose {
    this.t = Math.min(this.time, this.t + dt)
    const s = this.t / this.time
    return unpack(
      this.from.map((x, i) => {
        const { v, a, b, c } = this.curve(i)
        return x + v * s + a * s ** 3 + b * s ** 4 + c * s ** 5
      }),
    )
  }
}
