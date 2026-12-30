/**
 * The outlines of the tour's windows. Every outline is the distance from the middle to the edge at N even angles, so
 * any shape turns into any other by mixing numbers, and one polygon cuts the canvas whatever the shape.
 */
export type Shape = 'circle' | 'box' | 'arch' | 'hexagon' | 'drop' | 'cookie' | 'bubble' | 'squircle' | 'clover' | 'flower' | 'shield' | 'leaf' | 'pill' | 'octagon'

export interface Win {
  x: number
  y: number
  w: number
  h: number
  /** Distance to the edge at each angle, px, clockwise from the right. */
  edge: Float32Array
}

const N = 240
const ANGLES = Array.from({ length: N }, (_, i) => [Math.cos((i / N) * 2 * Math.PI), Math.sin((i / N) * 2 * Math.PI)] as const)
type Test = (x: number, y: number) => boolean

/** A rectangle round the middle with a radius for each corner: top left, top right, bottom right, bottom left. */
const rounded = (w: number, h: number, corners: [number, number, number, number]): Test => {
  const most = Math.min(w, h) / 2
  return (x, y) => {
    const r = Math.min(most, corners[y < 0 ? (x < 0 ? 0 : 1) : x < 0 ? 3 : 2])
    const [dx, dy] = [Math.abs(x) - w / 2 + r, Math.abs(y) - h / 2 + r]
    return dx <= r && dy <= r && Math.hypot(Math.max(0, dx), Math.max(0, dy)) <= r
  }
}

/** A hexagon standing on a side, its corners rounded. */
const hexagon = (w: number, h: number): Test => {
  const r = Math.min(w, h) * 0.09
  const k = 1 - r / (Math.min(w * 0.866, h) / 2)
  const p = [
    [w / 2, 0],
    [w / 4, h / 2],
    [-w / 4, h / 2],
    [-w / 2, 0],
    [-w / 4, -h / 2],
    [w / 4, -h / 2],
  ].map(([x, y]) => [x * k, y * k])
  return (x, y) => {
    let within = true
    let near = Infinity
    p.forEach(([ax, ay], i) => {
      const [bx, by] = p[(i + 1) % 6]
      const [ex, ey] = [bx - ax, by - ay]
      if (ex * (y - ay) - ey * (x - ax) < 0) within = false
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)))
      near = Math.min(near, Math.hypot(x - ax - ex * t, y - ay - ey * t))
    })
    return within || near <= r
  }
}

const cookie = (w: number, h: number): Test => {
  const most = Math.min(w, h) / 2
  return (x, y) => Math.hypot(x, y) <= most * (0.955 + 0.045 * Math.cos(12 * Math.atan2(y, x)))
}

const waves =
  (n: number, depth: number) =>
  (w: number, h: number): Test => {
    const most = Math.min(w, h) / 2
    return (x, y) => Math.hypot(x, y) <= most * (1 - depth + depth * Math.cos(n * Math.atan2(y, x)))
  }
const squircle =
  (w: number, h: number): Test =>
  (x, y) =>
    Math.abs((2 * x) / w) ** 4 + Math.abs((2 * y) / h) ** 4 <= 1

/** Four round leaves about a full middle. */
const clover = (w: number, h: number): Test => {
  const r = Math.min(w, h) * 0.29
  const [a, b] = [w / 2 - r, h / 2 - r]
  return (x, y) =>
    Math.hypot(Math.abs(x) - a, Math.abs(y) - b) <= r || (Math.abs(x) <= a && Math.abs(y) <= h / 2 - r * 0.24) || (Math.abs(y) <= b && Math.abs(x) <= w / 2 - r * 0.24)
}
/** Square shoulders, closing to a point below. */
const shield = (w: number, h: number): Test => {
  const top = rounded(w, h, [56, 56, 0, 0])
  return (x, y) => (y < 0 ? top(x, y) : Math.abs(x) <= (w / 2) * (1 - ((2 * y) / h) ** 2.6))
}
const octagon =
  (w: number, h: number): Test =>
  (x, y) => {
    const [a, b] = [(2 * x) / w, (2 * y) / h]
    return a ** 26 + b ** 26 + ((a + b) / 1.4) ** 26 + ((a - b) / 1.4) ** 26 <= 1
  }

const TESTS: Record<Shape, (w: number, h: number) => Test> = {
  circle: (w, h) => rounded(w, h, [9999, 9999, 9999, 9999]),
  box: (w, h) => rounded(w, h, [30, 30, 30, 30]),
  arch: (w, h) => rounded(w, h, [9999, 9999, 34, 34]),
  drop: (w, h) => rounded(w, h, [9999, 22, 9999, 9999]),
  bubble: (w, h) => rounded(w, h, [84, 84, 84, 6]),
  leaf: (w, h) => rounded(w, h, [9999, 44, 9999, 44]),
  pill: (w, h) => rounded(w, h, [9999, 9999, 9999, 9999]),
  flower: waves(6, 0.06),
  hexagon,
  cookie,
  squircle,
  clover,
  shield,
  octagon,
}

export function outline(shape: Shape, x: number, y: number, w: number, h: number): Win {
  const test = TESTS[shape](w, h)
  const edge = Float32Array.from(ANGLES, ([c, s]) => {
    let [a, b] = [0, Math.hypot(w, h)]
    for (let i = 0; i < 18; i++) {
      const m = (a + b) / 2
      if (test(c * m, s * m)) a = m
      else b = m
    }
    return a
  })
  return { x, y, w, h, edge }
}

/** The whole screen, a little over its edges: a polygon this fine would nick the corners. */
export const screen = (): Win => {
  const [w, h] = [innerWidth * 1.08, innerHeight * 1.08]
  const c = Math.hypot(w, h)
  return {
    x: (innerWidth - w) / 2,
    y: (innerHeight - h) / 2,
    w,
    h,
    edge: Float32Array.from(ANGLES, ([a, b]) => Math.min(c, w / 2 / Math.abs(a || 1e-9), h / 2 / Math.abs(b || 1e-9))),
  }
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k
export const mixWin = (a: Win, b: Win, k: number): Win =>
  k <= 0 ? a : k >= 1 ? b : { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), h: mix(a.h, b.h, k), edge: a.edge.map((r, i) => mix(r, b.edge[i], k)) }

/** The outline's points on the screen, drawn at a share of its size. */
export const points = (w: Win, size: number) =>
  ANGLES.map(([c, s], i) => [(w.x + w.w / 2 + c * w.edge[i] * size).toFixed(1), (w.y + w.h / 2 + s * w.edge[i] * size).toFixed(1)] as const)

export function inside(w: Win, x: number, y: number) {
  const [dx, dy] = [x - w.x - w.w / 2, y - w.y - w.h / 2]
  const i = Math.round(((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1) * N) % N
  return Math.hypot(dx, dy) <= w.edge[i]
}
