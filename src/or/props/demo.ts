import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import {
  createBipolarForceps,
  createCraniotome,
  createDuraForceps,
  createDuraScissors,
  createInciseFilm,
  createMayfieldClamp,
  createPerforator,
  createPlateKit,
  createRaneyApplier,
  createRaneyClip,
  createRaneyRow,
  createScalpel,
  createSterileDrape,
  createSyringe,
  createTitaniumPlate,
  createTitaniumScrew,
  createTowelClamp,
  type PropHandle,
} from './index'

export interface DemoEntry {
  key: string
  label: string
  build: () => PropHandle
  cameraDir: [number, number, number]
  /** Optional mannequin skull-dome underlay so drapes and films show translucency clearly. */
  showDomeUnderlay?: boolean
}

const ENTRIES: DemoEntry[] = [
  {
    key: 'mayfield',
    label: 'Mayfield 3-Pin Clamp',
    build: () => createMayfieldClamp({ openingMm: 170, torqueLbs: 60 }),
    cameraDir: [0.65, 0.45, 1.0],
  },
  {
    key: 'raney',
    label: 'Raney Clips + Applier',
    build: () => {
      const applier = createRaneyApplier({ openRatio: 0.4, withClip: true })
      const row = createRaneyRow(5, 17.5)
      row.group.position.set(0, -14, -36)
      applier.group.add(row.group)
      return {
        group: applier.group,
        spec: applier.spec,
        triangleCount: applier.triangleCount + row.triangleCount,
        dispose: () => {
          row.dispose()
          applier.dispose()
        },
      }
    },
    cameraDir: [0.85, 0.72, 0.65],
  },
  {
    key: 'towel-clamp',
    label: 'Backhaus Towel Clamp',
    build: () => createTowelClamp({ openRatio: 0.14 }),
    cameraDir: [0.65, 0.85, 0.5],
  },
  {
    key: 'perforator',
    label: 'Perforator 14/11 mm',
    build: () => createPerforator({ outerDiameterMm: 14, withHandpiece: true }),
    cameraDir: [0.8, 0.35, 0.9],
  },
  {
    key: 'craniotome',
    label: 'Craniotome + Footplate',
    build: () => createCraniotome({ withHandpiece: true }),
    cameraDir: [0.95, 0.32, 0.65],
  },
  {
    key: 'plate',
    label: 'Titanium Plates & Screws',
    build: () => createPlateKit(),
    cameraDir: [0.55, 0.75, 0.85],
  },
  {
    key: 'drape',
    label: 'Fenestrated Sterile Drape',
    build: () => createSterileDrape(),
    cameraDir: [0.55, 0.95, 0.78],
    showDomeUnderlay: true,
  },
  {
    key: 'film',
    label: 'Antiseptic Incise Film',
    build: () => createInciseFilm({ showIncisionGuide: true }),
    cameraDir: [0.5, 0.95, 0.75],
    showDomeUnderlay: true,
  },
]

const HAND_TOOL_ENTRIES: DemoEntry[] = [
  {
    key: 'scalpel10',
    label: 'Scalpel #3 (#10 Blade)',
    build: () => createScalpel({ blade: '10' }),
    cameraDir: [0.35, 0.2, 1.0],
  },
  {
    key: 'scalpel11',
    label: 'Scalpel #3 (#11 Blade)',
    build: () => createScalpel({ blade: '11' }),
    cameraDir: [0.35, 0.2, 1.0],
  },
  {
    key: 'syringe',
    label: '10 mL Anesthetic Syringe',
    build: () => createSyringe({ plungerRatio: 0.72 }),
    cameraDir: [0.7, 0.25, 0.9],
  },
  {
    key: 'bipolar',
    label: 'Bayonet Bipolar (200 mm)',
    build: () => createBipolarForceps({ pinchRatio: 0.35 }),
    cameraDir: [1.0, 0.25, 0.55],
  },
  {
    key: 'dura-scissors',
    label: 'Micro-Dura Scissors',
    build: () => createDuraScissors({ openRatio: 0.4 }),
    cameraDir: [0.95, 0.22, 0.65],
  },
  {
    key: 'dura-forceps',
    label: 'Gerald Dura Forceps',
    build: () => createDuraForceps({ pinchRatio: 0.3 }),
    cameraDir: [0.95, 0.22, 0.65],
  },
]

