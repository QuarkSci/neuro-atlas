import * as T from 'three'
import { patchWetTissueMaterial } from './wetTissue'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MeshBVH } from 'three-mesh-bvh'
import type { BrainScene } from '@/scene/BrainScene'
import { MESHES_URL, MNI_TO_SCENE } from '@/scene/loader'
import { useAtlas } from '@/store/useAtlas'
import { CRANIAL_LAYER_BY_ID } from './layers'

type Geo = T.BufferGeometry & { boundsTree?: MeshBVH }

/** Pipeline outputs (gitignored, `pipeline/README.md` 6–8): AG-19 pial surface, AG-21 pia shell, RL-G1 smoothed vessel trees (AG-25). */
export const REAL_MESHES = { pial: 'gross/pial-unified.glb', pia: 'gross/meninges-pia.glb', vessels: 'gross/vessels-pial-smooth.glb' } as const
/** The AG-20 vessels, for a machine where the new trees have not been built. Half sunk in the cortex: raised by this much where it is open, mm. */
const OLD_VESSELS = { path: 'gross/vessels-snapped.glb', raise: 1.1 }

/** One GLB (all its meshes) → one geometry in scene mm (MNI → scene baked in, like the atlas loader). Null when the file is missing (meshes not built). */
export async function loadRealGeometry(path: string): Promise<Geo | null> {
  try {
    const gltf = await new GLTFLoader().loadAsync(MESHES_URL + path)
    const parts: T.BufferGeometry[] = []
    const dural: [number, number][] = []
    let n = 0
    gltf.scene.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const g = (o.geometry as T.BufferGeometry).clone().applyMatrix4(o.matrixWorld)
      const end = n + g.attributes.position.count
      if (o.name.startsWith('dural')) dural.push([n, end])
      n = end
      parts.push(g)
    })
    if (!parts.length) return null
    const geo = (parts.length > 1 ? mergeGeometries(parts) : parts[0]) as Geo | null
    if (!geo) return null
    // Vertex ranges of the vessels of the dura (they leave the brain with it).
    if (dural.length) geo.userData.dural = dural
    geo.applyMatrix4(MNI_TO_SCENE)
    if (!geo.attributes.normal) geo.computeVertexNormals()
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    geo.boundsTree = new MeshBVH(geo)
    return geo
  } catch (e) {
    console.warn(`[anatomy] ${path} unavailable:`, (e as Error).message)
    return null
  }
}

async function loadVessels(): Promise<Geo | null> {
  const g = await loadRealGeometry(REAL_MESHES.vessels)
  if (g) return g
  const old = await loadRealGeometry(OLD_VESSELS.path)
  if (old) old.userData.raise = OLD_VESSELS.raise
  return old
}

/** Atlas meshes kept for picking and the tools but not drawn: colour and depth writes off, restored exactly on dispose. */
class Stand {
  private saved: { m: T.Material; c: boolean; d: boolean }[] = []
  readonly meshes: T.Mesh[]
  /** Each atlas part has a back-face "cap" child (the section view). It draws the far wall of the part: for vessels it has to go as well. */
  private caps: boolean
  constructor(meshes: T.Mesh[], caps = false) {
    this.meshes = meshes
    this.caps = caps
  }
  hide() {
    const all = this.caps ? this.meshes.flatMap((m) => [m, ...m.children.filter((c): c is T.Mesh => (c as T.Mesh).isMesh)]) : this.meshes
    for (const mesh of all) {
      const m = mesh.material as T.Material
      this.saved.push({ m, c: m.colorWrite, d: m.depthWrite })
      m.colorWrite = false
      m.depthWrite = false
    }
  }
  /** The scene sets depthWrite again on its own (ghosting, peel): kept off every frame while standing in. */
  enforce() {
    for (const s of this.saved) {
      s.m.colorWrite = false
      s.m.depthWrite = false
    }
  }
  restore() {
    for (const s of this.saved) {
      s.m.colorWrite = s.c
      s.m.depthWrite = s.d
    }
    this.saved = []
  }
  /** The stand-ins follow the atlas: drawn while any of their meshes is, as opaque as the most opaque of them (a selection dims the others). */
  anyVisible() {
    return this.meshes.some((m) => m.visible)
  }
  opacity() {
    let o = 0
    for (const m of this.meshes) if (m.visible) o = Math.max(o, (m.material as T.Material).opacity)
    return o || 1
  }
}

