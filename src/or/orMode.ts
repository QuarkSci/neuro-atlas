import * as T from 'three'
import { useAtlas } from '@/store/useAtlas'
import { activeScene } from '@/scene/sceneRef'
import type { BrainScene } from '@/scene/BrainScene'
import type { SystemId } from '@/data/types'
import { OperatingRoom, type Skin } from './room'
import { SKULL_IDS } from './scalp'
import { headIfLoaded, preloadHead } from './head/headAsset'
import { useOR, type Measure, type OrCamera } from './useOR'
import { ToolEngine } from './tools/engine'
import { EvdLink } from './evd/link'
import { TraumaScenario } from './craniotomy/scenario'
import { useEvd } from './evd/useEvd'
import { DbsLink } from './dbs/link'
import { useDbs } from './dbs/useDbs'
import { useTool } from './tools/useTool'
import { LayerStack } from './anatomy/layerStack'
import { OperativeField } from './anatomy/operativeField'
import { RealAnatomy } from './anatomy/realMeshes'
import { setWetTissue } from './anatomy/wetTissue'

/** Atlas fields the room overrides while it is on (restored exactly on the way out). */
const FORCED = { explode: 0, peel: 0, isolate: false, cutaway: false, autoRotate: false, sidebar: false } as const
const KEYS = [...Object.keys(FORCED), 'visible']

type CamView = { fullWidth: number; fullHeight: number; offsetX: number; offsetY: number; width: number; height: number }

interface Session {
  scene: BrainScene
  room: OperatingRoom
  shadows: { enabled: boolean; type: T.ShadowMapType }
  atlas: Record<string, unknown>
  cam: {
    pos: T.Vector3
    target: T.Vector3
    fov: number
    up: T.Vector3
    near: number
    far: number
    min: number
    max: number
    polar: [number, number]
    view: CamView | null
  }
  envIntensity: number
  measureGroup: T.Group
  tools: ToolEngine
  evd: EvdLink
  dbs: DbsLink
  anatomy: LayerStack | null
  field: OperativeField | null
  /** The trauma craniotomy as an operation of its own (RL-D2); lives while that procedure is planned. */
  trauma: TraumaScenario | null
  real: RealAnatomy | null
  unsub: (() => void)[]
}

let session: Session | null = null
export const orActive = () => !!session
/** The live instrument engine (panel buttons, dev checks). */
export const activeTools = () => session?.tools ?? null
/** The live room (dev checks and the panel's readouts). */
/** The live EVD link (session, panel). */
export const activeEvd = () => session?.evd ?? null
export const activeDbs = () => session?.dbs ?? null
export const activeRoom = () => session?.room ?? null
/** The membrane layers (dura, arachnoid, CSF) of the live session and the operative field (RL-D1: the local, layered opening). */
export const activeAnatomy = () => session?.anatomy ?? null
export const activeField = () => session?.field ?? null
export const activeTrauma = () => session?.trauma ?? null
/** The realistic pial surface and vessels (A-1, A-4) of the live session. */
export const activeReal = () => session?.real ?? null

/** Eye and target of a camera preset, in scene mm. */
export function presetPose(room: OperatingRoom, preset: Exclude<OrCamera, 'free'>) {
  // Once an operation is planned both views look at its field.
  const fp = session?.field?.active && !session.field.study ? session.field.pose(preset) : null
  if (fp) return fp
  const hcScene = room.scalp.centre
  if (preset === 'surgeon') {
    const hc = room.toRoom(hcScene)
    return { pos: room.toScene(hc.clone().add(new T.Vector3(330, 400, -420))), target: hcScene.clone(), fov: 40 }
  }
  // Microscope: above the right frontal convexity (the Kocher region), looking straight down its normal.
  const site = room.scalp.surfaceAt(new T.Vector3(0.28, 0.88, 0.38))
  const normal = site.clone().sub(hcScene).normalize()
  return { pos: site.clone().addScaledVector(normal, 420), target: site, fov: 9 }
}