/** Builds a neutral mannequin scalp dome (R ≈ 105 mm) purely to demonstrate drape fenestration & film translucency. */
function buildMannequinDome(): { mesh: T.Mesh; dispose: () => void } {
  const geo = new T.SphereGeometry(96, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.55)
  geo.scale(0.95, 0.62, 1.1)
  const mat = new T.MeshStandardMaterial({ color: '#d7a889', roughness: 0.68, metalness: 0.0 })
  const mesh = new T.Mesh(geo, mat)
  mesh.position.set(0, 1, 0)
  mesh.receiveShadow = true
  return {
    mesh,
    dispose: () => {
      geo.dispose()
      mat.dispose()
    },
  }
}

function makeLights(scene: T.Scene) {
  scene.add(new T.AmbientLight(0xdbe4ec, 0.75))
  const key = new T.DirectionalLight(0xfff8ef, 2.0)
  key.position.set(220, 340, 260)
  key.castShadow = true
  scene.add(key)

  const fill = new T.DirectionalLight(0xbfd8f5, 0.85)
  fill.position.set(-240, 160, -180)
  scene.add(fill)

  const rim = new T.DirectionalLight(0xffffff, 0.65)
  rim.position.set(0, -180, -260)
  scene.add(rim)
}

function frameCamera(camera: T.PerspectiveCamera, controls: OrbitControls | null, obj: T.Object3D, dir: [number, number, number], pad = 1.42) {
  const box = new T.Box3().setFromObject(obj)
  const centre = box.getCenter(new T.Vector3())
  const size = box.getSize(new T.Vector3())
  const radius = Math.max(size.length() * 0.5, 1)
  const fov = (camera.fov * Math.PI) / 180
  const dist = (radius / Math.sin(fov / 2)) * pad
  const v = new T.Vector3(...dir).normalize()
  camera.position.copy(centre).addScaledVector(v, dist)
  camera.near = Math.max(0.1, dist * 0.01)
  camera.far = dist * 20
  camera.updateProjectionMatrix()
  if (controls) {
    controls.target.copy(centre)
    controls.update()
  } else {
    camera.lookAt(centre)
  }
}

export function mountDemo(container: HTMLElement) {
  const params = new URLSearchParams(window.location.search)
  const propKey = params.get('prop')
  const groupKey = params.get('group')
  const mode = propKey ? 'single' : 'grid'

  // Collect standalone specs & triangle counts for automated inspection / handoff docs
  const catalogStats = [
    createMayfieldClamp(),
    createRaneyClip(),
    createRaneyApplier({ withClip: false }),
    createTowelClamp(),
    createPerforator({ withHandpiece: false }),
    createPerforator({ withHandpiece: true }),
    createCraniotome({ withHandpiece: false }),
    createCraniotome({ withHandpiece: true }),
    createTitaniumPlate({ variant: 'dogbone', withScrews: true }),
    createTitaniumPlate({ variant: 'burr-cover', withScrews: true }),
    createTitaniumPlate({ variant: 'y-plate', withScrews: true }),
    createTitaniumScrew(),
    createSterileDrape(),
    createInciseFilm(),
    createScalpel({ blade: '10' }),
    createScalpel({ blade: '11' }),
    createSyringe(),
    createBipolarForceps(),
    createDuraScissors(),
    createDuraForceps(),
  ].map((h) => {
    const info = {
      id: h.spec.id,
      name: h.spec.name,
      triangleCount: h.triangleCount,
      dimensionsMm: h.spec.dimensionsMm,
    }
    h.dispose()
    return info
  })
  ;(window as unknown as { __propsDemo?: unknown }).__propsDemo = { catalogStats, ready: false }

  const allEntries = [...ENTRIES, ...HAND_TOOL_ENTRIES]
  if (mode === 'single') {
    const entry = allEntries.find((e) => e.key === propKey) ?? ENTRIES[0]
    renderSingle(container, entry)
  } else if (groupKey === 'hand') {
    renderGrid(container, HAND_TOOL_ENTRIES, 3, 2)
  } else {
    renderGrid(container, ENTRIES, 4, 2)
  }
  ;(window as unknown as { __propsDemo: { ready: boolean } }).__propsDemo.ready = true
}

