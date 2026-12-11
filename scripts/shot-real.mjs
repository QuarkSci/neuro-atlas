#!/usr/bin/env node
/**
 * RL-A A-1 / A-3 / A-4 headless check: the realistic stand-ins of the room (`src/or/anatomy/realMeshes.ts`) — the unified pial surface
 * (AG-19) instead of the 55 gyri, the CSF down to the real pia (AG-21), the cortex-snapped vessels (AG-20) instead of the atlas tubes —
 * and that the atlas meshes keep picking and come back unchanged when the room closes. Three screenshots.
 *
 *   NA_URL=http://localhost:3021/ node scripts/shot-real.mjs <out-dir>
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'real-out'
const url = process.env.NA_URL ?? 'http://localhost:3019/'
fs.mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars'],
})
let failed = false
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
  if (!ok) failed = true
}
const f = (x, n = 2) => (typeof x === 'number' ? x.toFixed(n) : String(x))
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => {
    console.error('[page error]', e.message)
    failed = true
  })
  page.on('console', (m) => m.type() === 'error' && console.error('[console]', m.text()))
  await page.goto(url, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 90000 })
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  check(await page.evaluate(() => window.__orMode.enterOR()), 'operating room on')
  const shot = async (name) => {
    await new Promise((r) => setTimeout(r, 2200))
    await page.screenshot({ path: `${out}/${name}.png` })
  }

  const R = await page.evaluate(async () => {
    const real = window.__orMode.real()
    await real.ready
    const an = window.__orMode.anatomy()
    const scene = window.__scene
    const gyri = scene.toolTargets().filter((t) => t.system === 'telencephalon')
    const vess = scene.toolTargets().filter((t) => t.system === 'arteries' || t.system === 'veins')
    const mat = (id) => scene.partMesh(id).material
    const res = {
      loadMs: real.loadMs,
      pialFaces: real.pial ? real.pial.geometry.getIndex().count / 3 : 0,
      labels: !!real.pial?.geometry.getAttribute('aGyrus'),
      vesselFaces: real.vessels ? real.vessels.geometry.getIndex().count / 3 : 0,
      vesselColors: !!real.vessels?.geometry.getAttribute('color'),
      piaAttached: an?.piaAttached,
      csfVerts: an?.layers.find((l) => l.kind === 'csf').mesh.geometry.getAttribute('position').count,
      gyriHidden: gyri.every((t) => mat(t.id).colorWrite === false && mat(t.id).depthWrite === false),
      vesselsHidden: vess.every((t) => mat(t.id).colorWrite === false),
      gyriPickable: gyri.every((t) => scene.partMesh(t.id).visible),
      unpickable: [real.pial, real.vessels].every((m) => {
        const h = []
        m.raycast({}, h)
        return h.length === 0
      }),
    }
    // The selected gyrus is tinted through the labels.
    const id = gyri.find((t) => /precentral/.test(t.id))?.id ?? gyri[0].id
    window.__atlas.getState().select?.(id)
    if (!window.__atlas.getState().selected.includes(id)) window.__atlas.setState({ selected: [id] })
    res.selId = id
    res.uSel = real.uSel.value
    res.selOk = real.uSel.value >= 0
    const areas = real.gyrusAreas()
    res.areaTotal = Object.values(areas).reduce((a, b) => a + b, 0)
    res.areaSel = areas[id]
    res.nAreas = Object.keys(areas).length
    return res
  })
  console.log(`  load ${f(R.loadMs, 0)} ms; pial ${R.pialFaces} faces, vessels ${R.vesselFaces} faces, CSF ${R.csfVerts} verts`)
  check(R.pialFaces > 400000 && R.labels, 'A-1: unified pial surface with per-vertex gyrus labels')
  check(R.gyriHidden && R.gyriPickable, 'A-1: the 55 gyri are not drawn but stay visible to picking')
  check(R.selOk, `A-1: selected gyrus tinted on the pial surface (${R.selId} → label ${R.uSel})`)
  check(R.nAreas === 55, `PhD: gyrus areas on the pial surface: ${R.nAreas} gyri, total ${f(R.areaTotal / 100, 0)} cm², selected ${f(R.areaSel / 100, 1)} cm²`)
  check(R.piaAttached, 'A-3: CSF inner boundary is the AG-21 pia shell')
  check(R.vesselFaces > 200000 && R.vesselColors && R.vesselsHidden, 'A-4: snapped vessels drawn (vertex colours), atlas vessels hidden')
  check(R.unpickable, 'stand-ins are not pickable')

  await page.evaluate(async () => {
    const { useOR } = await import('/src/or/useOR.ts')
    useOR.setState({ skin: 'off' })
    window.__atlas.setState({ selected: [] })
    const an = window.__orMode.anatomy()
    an.setLayer('arachnoid', false)
    an.setLayer('csf', false)
    window.__orMode.applyCamera('microscope', false)
    const cam = window.__scene.camera
    // A little wider than the microscope preset: a few gyri and their vessels.
    cam.fov = 22
    cam.updateProjectionMatrix()
  })
  await shot('1-pial-vessels')
  await page.evaluate(() => {
    const an = window.__orMode.anatomy()
    an.setLayer('arachnoid', undefined)
    an.setLayer('csf', undefined)
    an.setLayer('dura', true)
    const du = window.__orMode.dura()
    const room = window.__orMode.activeRoom()
    const T3 = room.scalp.centre.constructor
    du.begin(room.scalp.surfaceAt(new T3(0.28, 0.88, 0.38)), 14)
    du.setCut(1)
    du.setFlap(1)
  })
  await shot('2-dura-open-csf')
  await page.evaluate(async () => {
    const du = window.__orMode.dura()
    du.setCut(0)
    const an = window.__orMode.anatomy()
    an.setLayer('dura', false)
    const { useOR } = await import('/src/or/useOR.ts')
    useOR.setState({ camera: 'surgeon' })
    const g = window.__scene.toolTargets().find((t) => /precentral/.test(t.id))
    window.__atlas.setState({ selected: [g.id] })
  })
  await shot('3-gyrus-selected')

  const back = await page.evaluate(() => {
    window.__orMode.exitOR()
    const scene = window.__scene
    return scene
      .toolTargets()
      .filter((t) => ['telencephalon', 'arteries', 'veins'].includes(t.system))
      .every((t) => scene.partMesh(t.id).material.colorWrite === true)
  })
  check(back, 'leaving the room restores the atlas gyri and vessels')
} catch (e) {
  console.error(e)
  failed = true
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
