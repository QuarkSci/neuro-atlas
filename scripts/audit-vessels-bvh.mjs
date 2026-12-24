#!/usr/bin/env node
/**
 * Independent browser-side (Three.js + three-mesh-bvh) vessel audit for AG-25.
 *
 * Mirrors `scripts/audit-anatomy.mjs` section 3 (exact same inward-normal chord
 * wall-aware gap, exact same ray-parity inside check, exact same arachnoid dural
 * exclusion) without modifying any file in `src/`.
 *
 * Compares `gross/vessels-snapped.glb` (AG-20) vs `gross/vessels-pial.glb` (AG-25)
 * against both `pial-unified.glb` and the 55 atlas `telencephalon` meshes, and
 * verifies named node separation (`arteries` / `veins`) + pulsation attributes.
 *
 * Usage:
 *   NA_URL=http://localhost:3020/ node scripts/audit-vessels-bvh.mjs
 */
import puppeteer from 'puppeteer-core'

const url = process.env.NA_URL ?? 'http://localhost:3020/'
const SAMPLES = 25000

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars'],
})

let failed = false
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => {
    console.error('[page error]', e.message)
    failed = true
  })
  await page.goto(url, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas && window.__atlas.getState().progress >= 100, { timeout: 90000 })
  await page.evaluate(() => (window.__keep = setInterval(() => (window.__scene.dirty = true), 16)))
  if (!(await page.evaluate(() => window.__orMode.enterOR()))) throw new Error('operating room did not open')
  await page.evaluate(() => window.__orMode.real?.()?.ready)

  const report = await page.evaluate(async (SAMPLES) => {
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
    const { MeshBVH } = await import('/node_modules/three-mesh-bvh/build/index.module.js')
    const { MESHES_URL, MNI_TO_SCENE } = await import('/src/scene/loader.ts')

    const scene = window.__scene
    const THREE = { Vector3: scene.camera.position.constructor, Ray: scene.raycaster.ray.constructor, DoubleSide: 2 }
    const targets = scene.toolTargets()
    const first = targets[0].geometry
    first.boundingBox ?? first.computeBoundingBox()
    THREE.Box3 = first.boundingBox.constructor

    const atlasCortex = targets
      .filter((t) => t.system === 'telencephalon' && t.geometry.boundsTree)
      .map((t) => {
        t.geometry.boundingBox ?? t.geometry.computeBoundingBox()
        return { g: t.geometry, box: t.geometry.boundingBox }
      })

    const realPial = window.__orMode.real?.()?.pial?.geometry
    realPial.boundingBox ?? realPial.computeBoundingBox()
    const pialList = [{ g: realPial, box: realPial.boundingBox }]
    const anatStack = window.__orMode.anatomy?.() ?? null

    const ray = new THREE.Ray()
    const hitO = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 }
    const INSIDE_DIR = new THREE.Vector3(0.31, 0.52, 0.79).normalize()

    const distTo = (list, p) => {
      let best = Infinity
      for (const { g, box } of list) {
        if (box.distanceToPoint(p) >= best) continue
        const h = g.boundsTree.closestPointToPoint(p, hitO)
        if (h && h.distance < best) best = h.distance
      }
      return best
    }

    const isInside = (list, p) => {
      const hits = []
      ray.origin.copy(p)
      ray.direction.copy(INSIDE_DIR)
      const tmp = new THREE.Vector3()
      for (const { g, box } of list) {
        if (!box.containsPoint(p) && !ray.intersectBox(box, tmp)) continue
        for (const x of g.boundsTree.raycast(ray, THREE.DoubleSide, 0, 400)) hits.push(x.distance)
      }
      hits.sort((a, b) => a - b)
      let n = 0,
        last = -1
      for (const d of hits) {
        if (last < 0 || d - last >= 0.15) n++
        last = d
      }
      return n % 2 === 1
    }

    async function loadGeos(relPath) {
      const gltf = await new GLTFLoader().loadAsync(MESHES_URL + relPath)
      const list = []
      gltf.scene.traverse((o) => {
        if (o.isMesh && o.geometry) {
          const g = o.geometry.clone().applyMatrix4(o.matrixWorld)
          g.applyMatrix4(MNI_TO_SCENE)
          if (!g.attributes.normal) g.computeVertexNormals()
          g.computeBoundingBox()
          g.boundsTree = new MeshBVH(g)
          list.push({
            name: o.name || 'unnamed',
            geo: g,
            attrs: Object.keys(g.attributes),
            verts: g.attributes.position.count,
            tris: (g.index ? g.index.count : g.attributes.position.count) / 3,
          })
        }
      })
      return list
    }

    function measure(geos, refList) {
      let totalVerts = 0
      for (const item of geos) totalVerts += item.verts
      const stride = Math.max(1, Math.ceil(totalVerts / SAMPLES))
      const NEAR = 6.0,
        AIR = 0.5
      const agg = { sampled: 0, inCortex: 0, near: 0, dural: 0, far: 0, airRaw: 0, airWall: 0, nearConvex: 0, airWallConvex: 0 }
      const v = new THREE.Vector3()
      const dv = new THREE.Vector3()
      const nIn = new THREE.Vector3()

      for (const { geo } of geos) {
        const pos = geo.attributes.position
        const nor = geo.attributes.normal
        for (let i = 0; i < pos.count; i += stride) {
          v.set(pos.getX(i), pos.getY(i), pos.getZ(i))
          agg.sampled++
          const d = distTo(refList, v)
          if (d > NEAR + 1) {
            agg.far++
            continue
          }
          if (isInside(refList, v)) {
            agg.inCortex++
            continue
          }
          if (d > NEAR) {
            agg.far++
            continue
          }
          if (anatStack) {
            dv.copy(v).sub(anatStack.grid.centre)
            const arach = anatStack.boundaryAt(dv, 'arachInner')
            if (arach != null && dv.length() > arach - 0.1) {
              agg.dural++
              continue
            }
          }
          agg.near++
          if (d > AIR) agg.airRaw++
          let wall = d
          if (nor) {
            nIn.set(-nor.getX(i), -nor.getY(i), -nor.getZ(i)).normalize()
            ray.origin.copy(v).addScaledVector(nIn, 0.01)
            ray.direction.copy(nIn)
            const h = geo.boundsTree.raycastFirst(ray, THREE.DoubleSide, 0, 2 * NEAR)
            if (h) wall = Math.max(0, d - (h.distance + 0.01))
          }
          if (wall > AIR) agg.airWall++
          if (v.y > 20) {
            agg.nearConvex++
            if (wall > AIR) agg.airWallConvex++
          }
        }
      }
      const nearOrIn = agg.near + agg.inCortex
      return {
        ...agg,
        airWallPct: agg.near ? (agg.airWall / agg.near) * 100 : 0,
        airRawPct: agg.near ? (agg.airRaw / agg.near) * 100 : 0,
        airWallConvexPct: agg.nearConvex ? (agg.airWallConvex / agg.nearConvex) * 100 : 0,
        sunkPctOfNear: nearOrIn ? (agg.inCortex / nearOrIn) * 100 : 0,
      }
    }

    const g20 = await loadGeos('gross/vessels-snapped.glb')
    const g25 = await loadGeos('gross/vessels-pial.glb')

    return {
      ag20: {
        nodes: g20.map(({ name, verts, tris, attrs }) => ({ name, verts, tris, attrs })),
        vsAtlas: measure(g20, atlasCortex),
        vsPial: measure(g20, pialList),
      },
      ag25: {
        nodes: g25.map(({ name, verts, tris, attrs }) => ({ name, verts, tris, attrs })),
        vsAtlas: measure(g25, atlasCortex),
        vsPial: measure(g25, pialList),
      },
    }
  }, SAMPLES)

  const fmt = (m) =>
    `wall>0.5mm=${m.airWallPct.toFixed(2)}% (convex=${m.airWallConvexPct.toFixed(2)}%), raw>0.5mm=${m.airRawPct.toFixed(2)}%, sunk=${m.sunkPctOfNear.toFixed(2)}% (inCortex=${m.inCortex}, near=${m.near}, dural=${m.dural}, far=${m.far})`

  console.log('\n=== INDEPENDENT THREE-MESH-BVH AUDIT ===')
  console.log('AG-20 (vessels-snapped.glb):')
  console.log('  nodes:', JSON.stringify(report.ag20.nodes))
  console.log('  vs 55 atlas gyri (audit-anatomy):', fmt(report.ag20.vsAtlas))
  console.log('  vs pial-unified.glb:             ', fmt(report.ag20.vsPial))

  console.log('\nAG-25 (vessels-pial.glb):')
  console.log('  nodes:', JSON.stringify(report.ag25.nodes))
  console.log('  vs 55 atlas gyri (audit-anatomy):', fmt(report.ag25.vsAtlas))
  console.log('  vs pial-unified.glb:             ', fmt(report.ag25.vsPial))

  const okAtlas = report.ag25.vsAtlas.airWallPct <= 5.0
  const okPial = report.ag25.vsPial.airWallPct <= 5.0
  const okNodes =
    report.ag25.nodes.some((n) => n.name === 'arteries') &&
    report.ag25.nodes.some((n) => n.name === 'veins') &&
    report.ag25.nodes.every((n) => n.attrs.includes('_pulse_phase') && n.attrs.includes('_pulse_dist'))

  console.log(`\nChecks:`)
  console.log(`  ${okAtlas ? '✓' : '✗'} wall-aware airborne vs 55 atlas gyri <= 5.0% (${report.ag25.vsAtlas.airWallPct.toFixed(2)}%)`)
  console.log(`  ${okPial ? '✓' : '✗'} wall-aware airborne vs pial-unified  <= 5.0% (${report.ag25.vsPial.airWallPct.toFixed(2)}%)`)
  console.log(`  ${okNodes ? '✓' : '✗'} arteries/veins separated + pulsation attributes loaded by GLTFLoader`)
  if (!okAtlas || !okPial || !okNodes) failed = true
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
