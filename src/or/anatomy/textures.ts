import * as T from 'three'
import { FIELD_HALF } from './fieldGrid'

/** Procedural tissue textures of the operative field (seeded, no assets): colour carries the structure, the lamp the wetness. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvas(size: number, base: string, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed: number, repeat = true) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = base
  g.fillRect(0, 0, size, size)
  draw(g, rng(seed))
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}

/** Round dabs, wrapped at the borders so the texture tiles. */
function dabs(g: CanvasRenderingContext2D, r: () => number, n: number, radius: [number, number], colors: string[], alpha = 1) {
  const s = g.canvas.width
  g.globalAlpha = alpha
  for (let i = 0; i < n; i++) {
    const x = r() * s,
      y = r() * s,
      rad = radius[0] + r() * (radius[1] - radius[0])
    g.fillStyle = colors[Math.floor(r() * colors.length)]
    for (const dx of [-s, 0, s])
      for (const dy of [-s, 0, s]) {
        if (x + dx < -rad || x + dx > s + rad || y + dy < -rad || y + dy > s + rad) continue
        g.beginPath()
        g.arc(x + dx, y + dy, rad, 0, Math.PI * 2)
        g.fill()
      }
  }
  g.globalAlpha = 1
}

/** Subcutaneous fat: yellow lobules separated by thin fibrous septa, a few bleeding points. One tile = 24 mm. */
export const fatTexture = () =>
  canvas(
    256,
    '#c98f58',
    (g, r) => {
      dabs(g, r, 520, [6, 15], ['#e2bd6c', '#ecca7e', '#d8ae60', '#e6c274'])
      dabs(g, r, 260, [1.5, 4], ['#f7df8e'], 0.6)
      dabs(g, r, 90, [1, 3], ['#9b1f1a', '#7d1411'], 0.8)
    },
    23,
  )

/** Galea and pericranium: pearly fibres in one direction over a pink bed. */
export const fibreTexture = (base: string, light: string, dark: string, seed: number) =>
  canvas(
    256,
    base,
    (g, r) => {
      dabs(g, r, 90, [8, 26], [dark], 0.16)
      for (let i = 0; i < 900; i++) {
        const x = r() * 256,
          y = r() * 256,
          l = 10 + r() * 40
        g.strokeStyle = r() < 0.7 ? light : dark
        g.globalAlpha = 0.28
        g.lineWidth = 0.6 + r() * 1.4
        g.beginPath()
        g.moveTo(x, y)
        g.quadraticCurveTo(x + l / 2, y + (r() - 0.5) * 8, x + l, y + (r() - 0.5) * 12)
        g.stroke()
      }
      g.globalAlpha = 1
      dabs(g, r, 60, [1, 2.5], ['#8f1f1c'], 0.55)
    },
    seed,
  )

/** Temporalis muscle: dark red bundles with pale tendinous streaks. */
export const muscleTexture = () =>
  canvas(
    256,
    '#7e2b27',
    (g, r) => {
      for (let i = 0; i < 700; i++) {
        const x = r() * 256,
          y = r() * 256,
          l = 20 + r() * 70
        g.strokeStyle = ['#97362f', '#6a201f', '#a8463c', '#c9897a'][r() < 0.06 ? 3 : Math.floor(r() * 3)]
        g.globalAlpha = 0.65
        g.lineWidth = 1.5 + r() * 3
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + l * 0.35, y + l)
        g.stroke()
      }
      g.globalAlpha = 1
    },
    37,
  )

/**
 * Underside of a myocutaneous flap over the whole patch (not tiled): glistening galea / pericranium, and the temporalis as a fan of red
 * bundles that converge on `apex` (the coronoid, under the base of the flap). `muscle` is its outline, patch mm.
 */
