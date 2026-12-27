#!/usr/bin/env node
/**
 * The brain of the AI limit (src/ui/AtlasAccount.tsx): the atlas's own left hemisphere, cerebellum and brainstem
 * from the side, as grey shading on a transparent ground. The panel lays its colours under it.
 *   NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/render-brain-gauge.mjs [out.webp]
 */
import { writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const out = process.argv[2] ?? 'src/assets/brain-side.webp'
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal'] })
const p = await b.newPage()
await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 50000 })
const url = await p.evaluate(async () => {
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
  const lit = [...sum.filter((_, j) => last.data[j * 4 + 3] > 250)].sort((a, b) => a - b)
  const at = (q) => lit[Math.floor(lit.length * q)]
  const [lo, mid, hi] = [at(0.02), at(0.55), at(0.995)]
  for (let j = 0; j < sum.length; j++) {
    const v = sum[j]
    // Mid grey leaves the panel's colour as it is; darker and lighter shade it.
    const g = v < mid ? 0.5 * ((v - lo) / (mid - lo)) : 0.5 + 0.42 * ((v - mid) / (hi - mid))
    last.data[j * 4] = last.data[j * 4 + 1] = last.data[j * 4 + 2] = Math.max(0, Math.min(1, g)) * 255
  }
  cv.putImageData(last, 0, 0)
  const small = document.createElement('canvas')
  small.width = 288
  small.height = Math.round((288 * H) / W)
  const sc = small.getContext('2d')
  sc.imageSmoothingQuality = 'high'
  sc.drawImage(cv.canvas, 0, 0, small.width, small.height)
  return small.toDataURL('image/webp', 0.92)
})
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'))
await b.close()
console.log(out, Math.round((url.length * 0.75) / 1024) + ' KB')