export function enterOR(): boolean {
  const scene = activeScene()
  if (!scene || session) return false
  const atlas = useAtlas.getState()
  if (atlas.mode === 'learn' || atlas.mode === 'corridor' || atlas.mode === 'stroke' || atlas.sectionId) return false
  const meshes = SKULL_IDS.map((id) => scene.partMesh(id)).filter((m): m is NonNullable<typeof m> => !!m)
  if (meshes.length < 8) return false

  const room = new OperatingRoom(
    meshes.map((m) => m.geometry),
    headIfLoaded(),
  )
  // The skin shadows need the renderer's shadow map; restored on exit.
  const shadows = { enabled: scene.renderer.shadowMap.enabled, type: scene.renderer.shadowMap.type }
  scene.renderer.shadowMap.enabled = true
  scene.renderer.shadowMap.type = T.PCFShadowMap
  const saved: Record<string, unknown> = {}
  for (const k of KEYS) saved[k] = (atlas as unknown as Record<string, unknown>)[k]
  const cam = scene.camera
  const c = scene.controls
  const s: Session = {
    scene,
    room,
    shadows,
    atlas: saved,
    cam: {
      pos: cam.position.clone(),
      target: c.target.clone(),
      fov: cam.fov,
      up: cam.up.clone(),
      near: cam.near,
      far: cam.far,
      min: c.minDistance,
      max: c.maxDistance,
      polar: [c.minPolarAngle, c.maxPolarAngle],
      view: cam.view ? { ...cam.view } : null,
    },
    envIntensity: scene.scene.environmentIntensity,
    measureGroup: new T.Group(),
    tools: undefined as unknown as ToolEngine,
    evd: undefined as unknown as EvdLink,
    dbs: undefined as unknown as DbsLink,
    anatomy: null,
    field: null,
    trauma: null,
    real: null,
    unsub: [],
  }
  s.tools = new ToolEngine(scene, room)
  s.evd = new EvdLink(scene, s.tools)
  s.dbs = new DbsLink(scene)
  try {
    s.anatomy = new LayerStack(scene)
  } catch (e) {
    console.warn('[anatomy] layers unavailable:', (e as Error).message)
  }
  s.real = new RealAnatomy(scene)
  try {
    const targets = scene.toolTargets().filter((t) => t.geometry.boundsTree)
    const skullIds = SKULL_IDS.filter((id) => /frontal|parietal|temporal|occipital|sphenoid/.test(id))
    s.field = new OperativeField({
      scene,
      room,
      stack: s.anatomy,
      skullMeshes: meshes,
      skullGeos: targets.filter((t) => skullIds.includes(t.id)).map((t) => t.geometry),
      cortexGeos: targets.filter((t) => t.system === 'telencephalon').map((t) => t.geometry),
      areasWhere: (test) => s.real?.areasWhere(test) ?? {},
      realVessels: () => s.real?.vessels ?? null,
      realMeshes: () => [s.real?.pial, s.real?.vessels].filter((m): m is T.Mesh => !!m),
    })
    // A live step (drilling, an animated step) comes here every frame: the atlas store is written only when the skull has to appear or go.
    let skull: boolean | null = null
    s.field.onChange = () => {
      const need = !!s.field?.skullNeeded
      if (need !== skull) showLayers(useOR.getState().skin)
      skull = need
      if (s.trauma?.busy || s.trauma?.working) return
      useOR.setState({ fieldRev: useOR.getState().fieldRev + 1 })
    }
    s.field.onPlan = (id) => {
      s.trauma?.dispose()
      s.trauma = id === 'trauma' ? new TraumaScenario(scene, s.field!, s.tools.hands) : null
    }
    s.evd.onIncisionStep = (at) => {
      s.field?.plan('kocher', at)
      applyCamera(useOR.getState().camera, true)
    }
  } catch (e) {
    console.warn('[anatomy] operative field unavailable:', (e as Error).message)
  }
  // Realistic stand-ins (A-1 pial surface, A-3 pia, A-4 vessels): loaded after the room opens, the atlas meshes show until then.
  scene.scene.add(s.real.group)
  s.real.ready.then(() => {
    if (session === s && s.real?.piaGeometry) s.anatomy?.attachPia(s.real.piaGeometry)
  })
  session = s

  useAtlas.setState({ ...FORCED })
  scene.scene.add(room.group, room.lights, room.scalpMesh, s.measureGroup)
  if (s.anatomy) scene.scene.add(s.anatomy.group)
  if (s.field) scene.scene.add(s.field.group)
  scene.setOrMode(true)
  scene.setUp(room.up)
  // The head is turned for some operations: the view keeps the floor below, the surgeon stands on it.
  room.onTurn = () => {
    scene.setUp(room.up)
    s.field?.showNeck()
    s.tools.hands?.reseat()
    scene.redraw()
  }
  cam.clearViewOffset()
  c.minDistance = 40
  c.maxDistance = 2200
  c.minPolarAngle = Math.PI * 0.02
  c.maxPolarAngle = Math.PI * 0.98
  scene.scene.environmentIntensity = room.envIntensity

  const o = useOR.getState()
  room.setSkin(o.skin)
  s.anatomy?.setSkin(o.skin)
  showLayers(o.skin)
  room.setLamp(o.lamp)
  room.setTheme(atlas.theme)
  scene.scene.environmentIntensity = room.envIntensity
  useOR.setState({ on: true, view: 'surgery', measures: [], pending: null })
  applyCamera(useOR.getState().camera, false)

  s.unsub.push(
    useOR.subscribe((st, prev) => {
      if (!session) return
      if (st.skin !== prev.skin) {
        room.setSkin(st.skin)
        s.field?.showNeck()
        s.anatomy?.setSkin(st.skin)
        showLayers(st.skin)
      }
      if (st.view !== prev.view) setView(st.view)
      if (st.lamp !== prev.lamp) room.setLamp(st.lamp)
      if (st.camera !== prev.camera) applyCamera(st.camera, true)
      if (st.measure !== prev.measure && !st.measure) useOR.setState({ pending: null })
      if (st.measure && !prev.measure) useTool.setState({ tool: 'off' })
      if (st.measures !== prev.measures || st.pending !== prev.pending) drawMeasures()
      scene.scene.environmentIntensity = room.envIntensity
      scene.redraw()
    }),
    useAtlas.subscribe((st, prev) => {
      if (st.theme !== prev.theme) {
        room.setTheme(st.theme)
        scene.scene.environmentIntensity = room.envIntensity
        scene.redraw()
      }
      // The room needs the plain assembled head: anything that rearranges it ends the visit instead of fighting it.
      if (st.mode === 'learn' || st.sectionId) exitOR()
    }),
  )
  s.unsub.push(
    useTool.subscribe((st, prev) => {
      if (!session || st.tool === prev.tool) return
      s.tools.refreshTargets()
      s.tools.setTool(st.tool)
      if (st.tool !== 'off') useOR.setState({ measure: false, pending: null })
    }),
  )
  scene.tapOverride = (x, y) => {
    if (s.evd.tap(x, y, room.scalpMesh)) return true
    if (s.dbs.tap(x, y, room.scalpMesh)) return true
    if (useTool.getState().tool !== 'off') return s.tools.tap()
    if (!useOR.getState().measure) return false
    const hit = scene.pickPoint(x, y, [room.scalpMesh])
    if (hit) addPoint(hit.point.toArray() as [number, number, number])
    return true
  }
  scene.redraw()
  return true
}

