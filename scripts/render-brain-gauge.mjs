#!/usr/bin/env node
/**
 * The brain of the AI limit (src/ui/AtlasAccount.tsx): the atlas's own left hemisphere, cerebellum and brainstem
 * from the side, as an outline and its sulci (both masks). The panel gives them their colours.
 *   NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/render-brain-gauge.mjs [dir]
 */
import { writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const out = process.argv[2] ?? 'src/assets'
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal'] })
const p = await b.newPage()
await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 50000 })
const pics = await p.evaluate(async () => {
  const T = await import('/@id/three')
  const { PART_BY_ID } = await import('/src/data/index.ts')
  const scene = new T.Scene()
  const box = new T.Box3()
  const white = new T.MeshStandardMaterial({ color: '#fff', roughness: 0.75, side: T.DoubleSide })
  for (const x of __scene.parts) {
    const q = PART_BY_ID.get(x.id)
    if (q?.layer !== 'gross' || q.side === 'right' || !['telencephalon', 'cerebellum', 'brainstem'].includes(q.system)) continue
    const g = new T.BufferGeometry()
    for (const k of ['position', 'normal']) g.setAttribute(k, new T.BufferAttribute(x.mesh.geometry.attributes[k].array, 3, x.mesh.geometry.attributes[k].normalized))
    if (x.mesh.geometry.index) g.setIndex(new T.BufferAttribute(x.mesh.geometry.index.array, 1))
    const m = new T.Mesh(g, white)
    m.castShadow = m.receiveShadow = true
    scene.add(m)
    box.expandByObject(m)
  }
  const c = box.getCenter(new T.Vector3())
  const s = box.getSize(new T.Vector3())
  // From the left side: the scene is (-x, z, y) of MNI, so the forehead points left in the picture.
  const w = s.z * 1.02
  const h = s.y * 1.02
  const cam = new T.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 1000)
  cam.position.copy(c).add(new T.Vector3(400, 0, 0))
  cam.lookAt(c)
  const W = 960
  const H = Math.round((W * h) / w)
  const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  r.setSize(W, H, false)
  r.shadowMap.enabled = true
  r.outputColorSpace = T.LinearSRGBColorSpace
  const sun = new T.DirectionalLight('#fff', 3)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 1, far: 800 })
  sun.shadow.normalBias = 0.6
  sun.target.position.copy(c)
  scene.add(sun, sun.target)
  // Many small suns over the near half of the sky: open gyri stay light and the sulci go dark.
  const N = 72
  const sum = new Float32Array(W * H)
  const cv = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })
  let last
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N
    const a = i * 2.39996
    const d = Math.sqrt(1 - x * x)
    const dir = new T.Vector3(x, d * Math.sin(a), d * Math.cos(a))
    sun.position.copy(c).addScaledVector(dir, 400)
    // More of the light from above and the front.
    const k = 1 + 0.9 * dir.y + 0.35 * dir.z
    r.render(scene, cam)
    cv.clearRect(0, 0, W, H)
    cv.drawImage(r.domElement, 0, 0)
    last = cv.getImageData(0, 0, W, H)
    for (let j = 0; j < sum.length; j++) sum[j] += last.data[j * 4] * k
  }
  // Light 0-1, and the body's outline.
  const lit = [...sum.filter((_, j) => last.data[j * 4 + 3] > 250)].sort((a, b) => a - b)
  const [lo, hi] = [lit[Math.floor(lit.length * 0.01)], lit[Math.floor(lit.length * 0.99)]]
  const body = Float32Array.from(sum, (_, j) => last.data[j * 4 + 3] / 255)
  const light = Float32Array.from(sum, (v, j) => (body[j] > 0.5 ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0))
  /** Three box passes: close to a Gaussian. */
  const blur = (src, r) => {
    let a = Float32Array.from(src)
    for (let pass = 0; pass < 3; pass++)
      for (const [len, lines, step, jump] of [
        [W, H, 1, W],
        [H, W, W, 1],
      ]) {
        const o = new Float32Array(a.length)
        for (let y = 0; y < lines; y++) {
          let s = 0
          for (let x = -r; x < len; x++) {
            if (x + r < len) s += a[y * jump + (x + r) * step]
            if (x - r - 1 >= 0) s -= a[y * jump + (x - r - 1) * step]
            if (x >= 0) o[y * jump + x * step] = s / (2 * r + 1)
          }
        }
        a = o
      }
    return a
  }
  const step = (a, b, v) => ((v = Math.max(0, Math.min(1, (v - a) / (b - a)))), v * v * (3 - 2 * v))
  /** Lines where the surface is darker than what surrounds it (the sulci), plus the rim; `wide` in picture px. */
  const lines = ({ near, far, from, wide, edge }) => {
    const n = blur(light, near)
    const f = blur(light, far)
    const cover = blur(body, far)
    const deep = n.map((v, j) => (body[j] > 0.5 && f[j] / Math.max(0.05, cover[j]) - v > from ? 1 : 0))
    // Specks are not sulci.
    const seen = new Uint8Array(deep.length)
    for (let j = 0; j < deep.length; j++) {
      if (!deep[j] || seen[j]) continue
      const blob = [j]
      seen[j] = 1
      for (let i = 0; i < blob.length; i++) for (const k of [blob[i] - 1, blob[i] + 1, blob[i] - W, blob[i] + W]) if (deep[k] && !seen[k]) ((seen[k] = 1), blob.push(k))
      if (blob.length < wide * wide * 6) for (const k of blob) deep[k] = 0
    }
    const soft = blur(deep, Math.round(wide / 4))
    const rim = blur(body, edge)
    return soft.map((v, j) => Math.max(step(0.3, 0.55, v), body[j] * (1 - step(0.72, 0.86, rim[j]))))
  }
  const save = (alpha, width) => {
    alpha.forEach((v, j) => last.data.set([0, 0, 0, v * 255], j * 4))
    cv.putImageData(last, 0, 0)
    const small = document.createElement('canvas')
    small.width = width
    small.height = Math.round((width * H) / W)
    const sc = small.getContext('2d')
    sc.imageSmoothingQuality = 'high'
    sc.drawImage(cv.canvas, 0, 0, small.width, small.height)
    return small.toDataURL('image/webp', 0.9)
  }
  return {
    body: save(body, 336),
    lines: save(lines({ near: 2, far: 22, from: 0.13, wide: 10, edge: 12 }), 336),
    // For the header: fewer and wider lines, or they close up at 30 px.
    'lines-small': save(lines({ near: 7, far: 48, from: 0.13, wide: 30, edge: 24 }), 128),
  }
})
for (const [k, url] of Object.entries(pics)) {
  writeFileSync(`${out}/brain-${k}.webp`, Buffer.from(url.split(',')[1], 'base64'))
  console.log(k, Math.round((url.length * 0.75) / 102.4) / 10 + ' KB')
}
await b.close()
