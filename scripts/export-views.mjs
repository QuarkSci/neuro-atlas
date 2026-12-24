// Small pictures of the brain from each standard side, drawn by the atlas itself, for the view menu → public/views/*.webp
//   NA_URL=http://localhost:3025/ node scripts/export-views.mjs
// Each is drawn on black and on white: the difference gives a clean transparent edge, so one picture serves both themes.
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'

const VIEWS = ['three-quarter', 'front', 'back', 'lateral', 'right', 'top', 'bottom']
const SIDE = 192
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal'],
  defaultViewport: { width: 900, height: 900, deviceScaleFactor: 1 },
})
try {
  const page = await browser.newPage()
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('na:theme', 'dark')
    localStorage.setItem('na:colors', 'real')
    localStorage.setItem('na:sidebar', '0')
  })
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas?.getState().progress >= 100)
  await page.evaluate(() => window.__atlas.setState({ visible: ['telencephalon', 'sulci', 'brainstem', 'cerebellum'] }))
  await new Promise((r) => setTimeout(r, 3000))
  for (const view of VIEWS) {
    const url = await page.evaluate(
      async (view, SIDE) => {
        const s = window.__scene
        s.fitBox(s.modelBox, view, { top: 20, bottom: 20, left: 20, right: 20 }, false, 0.6)
        s.camera.updateMatrixWorld()
        s.ground.visible = false
        const r = s.renderer
        const w = r.domElement.width
        const shot = (hex) => {
          r.setClearColor(hex, 1)
          r.render(s.scene, s.camera)
          const c = new OffscreenCanvas(w, w).getContext('2d')
          c.drawImage(r.domElement, 0, 0)
          return c.getImageData(0, 0, w, w)
        }
        const k = shot(0x000000)
        const e = shot(0xffffff)
        for (let i = 0; i < k.data.length; i += 4) {
          const a = 1 - (e.data[i] - k.data[i] + e.data[i + 1] - k.data[i + 1] + e.data[i + 2] - k.data[i + 2]) / 765
          for (let c = 0; c < 3; c++) k.data[i + c] = a > 0.004 ? Math.min(255, k.data[i + c] / a) : 0
          k.data[i + 3] = Math.round(a * 255)
        }
        const full = new OffscreenCanvas(w, w)
        full.getContext('2d').putImageData(k, 0, 0)
        const out = document.createElement('canvas')
        out.width = out.height = SIDE
        const o = out.getContext('2d')
        o.imageSmoothingQuality = 'high'
        o.drawImage(full, 0, 0, SIDE, SIDE)
        return out.toDataURL('image/webp', 0.86)
      },
      view,
      SIDE,
    )
    const data = Buffer.from(url.split(',')[1], 'base64')
    fs.writeFileSync(`public/views/${view}.webp`, data)
    console.log(view, data.length, 'bytes')
  }
} finally {
  await browser.close()
}