export function exitOR() {
  const s = session
  if (!s) return
  session = null
  for (const u of s.unsub) u()
  const { scene, cam: k } = s
  scene.tapOverride = null
  s.evd.dispose()
  s.dbs.dispose()
  s.field?.dispose()
  s.real?.dispose()
  s.anatomy?.dispose()
  s.tools.dispose()
  useTool.setState({ tool: 'off', lock: false, depth: 0 })
  s.measureGroup.removeFromParent()
  disposeGroup(s.measureGroup)
  s.room.dispose()
  scene.renderer.shadowMap.enabled = s.shadows.enabled
  scene.renderer.shadowMap.type = s.shadows.type
  scene.setOrMode(false, { explode: (s.atlas.explode as number) ?? 0, peel: (s.atlas.peel as number) ?? 0 })
  scene.setUp(k.up)
  const camera = scene.camera
  camera.near = k.near
  camera.far = k.far
  if (k.view) camera.setViewOffset(k.view.fullWidth, k.view.fullHeight, k.view.offsetX, k.view.offsetY, k.view.width, k.view.height)
  scene.controls.minDistance = k.min
  scene.controls.maxDistance = k.max
  scene.controls.minPolarAngle = k.polar[0]
  scene.controls.maxPolarAngle = k.polar[1]
  scene.scene.environmentIntensity = s.envIntensity
  scene.flyCamera(k.pos, k.target, { fov: k.fov, animate: false })
  useAtlas.setState(s.atlas)
  useEvd.setState({ open: false })
  useDbs.setState({ open: false })
  useOR.setState({ on: false, measure: false, measures: [], pending: null })
  scene.redraw()
}

/** The skull is an atlas system (hidden by default): shown under a ghost scalp and for the bone layer, hidden for the brain layer. */
function showLayers(skin: Skin) {
  const s = session
  if (!s) return
  const base = (s.atlas.visible as SystemId[]) ?? []
  // The room has a real cortex with its own sulci; the atlas's drawn ones would show through it.
  const rest = base.filter((id) => id !== 'skull' && id !== 'sulci')
  // An open scalp wound shows the outer table under it, whatever the skin layer says.
  useAtlas.setState({ visible: skin === 'ghost' || skin === 'bone' || s.field?.skullNeeded ? [...rest, 'skull'] : rest })
}

