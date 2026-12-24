import { along, EYE, type CorridorPath } from '@/scene/corridor'
import type { Mni } from '@/or/types'

/** Edge of the picture in pixels, fine and while the slider moves. */
export const EYE_PX = 264
const COARSE = 88

/**
 * What an eye looking down the corridor would see at depth `t`: the tissue in the plane across the path, 40 mm wide,
 * with the vessels cut there and the tube's outline. Right and up are as seen from the operator's side.
 */
export function drawEye(
  cv: HTMLCanvasElement,
  o: {
    path: CorridorPath
    t: number
    r: number
    fine: boolean
    tissueAt: (p: Mni) => string | null
    color: (id: string) => string
    vessel: (system: string) => string
    marks: { text: string; dir: Mni }[]
  },
) {
  const { path: p, t, r } = o
  const N = o.fine ? EYE_PX : COARSE
  const samples = o.fine ? 12 : 2
  const small = document.createElement('canvas')
  small.width = small.height = N
  const sc = small.getContext('2d')!
  const im = sc.createImageData(N, N)
  const rgb = new Map<string, number>()
  const c0 = along(p, t)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let R = 0,
        G = 0,
        B = 0
      for (let q = 0; q < samples; q++) {
        // Spread over about a voxel: the volume's steps are averaged away.
        const w = 0.95 * Math.sqrt((q + 0.5) / samples),
          a = q * 2.4
        const x = (((i + 0.5) / N) * 2 - 1) * EYE + w * Math.cos(a),
          y = (1 - ((j + 0.5) / N) * 2) * EYE + w * Math.sin(a)
        const id = o.tissueAt([c0[0] + p.right[0] * x + p.up[0] * y, c0[1] + p.right[1] * x + p.up[1] * y, c0[2] + p.right[2] * x + p.up[2] * y]) ?? ''
        let h = rgb.get(id)
        if (h === undefined) rgb.set(id, (h = parseInt(o.color(id).slice(1), 16)))
        R += h >> 16
        G += (h >> 8) & 255
        B += h & 255
      }
      const k = (j * N + i) * 4
      im.data[k] = R / samples
      im.data[k + 1] = G / samples
      im.data[k + 2] = B / samples
      im.data[k + 3] = 255
    }
  sc.putImageData(im, 0, 0)

  cv.width = cv.height = EYE_PX
  const c = cv.getContext('2d')!
  c.imageSmoothingEnabled = true
  c.drawImage(small, 0, 0, EYE_PX, EYE_PX)
  const px = (x: number) => ((x / EYE + 1) * EYE_PX) / 2
  c.lineCap = 'round'
  c.lineWidth = 6
  for (const v of p.vessels) {
    c.strokeStyle = o.vessel(v.system)
    c.beginPath()
    const s = v.tris
    for (let i = 0; i < s.length; i += 9) {
      const h = [s[i + 2] - t, s[i + 5] - t, s[i + 8] - t]
      let n = 0
      for (let e = 0; e < 3; e++) {
        const f = (e + 1) % 3
        if (h[e] < 0 === h[f] < 0) continue
        const k = h[e] / (h[e] - h[f])
        const x = s[i + e * 3] + (s[i + f * 3] - s[i + e * 3]) * k,
          y = s[i + e * 3 + 1] + (s[i + f * 3 + 1] - s[i + e * 3 + 1]) * k
        if (n++) c.lineTo(px(x), px(-y))
        else c.moveTo(px(x), px(-y))
      }
    }
    c.stroke()
  }
  c.shadowColor = '#000'
  c.shadowBlur = 6
  c.strokeStyle = '#fff'
  c.lineWidth = 4
  c.beginPath()
  c.arc(EYE_PX / 2, EYE_PX / 2, ((r / EYE) * EYE_PX) / 2, 0, 7)
  c.stroke()
  c.shadowBlur = 0
  c.font = '600 22px system-ui'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineWidth = 5
  c.lineJoin = 'round'
  c.strokeStyle = 'rgba(0,0,0,0.75)'
  c.fillStyle = '#fff'
  for (const m of o.marks) {
    const x = m.dir[0] * p.right[0] + m.dir[1] * p.right[1] + m.dir[2] * p.right[2],
      y = m.dir[0] * p.up[0] + m.dir[1] * p.up[1] + m.dir[2] * p.up[2]
    const l = Math.hypot(x, y) || 1
    const X = EYE_PX / 2 + (x / l) * EYE_PX * 0.385,
      Y = EYE_PX / 2 - (y / l) * EYE_PX * 0.41
    c.strokeText(m.text, X, Y)
    c.fillText(m.text, X, Y)
  }
}