export function undersideTexture(muscle: [number, number][], apex: [number, number]) {
  const size = 1280
  const px = size / (2 * FIELD_HALF)
  const X = (u: number) => (u + FIELD_HALF) * px,
    Y = (v: number) => (FIELD_HALF - v) * px
  return canvas(
    size,
    '#dba99a',
    (g, r) => {
      dabs(g, r, 260, [14, 60], ['#cf9486', '#ecc9ba', '#d9a08c', '#e7bda9'], 0.28)
      for (let i = 0; i < 5200; i++) {
        const x = r() * size,
          y = r() * size,
          a = 0.6 + (r() - 0.5) * 0.7,
          l = 14 + r() * 60
        g.strokeStyle = r() < 0.65 ? '#f7e3d8' : '#b4766a'
        g.globalAlpha = 0.2
        g.lineWidth = 0.7 + r() * 1.6
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
        g.stroke()
      }
      for (let i = 0; i < 150; i++) branch(g, r, r() * size, r() * size, r() * 6.28, 0.14 + r() * 0.2, 5 + r() * 14, px, 1)
      g.save()
      g.beginPath()
      muscle.forEach(([u, v], i) => g[i ? 'lineTo' : 'moveTo'](X(u), Y(v)))
      g.closePath()
      // The torn pericranial cuff along the temporal line.
      g.strokeStyle = '#f0d8c8'
      g.globalAlpha = 0.75
      g.lineWidth = 2.4 * px
      g.stroke()
      g.globalAlpha = 1
      g.clip()
      g.fillStyle = '#9b6a60'
      g.fillRect(0, 0, size, size)
      dabs(g, r, 220, [20, 80], ['#a9776b', '#8a5a51', '#b58a7c'], 0.22)
      const [ax, ay] = [X(apex[0]), Y(apex[1])]
      for (let i = 0; i < 9000; i++) {
        const a = r() * Math.PI * 2,
          d0 = r() * 90 * px,
          l = (4 + r() * 12) * px,
          w = (r() - 0.5) * 0.09
        g.strokeStyle = ['#a9766a', '#7e4f47', '#b78a7d', '#8f5d53', '#dfc3b6'][r() < 0.12 ? 4 : Math.floor(r() * 4)]
        g.globalAlpha = 0.26
        g.lineWidth = 0.8 + r() * 2.2
        g.beginPath()
        g.moveTo(ax + Math.cos(a) * d0, ay + Math.sin(a) * d0)
        g.lineTo(ax + Math.cos(a + w) * (d0 + l), ay + Math.sin(a + w) * (d0 + l))
        g.stroke()
      }
      // The thin deep fascia: pale glistening patches left on the muscle.
      dabs(g, r, 46, [12, 46], ['#d9b3a4', '#e6cabd'], 0.13)
      g.restore()
      g.globalAlpha = 1
    },
    83,
    false,
  )
}

/** Relief of an adhesive film: a few long soft wrinkles and small air pockets, on grey. */
export const filmTexture = () =>
  canvas(
    1024,
    '#808080',
    (g, r) => {
      const s = 1024
      for (let i = 0; i < 46; i++) {
        const x = r() * s,
          y = r() * s,
          a = r() * Math.PI,
          l = 90 + r() * 300,
          b = (r() - 0.5) * 90
        for (const [w, al] of [
          [11, 0.08],
          [6, 0.12],
          [2.4, 0.28],
        ]) {
          g.strokeStyle = '#ffffff'
          g.globalAlpha = al
          g.lineWidth = w
          g.lineCap = 'round'
          g.beginPath()
          g.moveTo(x, y)
          g.quadraticCurveTo(x + (Math.cos(a) * l) / 2 - Math.sin(a) * b, y + (Math.sin(a) * l) / 2 + Math.cos(a) * b, x + Math.cos(a) * l, y + Math.sin(a) * l)
          g.stroke()
        }
      }
      dabs(g, r, 70, [2, 6], ['#a8a8a8'], 0.5)
    },
    97,
  )

/** Compact bone: ivory with fine vascular foramina and faint blood staining. */
export const boneTexture = () =>
  canvas(
    256,
    '#e6d7b8',
    (g, r) => {
      dabs(g, r, 160, [6, 24], ['#dcc9a4', '#efe3c9', '#d9bf98'], 0.35)
      dabs(g, r, 340, [0.5, 1.4], ['#8a5a45'], 0.6)
      dabs(g, r, 26, [3, 9], ['#a8473a'], 0.18)
    },
    41,
  )

/** Diploe: red marrow in a trabecular lattice. */
export const diploeTexture = () =>
  canvas(
    256,
    '#c98d6c',
    (g, r) => {
      dabs(g, r, 650, [2, 7], ['#8e2b21', '#a53a2a', '#6f1f19'])
      dabs(g, r, 420, [1, 4], ['#e3c39b', '#d7ab83'], 0.9)
    },
    53,
  )

/** Surgical drape: non-woven blue-green with soft creases. One tile = 120 mm. */
export const drapeTexture = () =>
  canvas(
    256,
    '#2f6f86',
    (g, r) => {
      dabs(g, r, 60, [20, 60], ['#2a6379', '#377d96'], 0.35)
      dabs(g, r, 3000, [0.5, 1], ['#5b9bb0', '#245668'], 0.4)
    },
    67,
  )

