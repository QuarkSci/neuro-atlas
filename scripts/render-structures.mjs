#!/usr/bin/env node
/**
 * The picture on a structure's text page: the atlas itself, the structure lit inside a see-through brain.
 *   npm run dev   (or NA_URL=…)
 *   scripts/or-lock.sh node scripts/render-structures.mjs <out dir> [slug …]
 * Writes <slug>.jpg, 1200 × 675, light as the site is, cropped to what is drawn (measured on the dark backdrop, where it stands out). scripts/search-top.json says what is shown and from where.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const [out, ...only] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const top = JSON.parse(readFileSync(new URL('search-top.json', import.meta.url), 'utf8')).filter((x) => !only.length || only.includes(x.slug))
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--hide-scrollbars'],
})
try {
  const p = await b.newPage()
  p.on('pageerror', (e) => console.error('page error', e.message))
  await p.setViewport({ width: 1200, height: 675, deviceScaleFactor: 2 })
  await p.evaluateOnNewDocument(() => localStorage.setItem('na:theme', 'dark'))
  await p.goto(process.env.NA_URL ?? 'http://localhost:3028/')
  await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 60000 })
  for (const x of top) {
    const n = await p.evaluate(async (x) => {
      const { CONCEPT_BY_ID, conceptLeafIds } = await import('/src/data/index.ts')
      const twin = x.concept.replace(/\b(left|right)\b/g, (m) => (m === 'left' ? 'right' : 'left'))
      const ids = [...new Set([x.concept, twin, ...(x.with ?? [])].filter((c) => CONCEPT_BY_ID.has(c)).flatMap(conceptLeafIds))]
      const s = __atlas.getState()
      s.setTheme('dark')
      s.showOnly(x.show ?? ['telencephalon', 'diencephalon', 'brainstem', 'cerebellum'])
      s.selectParts(ids, { kind: 'concept', id: x.concept })
      __atlas.setState({ inspectorOpen: false, sidebar: false, panel: null })
      s.setView(x.view ?? 'three-quarter')
      return ids.length
    }, x)
    await new Promise((r) => setTimeout(r, 1900))
    // Whether it is buried is asked while the camera still flies: ask again now that it stands, or a deep part can stay hidden.
    await p.evaluate(() => ((__scene.seeKey = null), (__scene.dirty = true), __atlas.setState({ sidebar: false })))
    await new Promise((r) => setTimeout(r, 1300))
    const d = await p.evaluate(async () => {
      const im = new Image()
      im.src = (await import('/src/scene/capture.ts')).sceneSnapshot(2400)
      await im.decode()
      const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height })
      const g = c.getContext('2d')
      g.drawImage(im, 0, 0)
      const px = g.getImageData(0, 0, c.width, c.height).data
      let [x0, y0, x1, y1] = [c.width, c.height, 0, 0]
      for (let y = 0; y < c.height; y += 3)
        for (let x = 0; x < c.width; x += 3) {
          const i = (y * c.width + x) * 4
          if (Math.max(px[i], px[i + 1], px[i + 2]) < 62) continue // the background stays under this
          ;[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
        }
      // 16:9 around the drawing with some air, inside the picture.
      const h = Math.min(c.height, Math.max((y1 - y0) * 1.14, ((x1 - x0) * 1.14 * 9) / 16))
      const w = (h * 16) / 9
      const at = (mid, size, all) => Math.max(0, Math.min(all - size, mid - size / 2))
      __atlas.getState().setTheme('light')
      await new Promise((r) => setTimeout(r, 900))
      // Picture only: the landmarks get the tint of the glass, or what sticks out below the cortex fades into the page.
      const v = __scene.seeView
      if (v && __scene.see > 0) {
        const m = v.inner.rim
        m.fragmentShader = v.outer.rim.fragmentShader.replace('0.3 + 0.62 * f', '0.28 + 0.62 * f')
        if (!m.fragmentShader.includes('0.28 + 0.62 * f')) throw new Error('the glass shader has changed: src/scene/outline.ts')
        m.needsUpdate = true
        m.uniforms.color.value.set('#a8665c')
      }
      const light = new Image()
      light.src = (await import('/src/scene/capture.ts')).sceneSnapshot(2400)
      await light.decode()
      const o = Object.assign(document.createElement('canvas'), { width: 1200, height: 675 })
      const q = o.getContext('2d')
      q.imageSmoothingQuality = 'high'
      q.drawImage(light, at((x0 + x1) / 2, w, c.width), at((y0 + y1) / 2, h, c.height), w, h, 0, 0, 1200, 675)
      return o.toDataURL('image/jpeg', 0.84)
    })
    writeFileSync(`${out}/${x.slug}.jpg`, Buffer.from(d.split(',')[1], 'base64'))
    if (!n) console.log(`no parts: ${x.slug}`)
  }
  console.log(`${top.length} pictures`)
} finally {
  await b.close()
}