/**
 * The realistic stand-ins of the operating room (docs/REALISM.md A-1, A-4): the single watertight pial surface replaces the 55 gyrus meshes on
 * screen, the cortex-snapped vessel tree replaces the 246 atlas vessels. Picking, the inspector, the tools and the audits keep the atlas
 * meshes (their ids and BVHs): those are only made invisible to colour and depth. The selected gyrus is tinted on the unified surface through
 * the per-vertex labels of AG-19 (`data/gross_pial_labels.json`).
 */
export class RealAnatomy {
  readonly group = new T.Group()
  pial: T.Mesh | null = null
  vessels: T.Mesh | null = null
  /** The AG-21 pia shell (the CSF's inner boundary, handed to `LayerStack.attachPia`). */
  piaGeometry: Geo | null = null
  readonly ready: Promise<void>
  loadMs = 0
  private gyri: Stand
  private vesselStand: Stand
  private labelIds: string[] = []
  private uSel = { value: -1 }
  private unsub: (() => void) | null = null
  private prevBefore: T.Object3D['onBeforeRender'] | null = null
  private hooked = false
  private disposed = false

  readonly scene: BrainScene

  constructor(scene: BrainScene) {
    this.scene = scene
    this.group.name = 'anatomy-real'
    const meshesOf = (sys: string[]) =>
      scene
        .toolTargets()
        .filter((t) => sys.includes(t.system))
        .map((t) => scene.partMesh(t.id))
        .filter((m): m is NonNullable<typeof m> => !!m)
    this.gyri = new Stand(meshesOf(['telencephalon']))
    this.vesselStand = new Stand(meshesOf(['arteries', 'veins']), true)
    this.ready = this.load()
  }