/** Surgery: the skin stays on and the field works locally. Study: the field steps aside and the global layer buttons act. */
function setView(view: 'surgery' | 'study') {
  const s = session
  if (!s) return
  s.field?.setStudy(view === 'study')
  if (view === 'surgery' && useOR.getState().skin !== 'on') useOR.setState({ skin: 'on' })
  showLayers(useOR.getState().skin)
}

export const toggleOR = () => (session ? (exitOR(), true) : enterOR())

// The patient's head is fetched early, so it is there when the operating room is opened (the room opens synchronously).
if (typeof window !== 'undefined') setTimeout(() => void preloadHead(), 1500)

export function applyCamera(preset: OrCamera, animate: boolean) {
  const s = session
  if (!s || preset === 'free') return
  const p = presetPose(s.room, preset)
  s.scene.flyCamera(p.pos, p.target, { fov: p.fov, animate })
}

// ── Ruler ────────────────────────────────────────────────────────────

let seq = 0
function addPoint(p: [number, number, number]) {
  const st = useOR.getState()
  if (!st.pending) {
    useOR.setState({ pending: p })
    return
  }
  const mm = new T.Vector3(...st.pending).distanceTo(new T.Vector3(...p))
  const m: Measure = { id: ++seq, a: st.pending, b: p, mm }
  useOR.setState({ measures: [...st.measures, m], pending: null })
}

/** Atlas scene mm → MNI mm (scene = (−x, z, y)). */
export const sceneToMni = (p: [number, number, number]): [number, number, number] => [-p[0], p[2], p[1]]

function labelSprite(text: string) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(20,24,30,0.82)'
  g.beginPath()
  g.roundRect(4, 8, 248, 48, 24)
  g.fill()
  g.font = '600 30px -apple-system, system-ui, sans-serif'
  g.fillStyle = '#ffd24d'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 128, 33)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }))
  sp.scale.set(0.16, 0.04, 1)
  sp.renderOrder = 20
  sp.raycast = () => {}
  return sp
}

function disposeGroup(g: T.Group) {
  for (const o of [...g.children]) {
    g.remove(o)
    const m = o as T.Mesh
    m.geometry?.dispose?.()
    const mat = m.material as T.Material & { map?: T.Texture }
    mat?.map?.dispose?.()
    mat?.dispose?.()
  }
}

function drawMeasures() {
  const s = session
  if (!s) return
  disposeGroup(s.measureGroup)
  const { measures, pending } = useOR.getState()
  const pts: number[] = []
  for (const m of measures) pts.push(...m.a, ...m.b)
  if (pending) pts.push(...pending)
  if (pts.length) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    const pm = new T.Points(g, new T.PointsMaterial({ color: 0xffc233, size: 11, sizeAttenuation: false, depthTest: false, transparent: true }))
    pm.renderOrder = 19
    pm.raycast = () => {}
    s.measureGroup.add(pm)
  }
  for (const m of measures) {
    const g = new T.BufferGeometry().setFromPoints([new T.Vector3(...m.a), new T.Vector3(...m.b)])
    const line = new T.Line(g, new T.LineBasicMaterial({ color: 0xffc233, depthTest: false, transparent: true }))
    line.renderOrder = 18
    line.raycast = () => {}
    s.measureGroup.add(line)
    const sp = labelSprite(`${m.mm.toFixed(1)} mm`)
    sp.position.copy(new T.Vector3(...m.a).lerp(new T.Vector3(...m.b), 0.5))
    s.measureGroup.add(sp)
  }
}

/** CSV of the measurements: scene-independent MNI endpoints and the distance. */
export function measuresCsv(measures: Measure[]) {
  const rows = ['n,ax_mni,ay_mni,az_mni,bx_mni,by_mni,bz_mni,distance_mm']
  measures.forEach((m, i) => rows.push([i + 1, ...sceneToMni(m.a), ...sceneToMni(m.b), m.mm].map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)).join(',')))
  return rows.join('\n')
}

if (import.meta.env.DEV)
  (window as unknown as { __orMode: unknown }).__orMode = {
    preloadHead,
    enterOR,
    exitOR,
    toggleOR,
    applyCamera,
    activeRoom,
    tools: () => session?.tools,
    evd: () => session?.evd,
    dbs: () => session?.dbs,
    anatomy: () => session?.anatomy,
    field: () => session?.field,
    trauma: () => session?.trauma,
    real: () => session?.real,
    wet: (on: boolean) => (setWetTissue(on), activeScene()?.redraw()),
  }