function renderSingle(container: HTMLElement, entry: DemoEntry) {
  const w = container.clientWidth || 900
  const h = container.clientHeight || 560

  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(w, h)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  container.appendChild(renderer.domElement)

  const scene = new T.Scene()
  scene.background = new T.Color('#131922')
  const pmrem = new T.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  makeLights(scene)

  const camera = new T.PerspectiveCamera(36, w / h, 0.5, 5000)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true

  const handle = entry.build()
  scene.add(handle.group)
  if (entry.showDomeUnderlay) {
    const dome = buildMannequinDome()
    scene.add(dome.mesh)
  }

  frameCamera(camera, controls, handle.group, entry.cameraDir, 1.25)

  // HUD overlay with spec & triangle count
  const hud = document.createElement('div')
  hud.className = 'hud'
  const dims = Object.entries(handle.spec.dimensionsMm)
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${v} mm`)
    .join(' · ')
  hud.innerHTML = `<strong>${handle.spec.name.uz}</strong><span>${handle.spec.name.en}</span><small>${handle.triangleCount.toLocaleString()} tris · ${dims}</small>`
  container.appendChild(hud)

  const render = () => {
    controls.update()
    renderer.render(scene, camera)
  }
  render()

  let raf = 0
  const loop = () => {
    raf = requestAnimationFrame(loop)
    render()
  }
  loop()

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(raf)
    handle.dispose()
    envTex.dispose()
    pmrem.dispose()
    renderer.dispose()
  })
}

function renderGrid(container: HTMLElement, list: DemoEntry[] = ENTRIES, cols = 4, rows = 2) {
  container.classList.add('grid-mode')
  const w = container.clientWidth || 900
  const h = container.clientHeight || 560

  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(w, h)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.setScissorTest(true)
  container.appendChild(renderer.domElement)

  const cellW = Math.floor(w / cols)
  const cellH = Math.floor(h / rows)

  const labelsLayer = document.createElement('div')
  labelsLayer.className = 'grid-labels'
  container.appendChild(labelsLayer)

  const pmrem = new T.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

  const handles: PropHandle[] = []
  const domes: { dispose: () => void }[] = []

  const tiltKeys = new Set(['perforator', 'craniotome', 'scalpel10', 'scalpel11', 'syringe', 'bipolar', 'dura-scissors', 'dura-forceps'])

  list.forEach((entry, idx) => {
    const col = idx % cols
    const row = Math.floor(idx / cols)
    const x = col * cellW
    // WebGL Y origin is bottom-left
    const y = (rows - 1 - row) * cellH

    const scene = new T.Scene()
    scene.background = new T.Color('#131a23')
    scene.environment = envTex
    makeLights(scene)

    const handle = entry.build()
    if (tiltKeys.has(entry.key)) {
      handle.group.rotation.z = -0.35
    }
    handles.push(handle)
    scene.add(handle.group)

    if (entry.showDomeUnderlay) {
      const dome = buildMannequinDome()
      domes.push(dome)
      scene.add(dome.mesh)
    }

    const camera = new T.PerspectiveCamera(34, cellW / cellH, 0.5, 5000)
    frameCamera(camera, null, handle.group, entry.cameraDir, 1.48)

    renderer.setViewport(x, y, cellW, cellH)
    renderer.setScissor(x, y, cellW, cellH)
    renderer.render(scene, camera)

    const tag = document.createElement('div')
    tag.className = 'cell-tag'
    tag.style.left = `${x + 8}px`
    tag.style.top = `${row * cellH + 8}px`
    tag.innerHTML = `<a href="?prop=${entry.key}">${entry.label}</a><span>${handle.triangleCount.toLocaleString()} tris</span>`
    labelsLayer.appendChild(tag)
  })

  window.addEventListener('beforeunload', () => {
    for (const d of domes) d.dispose()
    for (const h of handles) h.dispose()
    envTex.dispose()
    pmrem.dispose()
    renderer.dispose()
  })
}

const rootEl = document.getElementById('app')
if (rootEl) mountDemo(rootEl)