  private async load() {
    const t0 = performance.now()
    const [pial, pia, vessels, labels] = await Promise.all([
      loadRealGeometry(REAL_MESHES.pial),
      loadRealGeometry(REAL_MESHES.pia),
      loadVessels(),
      import('../../../data/gross_pial_labels.json').then((m) => m.default as { parts: string[]; labels: number[] }).catch(() => null),
    ])
    if (this.disposed) return
    const planes = this.scene.sectionPlanes
    if (pial && this.gyri.meshes.length) {
      const look = CRANIAL_LAYER_BY_ID.cortex.appearance
      const mat = new T.MeshPhysicalMaterial({
        color: look.colorHex,
        roughness: look.roughness,
        metalness: 0,
        clearcoat: 0,
        sheen: 0.35,
        sheenColor: new T.Color(0xffe6e0),
        clippingPlanes: planes,
      })
      if (labels && labels.labels.length === pial.attributes.position.count) {
        this.labelIds = labels.parts
        pial.setAttribute('aGyrus', new T.Float32BufferAttribute(Float32Array.from(labels.labels), 1))
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uSel = this.uSel
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float aGyrus;\nvarying float vGyrus;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGyrus = aGyrus;')
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vGyrus;\nuniform float uSel;')
            .replace(
              '#include <color_fragment>',
              '#include <color_fragment>\nif (uSel >= 0.0 && abs(vGyrus - uSel) < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.72, 0.18), 0.7);',
            )
        }
        mat.customProgramCacheKey = () => 'pial-gyrus'
      } else if (labels) console.warn('[anatomy] pial labels do not match the mesh: gyrus tint off')
      // A broader film highlight than the preset's: under one lamp the sharp one falls between the gyri and is hardly ever seen.
      patchWetTissueMaterial(mat, 'cortex', { pulseAmp: 0, wetRoughness: 0.18, microStrength: 0.12, sssStrength: 0.2 })
      this.pial = new T.Mesh(pial, mat)
      this.pial.name = 'real-pial'
      this.pial.raycast = () => {}
      this.group.add(this.pial)
      this.gyri.hide()
    }
    if (vessels && this.vesselStand.meshes.length) {
      // Arteries and veins are told apart by the vertex colours of AG-20; wet vessel walls (roughness low, no clearcoat).
      const mat = new T.MeshStandardMaterial({
        vertexColors: !!vessels.attributes.color,
        color: vessels.attributes.color ? 0xffffff : 0xa83232,
        roughness: 0.32,
        metalness: 0,
        clippingPlanes: planes,
      })
      patchWetTissueMaterial(mat, 'vessel', { pulseAmp: 0, wetRoughness: 0.1 })
      this.vessels = new T.Mesh(vessels, mat)
      this.vessels.name = 'real-vessels'
      this.vessels.raycast = () => {}
      this.group.add(this.vessels)
      this.vesselStand.hide()
    }
    this.piaGeometry = pia
    this.unsub = useAtlas.subscribe((st, prev) => st.selected !== prev.selected && this.select(st.selected))
    this.select(useAtlas.getState().selected)
    // Follow the atlas visibility every frame (the scene decides it from systems, isolation and the room's layers).
    this.prevBefore = this.scene.scene.onBeforeRender
    this.hooked = true
    this.scene.scene.onBeforeRender = (...a) => {
      this.prevBefore?.apply(this.scene.scene, a)
      this.sync()
    }
    this.loadMs = performance.now() - t0
    this.scene.redraw()
  }

  private sync() {
    this.gyri.enforce()
    this.vesselStand.enforce()
    if (this.pial) {
      this.pial.visible = this.gyri.anyVisible()
      const m = this.pial.material as T.Material
      const o = this.gyri.opacity()
      if (m.opacity !== o) {
        m.opacity = o
        m.transparent = o < 1
        m.depthWrite = o >= 1
      }
    }
    if (this.vessels) this.vessels.visible = this.vesselStand.anyVisible()
  }

  private select(ids: string[]) {
    const i = ids.length ? this.labelIds.indexOf(ids[0]) : -1
    this.uSel.value = i
    this.scene.redraw()
  }

  /** PhD: area of each gyrus on the unified pial surface (mm²), from the per-vertex labels (a face goes to its first vertex's gyrus). */
  gyrusAreas(): Record<string, number> {
    const g = this.pial?.geometry
    const lab = g?.getAttribute('aGyrus')
    if (!g || !lab) return {}
    const p = g.attributes.position,
      idx = g.getIndex()
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3()
    const out: Record<string, number> = {}
    const n = idx ? idx.count : p.count
    for (let f = 0; f < n; f += 3) {
      const i0 = idx ? idx.getX(f) : f,
        i1 = idx ? idx.getX(f + 1) : f + 1,
        i2 = idx ? idx.getX(f + 2) : f + 2
      a.fromBufferAttribute(p, i0)
      b.fromBufferAttribute(p, i1).sub(a)
      c.fromBufferAttribute(p, i2).sub(a)
      const id = this.labelIds[lab.getX(i0)]
      out[id] = (out[id] ?? 0) + b.cross(c).length() / 2
    }
    return out
  }

  /** PhD: area of each gyrus (mm²) over the faces whose centroid passes `test` — what lies under an operative window. */
  areasWhere(test: (p: T.Vector3) => boolean): Record<string, number> {
    const g = this.pial?.geometry
    const lab = g?.getAttribute('aGyrus')
    if (!g || !lab) return {}
    const p = g.attributes.position,
      idx = g.getIndex()
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3(),
      m = new T.Vector3()
    const out: Record<string, number> = {}
    const n = idx ? idx.count : p.count
    for (let f = 0; f < n; f += 3) {
      const i0 = idx ? idx.getX(f) : f,
        i1 = idx ? idx.getX(f + 1) : f + 1,
        i2 = idx ? idx.getX(f + 2) : f + 2
      a.fromBufferAttribute(p, i0)
      b.fromBufferAttribute(p, i1)
      c.fromBufferAttribute(p, i2)
      m.copy(a).add(b).add(c).divideScalar(3)
      if (!test(m)) continue
      b.sub(a)
      c.sub(a)
      const id = this.labelIds[lab.getX(i0)]
      out[id] = (out[id] ?? 0) + b.cross(c).length() / 2
    }
    return out
  }

  dispose() {
    this.disposed = true
    this.unsub?.()
    if (this.hooked && this.prevBefore) this.scene.scene.onBeforeRender = this.prevBefore
    this.gyri.restore()
    this.vesselStand.restore()
    this.group.removeFromParent()
    for (const m of [this.pial, this.vessels]) {
      if (!m) continue
      m.geometry.dispose()
      ;(m.material as T.Material).dispose()
    }
    this.piaGeometry?.dispose()
  }
}
