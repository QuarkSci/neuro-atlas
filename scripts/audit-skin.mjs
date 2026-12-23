#!/usr/bin/env node
/**
 * RL-B3 audit of the closed skin: nothing of the atlas (skull, vessels, brain) may be seen through the undraped head.
 * Every view is rendered twice, with the atlas under the skin and without it; a pixel that differs is a leak. For each leak a ray is cast
 * on the CPU: an atlas triangle in front of the skin there is a real hole in the geometry ("geometry"), otherwise the rasterizer put a
 * hidden triangle in front ("raster").
 *
 *   NA_URL=http://localhost:3022/ [NA_GPU=1] node scripts/audit-skin.mjs <out-dir> [--views front,neck] [--expect 0] [--turn 45]   (more leaking pixels than that in a view is a failure; 0 by default)
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const argv = process.argv.slice(2)
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d)
const out = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'skin-out'
const url = process.env.NA_URL ?? 'http://localhost:3019/'
const views = opt('--views', 'front,left,right,threeq,neckL,neckR,top,micro,surgeon').split(',')
fs.mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: [
    ...(process.env.NA_GPU ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--no-sandbox',
    '--hide-scrollbars',
  ],
  protocolTimeout: 600000,
})
let bad = 0
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => (console.error('[page error]', e.message), bad++))
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 120000 })
  await page.evaluate(() => window.__orMode.preloadHead())
  if (!(await page.evaluate(() => window.__orMode.enterOR()))) throw new Error('operating room did not open')
  await page.waitForFunction(() => window.__orMode.real()?.pial && window.__orMode.real()?.vessels, { timeout: 60000 }).catch(() => console.warn('real anatomy not loaded'))
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  // The head turned on the body (the trauma craniotomy): the twisted neck must stay as closed as the straight one.
  await page.evaluate((deg) => deg && window.__orMode.activeRoom().setTurn(deg), +opt('--turn', 0))
  await page.addStyleTag({ content: '.or-panel, .or-warn, .or-scope, .glass { display: none !important }' })
  const shot = async (name) => {
    const b = Buffer.from(await page.screenshot())
    fs.writeFileSync(`${out}/${name}.png`, b)
    return b.toString('base64')
  }
  const caps = opt('--caps', null)
  if (caps)
    await page.evaluate((caps) => {
      for (const p of window.__scene.parts) for (const c of p.mesh.children) caps === 'off' ? (c.visible = false) : (c.material.polygonOffset = caps !== 'flat')
    }, caps)
  for (const v of views) {
    await page.evaluate((v) => {
      const s = window.__scene,
        room = window.__orMode.activeRoom(),
        c = room.scalp.centre,
        cam = s.camera
      const V = c.constructor
      const look = {
        front: [0, -0.25, 1, 760, 24, [0, -55, 20]],
        left: [1, -0.1, 0.28, 760, 24, [0, -55, 0]],
        right: [-1, -0.1, 0.28, 760, 24, [0, -55, 0]],
        threeq: [-0.65, -0.35, 0.68, 760, 24, [0, -55, 10]],
        neckL: [0.75, -0.2, 0.65, 520, 22, [0, -140, 10]],
        neckR: [-0.75, -0.2, 0.65, 520, 22, [0, -140, 10]],
        top: [0.05, 0.75, 0.66, 760, 24, [0, -20, 0]],
      }[v]
      if (!look) return window.__orMode.applyCamera(v === 'micro' ? 'microscope' : 'surgeon', false)
      const [x, y, z, dist, fov, off] = look
      const target = c.clone().add(new V(...off))
      cam.fov = fov
      cam.position.copy(target).add(new V(x, y, z).normalize().multiplyScalar(dist))
      cam.up.set(0, 0, 1)
      s.controls.target.copy(target)
      cam.lookAt(target)
      cam.updateProjectionMatrix()
      s.controls.update()
    }, v)
    await new Promise((r) => setTimeout(r, 1500))
    const on = await shot(v)
    // The same picture without the atlas: every object of the scene that is not the room, its lights or the skin is hidden.
    await page.evaluate(() => {
      const s = window.__scene,
        room = window.__orMode.activeRoom()
      const keep = new Set([room.group, room.lights, room.scalpMesh, ...(room.extras ?? [])])
      window.__hid = []
      for (const o of s.scene.children)
        if (!keep.has(o)) {
          const layer = o.layers.mask
          window.__hid.push([o, layer])
          o.traverse((m) => (window.__hid.push([m, m.layers.mask]), m.isLight || m.layers.set(31)))
        }
    })
    await new Promise((r) => setTimeout(r, 900))
    const off = await shot(`${v}-clean`)
    await page.evaluate(() => window.__hid.reverse().forEach(([o, k]) => (o.layers.mask = k)))
    const R = await page.evaluate(
      async (a, b, v) => {
        const load = async (d) => {
          const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob())
          const c = new OffscreenCanvas(i.width, i.height).getContext('2d')
          c.drawImage(i, 0, 0)
          return c.getImageData(0, 0, i.width, i.height)
        }
        const A = await load(a),
          B = await load(b)
        const leaks = []
        for (let i = 0; i < A.data.length; i += 4) {
          const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]))
          if (d > 10) leaks.push([(i / 4) % A.width, Math.floor(i / 4 / A.width)])
        }
        const s = window.__scene,
          room = window.__orMode.activeRoom(),
          cam = s.camera
        const ray = s.raycaster
        const V = cam.position.constructor
        const by = {}
        let geometry = 0
        const step = Math.max(1, Math.floor(leaks.length / 400))
        let n = 0
        for (let k = 0; k < leaks.length; k += step) {
          const [x, y] = leaks[k]
          n++
          ray.setFromCamera(new V(((x + 0.5) / A.width) * 2 - 1, 1 - ((y + 0.5) / A.height) * 2, 0), cam)
          ray.firstHitOnly = true
          const skin = ray.intersectObject(room.scalpMesh, false)[0]
          const hit = ray.intersectObjects(
            s.parts.filter((p) => p.mesh.visible).map((p) => p.mesh),
            false,
          )[0]
          const real = window.__orMode.real()
          const hit2 = ray.intersectObjects(
            [real.pial, real.vessels].filter((m) => m && m.visible),
            false,
          )[0]
          const h = [hit, hit2].filter(Boolean).sort((p, q) => p.distance - q.distance)[0]
          const front = h && (!skin || h.distance < skin.distance)
          if (front) geometry++
          const key = front ? 'geometry ' + h.object.name + (skin ? '' : ' (no skin)') : 'raster'
          by[key] = (by[key] ?? 0) + 1
        }
        return { v, leaks: leaks.length, sampled: n, geometry, by, first: leaks.slice(0, 3) }
      },
      on,
      off,
      v,
    )
    console.log(JSON.stringify(R))
    if (R.leaks > +opt('--expect', 0)) bad++
  }
} finally {
  await browser.close()
}
console.log(bad ? `✗ ${bad}` : '✓')
process.exit(bad ? 1 : 0)
