#!/usr/bin/env node
/**
 * Visual demo & screenshot capture for AG-25 (`vessels-pial.glb`) vs AG-20 (`vessels-snapped.glb`).
 *
 * Uses the live Vite dev server on port 3020 to import Three.js + GLTFLoader without
 * modifying any file in `src/`. Renders:
 *   1. `01-before-after-lateral.png` — Side-by-side AG-20 (sunken/broken) vs AG-25 (continuous on pial)
 *   2. `02-microscope-closeup.png`   — Surgical microscope close-up over right fronto-temporo-parietal cortex
 *   3. `03-artery-vein-pulsation.png` — Separated arteries/veins + live `_PULSE_PHASE` wave demo
 *
 * Usage:
 *   NA_URL=http://localhost:3020/ NA_GPU=1 scripts/or-lock.sh node --import ./scripts/or-preload.mjs scripts/shot-vessels-ag25.mjs
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'

const url = process.env.NA_URL ?? 'http://localhost:3020/'
const outDir = path.resolve('docs/handoff/AG-25')
fs.mkdirSync(outDir, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars'],
})

try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => console.error('[page error]', e.message))

  // Load blank page on the Vite origin so ES module imports work cleanly
  await page.goto(url, { waitUntil: 'domcontentloaded' })

  await page.evaluate(async () => {
    document.body.innerHTML = ''
    document.body.style.cssText = 'margin:0;overflow:hidden;background:#0d1117;font-family:-apple-system,BlinkMacSystemFont,sans-serif;'

    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 560
    canvas.style.cssText = 'display:block;width:900px;height:560px;'
    document.body.appendChild(canvas)

    const labelBar = document.createElement('div')
    labelBar.id = 'label-bar'
    labelBar.style.cssText =
      'position:fixed;top:0;left:0;right:0;display:flex;justify-content:space-between;padding:10px 16px;color:#e6edf3;font-size:13px;font-weight:600;pointer-events:none;text-shadow:0 1px 4px rgba(0,0,0,0.9);'
    document.body.appendChild(labelBar)

    const T = await import('/node_modules/three/build/three.module.js')
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
    const { MESHES_URL, MNI_TO_SCENE } = await import('/src/scene/loader.ts')

    const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
    renderer.setSize(900, 560, false)
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15

    const loader = new GLTFLoader()

    async function loadGroup(relPath) {
      const gltf = await loader.loadAsync(MESHES_URL + relPath)
      const grp = new T.Group()
      gltf.scene.traverse((o) => {
        if (o.isMesh && o.geometry) {
          const g = o.geometry.clone().applyMatrix4(o.matrixWorld)
          g.applyMatrix4(MNI_TO_SCENE)
          if (!g.attributes.normal) g.computeVertexNormals()
          const m = new T.Mesh(g)
          m.name = o.name
          grp.add(m)
        }
      })
      return grp
    }

    const [pialGrp, v20Grp, v25Grp] = await Promise.all([loadGroup('gross/pial-unified.glb'), loadGroup('gross/vessels-snapped.glb'), loadGroup('gross/vessels-pial.glb')])

    const pialGeo = pialGrp.children[0].geometry
    pialGeo.computeBoundingBox()
    const center = pialGeo.boundingBox.getCenter(new T.Vector3())

    const pialMat = new T.MeshPhysicalMaterial({
      color: 0xd9a89c,
      roughness: 0.42,
      metalness: 0,
      clearcoat: 0,
      sheen: 0.35,
      sheenColor: new T.Color(0xffe6e0),
    })

    const v20Mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0 })
    const artMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0 })
    const veinMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0 })

    // Pulsation wave shader material using `_pulse_phase` and `_vessel_radius`
    const pulseUniforms = { uTime: { value: 1.25 } }
    const pulseMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0,
    })
    pulseMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = pulseUniforms.uTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float _pulse_phase;\nattribute float _vessel_radius;\nuniform float uTime;\nvarying float vPulse;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float w = sin((uTime * 1.1 - _pulse_phase * 2.5) * 6.2831853);
           vPulse = pow(max(0.0, 0.5 + 0.5 * w), 3.0);
           transformed += normal * (_vessel_radius * 0.12 * vPulse);`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPulse;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(0.55, 0.08, 0.10), vec3(1.0, 0.72, 0.18), vPulse);')
    }

    function makeScene(vesselMeshes) {
      const sc = new T.Scene()
      sc.background = new T.Color(0x0d1117)
      sc.add(new T.HemisphereLight(0xfff4eb, 0x263248, 0.9))
      const key = new T.DirectionalLight(0xfffaf2, 1.8)
      key.position.set(160, 140, 120)
      sc.add(key)
      const rim = new T.DirectionalLight(0xb8d4ff, 0.75)
      rim.position.set(-140, 80, -110)
      sc.add(rim)
      sc.add(new T.Mesh(pialGeo, pialMat))
      for (const m of vesselMeshes) sc.add(m)
      return sc
    }

    const v20Mesh = new T.Mesh(v20Grp.children[0].geometry, v20Mat)
    const artMesh = new T.Mesh(v25Grp.children.find((c) => c.name === 'arteries').geometry, artMat)
    const veinMesh = new T.Mesh(v25Grp.children.find((c) => c.name === 'veins').geometry, veinMat)
    const artPulseMesh = new T.Mesh(artMesh.geometry, pulseMat)
    const veinDimMat = new T.MeshStandardMaterial({ color: 0x3b2c66, roughness: 0.3, metalness: 0 })
    const veinDimMesh = new T.Mesh(veinMesh.geometry, veinDimMat)

    const sc20 = makeScene([v20Mesh])
    const sc25 = makeScene([artMesh, veinMesh])
    const scPulse = makeScene([artPulseMesh, veinDimMesh])

    window.__renderShot = (mode) => {
      renderer.setScissorTest(false)
      renderer.clear()
      if (mode === 'compare') {
        labelBar.innerHTML = '<span>AG-20: vessels-snapped.glb (12.0% muallaq, 13.3% botgan)</span><span>AG-25: vessels-pial.glb (4.0% muallaq, uzluksiz)</span>'
        renderer.setScissorTest(true)
        const cam = new T.PerspectiveCamera(34, 450 / 560, 1, 1000)
        // Right lateral view (in scene coords, MNI +X is scene -X)
        cam.position.set(center.x - 210, center.y + 35, center.z + 25)
        cam.lookAt(center)
        renderer.setViewport(0, 0, 450, 560)
        renderer.setScissor(0, 0, 450, 560)
        renderer.render(sc20, cam)
        renderer.setViewport(450, 0, 450, 560)
        renderer.setScissor(450, 0, 450, 560)
        renderer.render(sc25, cam)
        renderer.setScissorTest(false)
      } else if (mode === 'microscope') {
        labelBar.innerHTML = "<span>AG-25 Mikroskop: o'ng peshona-chakka-tepa po'stlog'i (botmasdan, silliq ingichkalashgan)</span><span></span>"
        const cam = new T.PerspectiveCamera(28, 900 / 560, 1, 1000)
        const target = new T.Vector3(center.x - 42, center.y + 22, center.z + 18)
        cam.position.set(center.x - 132, center.y + 52, center.z + 42)
        cam.lookAt(target)
        renderer.setViewport(0, 0, 900, 560)
        renderer.render(sc25, cam)
      } else if (mode === 'pulse') {
        labelBar.innerHTML = "<span>AG-25: Arteriya (qizil) va Vena (ko'k-binafsha) alohida tugunlar</span><span>Pulsatsiya fazasi (_PULSE_PHASE / _PULSE_DIST) to'lqini</span>"
        renderer.setScissorTest(true)
        const cam = new T.PerspectiveCamera(34, 450 / 560, 1, 1000)
        cam.position.set(center.x - 155, center.y + 135, center.z + 45)
        cam.lookAt(center)
        renderer.setViewport(0, 0, 450, 560)
        renderer.setScissor(0, 0, 450, 560)
        renderer.render(sc25, cam)
        renderer.setViewport(450, 0, 450, 560)
        renderer.setScissor(450, 0, 450, 560)
        renderer.render(scPulse, cam)
        renderer.setScissorTest(false)
      }
    }
  })

  for (const [mode, file] of [
    ['compare', '01-before-after-lateral.png'],
    ['microscope', '02-microscope-closeup.png'],
    ['pulse', '03-artery-vein-pulsation.png'],
  ]) {
    await page.evaluate((m) => window.__renderShot(m), mode)
    await page.screenshot({ path: path.join(outDir, file) })
    console.log('Saved', path.join('docs/handoff/AG-25', file))
  }
} finally {
  await browser.close()
}
