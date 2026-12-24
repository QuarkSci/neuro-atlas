#!/usr/bin/env node
/**
 * Surface points of every gross structure, in scene millimetres, for
 * `pipeline/palette.py contacts` (which structures touch).
 *
 *   NA_URL=http://localhost:3025/ node scripts/export-part-points.mjs points.json
 */
import puppeteer from 'puppeteer-core'
import { writeFileSync } from 'node:fs'
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--no-sandbox'] })
try {
  const p = await b.newPage()
  await p.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 60000 })
  await new Promise((r) => setTimeout(r, 1500))
  const parts = await p.evaluate(() => {
    const v = __scene.camera.position.clone()
    return __scene.parts
      .filter((q) => q.layer === 'gross')
      .map((q) => {
        const a = q.mesh.geometry.getAttribute('position'),
          n = Math.max(1, Math.floor(a.count / 6000)),
          pts = []
        for (let i = 0; i < a.count; i += n) {
          v.fromBufferAttribute(a, i).applyMatrix4(q.mesh.matrixWorld)
          pts.push(+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2))
        }
        return { id: q.id, system: q.system, pts }
      })
  })
  writeFileSync(process.argv[2], JSON.stringify(parts))
  console.log(parts.length, 'parts')
} finally {
  await b.close()
}