/** A branching vessel painted on the dura canvas: `px` per mm, centre of the canvas = the patch centre. */
function branch(g: CanvasRenderingContext2D, r: () => number, x: number, y: number, ang: number, width: number, len: number, px: number, depth: number) {
  let a = ang
  for (let d = 0; d < len; d += 2) {
    const nx = x + Math.cos(a) * 2 * px,
      ny = y + Math.sin(a) * 2 * px
    const w = width * (1 - (0.55 * d) / len)
    for (const [color, k, alpha] of [
      ['#5e1c20', 1.5, 0.35],
      ['#8f2f30', 1, 0.95],
      ['#c0625a', 0.32, 0.7],
    ] as const) {
      g.strokeStyle = color
      g.globalAlpha = alpha
      g.lineWidth = w * k * px
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(nx, ny)
      g.stroke()
    }
    x = nx
    y = ny
    a += (r() - 0.5) * 0.55 + (ang - a) * 0.12
    if (depth < 2 && r() < 0.13 && d > 4) branch(g, r, x, y, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), w * 0.6, len * 0.45 * (0.6 + r() * 0.6), px, depth + 1)
  }
  g.globalAlpha = 1
}

/**
 * The dura over the whole patch (not tiled): pearly grey with crossing fibres, a fine vessel net, and the middle meningeal artery of
 * the atlas itself: `arteries` are its triangles projected on the patch (u, v per vertex, mm), so the branches run where they really do.
 */
export function duraTexture(arteries: number[]) {
  const size = 1536
  const px = size / (2 * FIELD_HALF)
  return canvas(
    size,
    '#d3c9bf',
    (g, r) => {
      dabs(g, r, 700, [10, 42], ['#dad1c6', '#c3b2a7', '#d6c6bd', '#b9a9a2'], 0.3)
      for (let i = 0; i < 5000; i++) {
        const x = r() * size,
          y = r() * size,
          a = (r() < 0.5 ? 0.7 : -0.5) + (r() - 0.5) * 0.4,
          l = 8 + r() * 40
        g.strokeStyle = r() < 0.55 ? '#eee9e0' : '#a8968e'
        g.globalAlpha = 0.22
        g.lineWidth = 0.7 + r() * 1.6
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
        g.stroke()
      }
      g.globalAlpha = 1
      g.lineCap = 'round'
      // Capillary net.
      for (let i = 0; i < 260; i++) branch(g, r, r() * size, r() * size, r() * Math.PI * 2, 0.12 + r() * 0.15, 4 + r() * 8, px, 2)
      // Second-order twigs that leave the artery for the fibrous layer.
      const n = arteries.length / 6
      const X = (u: number) => (u + FIELD_HALF) * px,
        Y = (v: number) => (FIELD_HALF - v) * px // canvas y runs down, patch v runs up (flipY of the texture)
      for (let i = 0; i < n; i += 90) {
        const a = r() * Math.PI * 2
        branch(g, r, X(arteries[i * 6]), Y(arteries[i * 6 + 1]), a, 0.28 + r() * 0.22, 8 + r() * 12, px, 1)
      }
      const fill = (color: string, alpha: number, blur: number, dx = 0, dy = 0, stroke = 0) => {
        g.save()
        g.globalAlpha = alpha
        g.fillStyle = g.strokeStyle = color
        g.shadowColor = color
        g.shadowBlur = blur * px
        g.lineWidth = Math.max(0.5, stroke * px)
        g.beginPath()
        for (let i = 0; i < n; i++) {
          const k = i * 6
          g.moveTo(X(arteries[k]) + dx, Y(arteries[k + 1]) + dy)
          g.lineTo(X(arteries[k + 2]) + dx, Y(arteries[k + 3]) + dy)
          g.lineTo(X(arteries[k + 4]) + dx, Y(arteries[k + 5]) + dy)
          g.closePath()
        }
        g.fill('nonzero')
        if (stroke) g.stroke()
        g.restore()
      }
      if (n) {
        // Groove shadow, wall, and the wet highlight along its crown.
        fill('#7c5a55', 0.55, 0.9, 1, 2, 0.5)
        fill('#93312f', 1, 0.15, 0, 0, 0.16)
      }
    },
    71,
    false,
  )
}
