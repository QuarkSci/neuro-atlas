import * as T from 'three'
import { ARTERIES, fedParts, loadTree, place, strokeTree, type ArteryId, type Clot, type StrokeSide, type StrokeTree, type StrokeView } from '@/data/stroke'
import { mniToScene } from '@/or/types'
import { useAtlas } from '@/store/useAtlas'
import { useStroke } from '@/store/useStroke'
import { useMri } from '@/store/useMri'
import { lookAt } from '@/data/strokeMri'
import { loadFed, lostOnScan } from './mriPlan'
import { lesionOf } from './mriStroke'
import type { SystemId } from '@/data/types'
import type { BrainScene } from './BrainScene'

const LOST = new T.Color('#4b3f86')
const EDGE = new T.Color('#cbbcff')
const TISSUE: SystemId[] = ['telencephalon', 'diencephalon', 'brainstem', 'cerebellum']
/** Veins, nerves and covers would hide the artery; seen from the back or from below, the cerebellum would lie under the cerebrum. */
const HIDDEN: SystemId[] = ['veins', 'cranial-nerves', 'meninges', 'skull']
const LOW: SystemId[] = ['telencephalon', 'diencephalon', 'sulci', 'basal-ganglia', 'white-matter', 'ventricles', 'arteries']
/** What is drawn in place of the hidden arteries, to show where the chosen one comes from. */
const UPSTREAM = /basilar|vertebral|cerebellar|pontine|communicating-part-of/

const vertexShader = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
uniform float solid;
varying vec3 vWorld;
void main() {
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  // A surface asks the tissue 1 mm under it: right on it, touching neighbours (cerebellum, occipital lobe) mix.
  vWorld = (modelMatrix * vec4(position - normal * (1.0 - solid), 1.0)).xyz;
}`
const fragmentShader = /* glsl */ `
precision highp sampler3D;
#include <common>
#include <clipping_planes_pars_fragment>
uniform sampler3D feeders;
uniform vec3 origin, size, lost, edge;
uniform float voxel, strength, solid;
uniform vec2 range;
varying vec3 vWorld;
float fed(ivec3 c) {
  if (any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, ivec3(size)))) return 0.0;
  vec2 v = floor(texelFetch(feeders, c, 0).rg * 255.0 + 0.5);
  // Bit 15: just outside the tissue, there for the surface only.
  float skin = step(128.0, v.y);
  float n = (v.x + 256.0 * (v.y - 128.0 * skin)) * (1.0 - skin * solid);
  return step(range.x, n) * step(n, range.y);
}
void main() {
  #include <clipping_planes_fragment>
  vec3 g = (vec3(-vWorld.x, vWorld.z, vWorld.y) - origin) / voxel;
  ivec3 c0 = ivec3(floor(g));
  vec3 t = fract(g);
  float s = 0.0;
  for (int k = 0; k < 8; k++) {
    ivec3 o = ivec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    vec3 b = mix(1.0 - t, t, vec3(o));
    s += b.x * b.y * b.z * fed(c0 + o);
  }
  float w = max(fwidth(s), 0.04);
  float inside = smoothstep(0.5 - w, 0.5 + w, s);
  if (inside < 0.01) discard;
  gl_FragColor = vec4(mix(edge, lost, smoothstep(0.5, 0.95, s)), inside * strength);
  #include <colorspace_fragment>
}`

const vesselVertex = /* glsl */ `
attribute float slice;
varying float vSlice;
varying vec3 vN, vWorld;
void main() {
  vSlice = slice;
  vN = normalize(normalMatrix * normal);
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const vesselFragment = /* glsl */ `
uniform vec2 range;
uniform float strength;
uniform vec4 front;
uniform vec4 cuts[3];
varying float vSlice;
varying vec3 vN, vWorld;
void main() {
  // In front of the cut only the nearest vessels stay.
  if (dot(vWorld, front.xyz) + front.w < -11.0) discard;
  // The planes of the cutaway panel take the vessels with them.
  for (int k = 0; k < 3; k++) if (dot(vWorld, cuts[k].xyz) + cuts[k].w < 0.0) discard;
  float off = step(range.x, vSlice) * step(vSlice, range.y);
  float light = 0.55 + 0.45 * max(0.0, normalize(vN).z);
  gl_FragColor = vec4(mix(vec3(0.72, 0.045, 0.035), vec3(0.035, 0.03, 0.075), off) * light, strength);
  #include <colorspace_fragment>
}`

let volume: Promise<T.Data3DTexture> | null = null
function feeders(tree: StrokeTree) {
  return (volume ??= (async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}stroke/fed.bin.gz`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    let d = new Uint8Array(await res.arrayBuffer())
    // Some hosts already undo the gzip on the way.
    if (d[0] === 0x1f && d[1] === 0x8b) d = new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    const [x, y, z] = tree.size
    const n = x * y * z
    if (d.length !== n * 2) throw new Error(`unexpected size ${d.length}`)
    const rg = new Uint8Array(n * 2)
    for (let i = 0; i < n; i++) {
      rg[i * 2] = d[i]
      rg[i * 2 + 1] = d[n + i]
    }
    const t = new T.Data3DTexture(rg, x, y, z)
    t.format = T.RGFormat
    t.type = T.UnsignedByteType
    t.minFilter = t.magFilter = T.NearestFilter
    t.unpackAlignment = 1
    t.needsUpdate = true
    return t
  })())
}

/** Everything drawn over the atlas for a stroke: the lost tissue, the artery with its dead part, the clot. */
class StrokeDrawing {
  readonly group = new T.Group()
  private range = { value: new T.Vector2() }
  private front = { value: new T.Vector4(0, 0, 0, 1) }
  private cuts = { value: [0, 1, 2].map(() => new T.Vector4(0, 0, 0, 1)) }
  private ghosts: T.Mesh[] = []
  private panes: { m: T.Mesh; plane: T.Plane }[]
  private bare = false
  private own: { dispose(): void }[] = []
  private face: T.Mesh
  private clot = new T.Group()

  /** Arteries that only stand in for the hidden ones. */
  private context: T.Mesh[] = []
  private overlays: { mesh: T.Mesh; system: string }[] = []

  constructor(scene: BrainScene, tex: T.Data3DTexture, tree: StrokeTree, whole: Clot & { low: boolean }) {
    const tissue = (strength: number, solid: 0 | 1, extra: T.ShaderMaterialParameters) => {
      const m = new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          feeders: { value: tex },
          origin: { value: new T.Vector3(...tree.origin) },
          size: { value: new T.Vector3(...tree.size) },
          voxel: { value: tree.step },
          lost: { value: LOST },
          edge: { value: EDGE },
          strength: { value: strength },
          solid: { value: solid },
          range: this.range,
        },
        blending: T.CustomBlending,
        depthWrite: false,
        toneMapped: false,
        ...extra,
      })
      this.own.push(m)
      return m
    }
    const over = tissue(0.74, 0, { transparent: true, clipping: true, clippingPlanes: scene.sectionPlanes, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
    const targets = scene.toolTargets()
    const fed = new Set(fedParts(whole))
    for (const p of targets) {
      if (!fed.has(p.id) || !TISSUE.includes(p.system)) continue
      const m = new T.Mesh(p.geometry, over)
      m.renderOrder = 5
      this.overlays.push({ mesh: m, system: p.system })
      this.group.add(m)
    }
    const quad = new T.PlaneGeometry(300, 300)
    this.own.push(quad)
    // Drawn right after the cut face (tissueCap: order -11, 0.3 mm in front of the plane).
    this.face = new T.Mesh(quad, tissue(0.7, 1, { side: T.DoubleSide }))
    this.face.renderOrder = -10
    this.face.frustumCulled = false
    this.group.add(this.face)
    // The same on the planes of the cutaway panel, each clipped by the other two.
    this.panes = [0, 1, 2].map((k) => {
      const plane = scene.sectionPlanes[k]
      const others = scene.sectionPlanes.filter((_, j) => j < 3 && j !== k)
      const m = new T.Mesh(
        quad,
        tissue(0.7, 1, { side: T.DoubleSide, clipping: true, clippingPlanes: others, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -400 }),
      )
      m.renderOrder = -10
      m.frustumCulled = false
      this.group.add(m)
      return { m, plane }
    })

    const vessel = (strength: number, depthTest: boolean) => {
      const m = new T.ShaderMaterial({
        vertexShader: vesselVertex,
        fragmentShader: vesselFragment,
        uniforms: { range: this.range, front: this.front, cuts: this.cuts, strength: { value: strength } },
        transparent: true,
        depthTest,
        depthWrite: depthTest,
        toneMapped: false,
      })
      this.own.push(m)
      return m
    }
    const solid = vessel(1, true),
      ghost = vessel(0.42, false)
    const v = new T.Vector3()
    const posterior = tree.pieces.flatMap((id, k) => (UPSTREAM.test(id) ? [k] : []))
    const own = new Map<number, { n: number; at: T.Vector3 }[]>()
    for (let n = 1; n <= tree.slices.length; n++) {
      const x = tree.slices[n - 1]
      const fedHere = n >= whole.first && n <= whole.last
      if (!fedHere && !(whole.low && posterior.includes(x.piece))) continue
      let list = own.get(x.piece)
      if (!list) own.set(x.piece, (list = []))
      list.push({ n, at: new T.Vector3(...mniToScene(x.mni)) })
    }
    // Arteries the source model has twice are both on screen: both must show where the blood stops.
    const drawn = [...own].flatMap(([k, near]) => [tree.pieces[k], ...Object.keys(tree.twins).filter((t) => tree.twins[t] === tree.pieces[k])].map((id) => ({ id, k, near })))
    for (const { id, k, near } of drawn) {
      const src = targets.find((p) => p.id === id)?.geometry
      if (!src) continue
      const pos = src.getAttribute('position')
      const slice = new Float32Array(pos.count)
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i)
        let best = Infinity
        for (const s of near) {
          const d = v.distanceToSquared(s.at)
          if (d < best) {
            best = d
            slice[i] = s.n
          }
        }
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', pos)
      g.setAttribute('normal', src.getAttribute('normal'))
      g.setAttribute('slice', new T.BufferAttribute(slice, 1))
      if (src.index) g.setIndex(src.index)
      this.own.push(g)
      const a = new T.Mesh(g, ghost),
        b = new T.Mesh(g, solid)
      // The scene moves its planes a frame after the store, so they are read as the vessel is drawn.
      a.onBeforeRender = b.onBeforeRender = () => this.cuts.value.forEach((c, k) => c.set(...scene.sectionPlanes[k].normal.toArray(), scene.sectionPlanes[k].constant))
      a.renderOrder = 30
      b.renderOrder = 31
      if (own.has(k) && near.some((x) => x.n >= whole.first && x.n <= whole.last)) {
        this.ghosts.push(a)
        this.group.add(a)
      } else this.context.push(b)
      this.group.add(b)
    }
    const ball = new T.SphereGeometry(1, 32, 20)
    const flat = (c: string, side: T.Side) => new T.MeshBasicMaterial({ color: c, side, depthTest: false, transparent: true, toneMapped: false })
    const rim = flat('#ffffff', T.FrontSide),
      core = flat('#e0a100', T.FrontSide)
    this.own.push(ball, rim, core)
    const r = new T.Mesh(ball, rim),
      c = new T.Mesh(ball, core)
    r.renderOrder = 42
    c.renderOrder = 43
    c.scale.setScalar(0.74)
    this.clot.add(r, c)
    this.group.add(this.clot)
  }

  /** `scanned`: the cutaway shows the MRI, which has the infarct and its border in it; nothing is laid over that picture. */
  update(at: Clot, plane: T.Plane | null, hidden: SystemId[], scanned: boolean) {
    this.range.value.set(at.first, at.last)
    this.face.visible = !!plane
    for (const g of this.ghosts) g.visible = !scanned
    this.bare = scanned
    if (plane) {
      this.front.value.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
      this.face.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), plane.normal)
      this.face.position.copy(plane.normal).multiplyScalar(-plane.constant - 0.34)
    } else this.front.value.set(0, 0, 0, 1)
    for (const o of this.overlays) o.mesh.visible = !hidden.includes(o.system as SystemId)
    for (const m of this.context) m.visible = hidden.includes('arteries')
    this.clot.position.set(...mniToScene(at.mni))
    this.clot.visible = !scanned
    this.clot.scale.setScalar(Math.max(2.3, at.r * 1.7))
  }

  /** The scene moves its planes after the store has changed; scene.onPlanes calls this. */
  follow() {
    for (const { m, plane } of this.panes) {
      m.visible = !this.bare && plane.constant < 1e4
      if (!m.visible) continue
      m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), plane.normal)
      m.position.copy(plane.normal).multiplyScalar(-plane.constant - 0.34)
    }
  }

  dispose() {
    for (const o of this.own) o.dispose()
  }
}

/** The whole section from below with the face up, as a scanner shows it: the patient's left on the right. */
const BELOW: Pick<StrokeView, 'dir' | 'centre' | 'size'> = { dir: [0, 0.21, -1], centre: [0, -18, 8], size: [142, 178, 10] }

const dirToScene = (d: readonly [number, number, number]) => new T.Vector3(...mniToScene(d)).normalize()

/** Keeps the scene and the stroke store in step while the stroke section is open. Returns the way to undo it. */
export function linkStroke(scene: BrainScene): () => void {
  let drawing: StrokeDrawing | null = null
  let drawn = ''
  let tex: T.Data3DTexture | null = null
  let on = false
  let gone = false
  let shown = ''
  let settle = 0
  let plane: T.Plane | null = null
  /** What was on screen before, and what this section shows instead. */
  let before: SystemId[] | null = null
  let mine: SystemId[] | null = null

  /** The territories on the MRI, once the cutaway panel is open. */
  let fed: Uint8Array | null = null
  let panel = false
  let aimed = ''
  let artery = useStroke.getState().artery
  let lesion: { key: string; is: ReturnType<typeof lesionOf> } | null = null

  /** The cutaway panel over a stroke: its planes pass through the middle of the infarct, seen from below as on a scanner. */
  const openPanel = () => {
    useStroke.getState().setView('surface')
    const a = useAtlas.getState()
    for (const k of ['sagittal', 'coronal', 'axial'] as const) a.setClipAxis(k, { enabled: k === 'axial', flip: k === 'coronal' })
    if (!fed)
      loadFed().then(
        (d) => {
          fed = d
          if (!gone) sync()
        },
        () => {}, // the scan itself is asked for from the same place and says so
      )
  }
  const viewOf = (artery: ArteryId, side: StrokeSide, view: 'surface' | 'cut', part: string | null): StrokeView => {
    const v = ARTERIES[artery][view](side === 'left' ? -1 : 1)
    if (view === 'surface' || !part || !v.cut) return v
    // A chosen structure is cut through its middle.
    const g = scene.partMesh(part)?.geometry as T.BufferGeometry | undefined
    if (!g) return v
    if (!g.boundingBox) g.computeBoundingBox()
    const c = g.boundingBox!.getCenter(new T.Vector3())
    const at = [-c.x, c.z, c.y][v.cut.axis]
    const centre = [...v.centre] as StrokeView['centre']
    centre[v.cut.axis] = at
    return { ...v, cut: { ...v.cut, at }, centre }
  }
  const restore = () => {
    // Only if the user has not chosen something else meanwhile.
    if (before && useAtlas.getState().visible === mine) useAtlas.setState({ visible: before })
    before = mine = null
  }
  const clear = () => {
    scene.onPlanes = null
    if (drawing) scene.scene.remove(drawing.group)
    drawing?.dispose()
    drawing = null
    drawn = ''
  }
  const leave = () => {
    clearTimeout(settle)
    restore()
    clear()
    scene.setInfarct(null)
    panel = false
    aimed = ''
    shown = ''
    plane = null
  }
  const load = () =>
    loadTree()
      .then(feeders)
      .then(
        (t) => {
          if (gone) return
          tex = t
          if (on) useStroke.setState({ status: 'ready' })
        },
        () => {
          volume = null
          if (on) useStroke.setState({ status: 'failed' })
        },
      )
  const sync = () => {
    const open = useAtlas.getState().mode === 'stroke'
    if (open !== on) {
      on = open
      if (!on) {
        leave()
        scene.setCorridor(false, null)
        useStroke.setState({ part: null })
        return
      }
      void scene.tissueState
      before = useAtlas.getState().visible
      void load()
    }
    if (!on) return
    const { cutaway, cutFace } = useAtlas.getState()
    if (cutaway !== panel) {
      panel = cutaway
      aimed = ''
      if (panel) openPanel()
    }
    const s = useStroke.getState()
    // One cut at a time: the card's own takes the panel's place when asked for. An artery that merely opens with it does not.
    const other = s.artery !== artery
    artery = s.artery
    if (panel && s.view === 'cut') return other ? s.setView('surface') : useAtlas.getState().setCutaway(false)
    const v = viewOf(s.artery, s.side, s.view, s.part)
    const hidden = v.low ? [...HIDDEN, ...LOW] : HIDDEN
    const key = [s.artery, s.side, s.view, v.cut?.at, panel].join()
    if (shown !== key) {
      shown = key
      plane = null
      // Some arteries are looked at with the other half taken away; the panel has its own planes for that.
      if (v.cut && !panel) {
        const n = [0, 0, 0] as [number, number, number]
        n[v.cut.axis] = v.cut.keep
        const p = [0, 0, 0] as [number, number, number]
        p[v.cut.axis] = v.cut.at
        plane = new T.Plane().setFromNormalAndCoplanarPoint(dirToScene(n), new T.Vector3(...mniToScene(p)))
      }
      // The user's own choice of systems, once made, is left alone.
      if (before && (!mine || useAtlas.getState().visible === mine)) {
        mine = before.filter((x) => !hidden.includes(x))
        useAtlas.setState({ visible: mine })
      }
      const look = panel ? BELOW : v
      const size = new T.Vector3(...mniToScene(look.size))
      size.x = Math.abs(size.x)
      const box = new T.Box3().setFromCenterAndSize(new T.Vector3(...mniToScene(look.centre)), size)
      clearTimeout(settle)
      // Once the card is in place: the model is centred in the room it leaves.
      settle = window.setTimeout(() => scene.setCorridor(true, { plane: plane ?? new T.Plane(new T.Vector3(0, 0, -1), 1e5), box, dir: dirToScene(look.dir) }), 60)
    }
    const at = place(s.artery, s.side, s.branch, s.mm)
    const tree = strokeTree()
    if (panel && fed && at) {
      const key = `${at.first}-${at.last}`
      if (lesion?.key !== key) lesion = { key, is: lesionOf(fed, at.first, at.last) }
      scene.setInfarct({ lesion: lesion.is, look: lookAt(s.hours), border: s.border })
      // Another artery or branch: the planes move to it. Moving the clot leaves them where the reader put them.
      const branch = [s.artery, s.side, s.branch].join()
      const centre = aimed !== branch && lostOnScan(fed, at.first, at.last)?.centre
      if (centre) {
        aimed = branch
        const a = useAtlas.getState()
        for (const [k, i] of [
          ['sagittal', 0],
          ['coronal', 1],
          ['axial', 2],
        ] as const)
          a.setClipAxis(k, { mm: Math.round(centre[i]) })
      }
    }
    const scanned = panel && cutFace !== 'tissue' && useMri.getState().cut === 'ready'
    if (tex && tree && at) {
      const whole = place(s.artery, s.side, s.branch, 0)!
      const want = `${s.artery}:${whole.first}`
      if (drawn !== want) {
        clear()
        drawn = want
        drawing = new StrokeDrawing(scene, tex, tree, { ...whole, low: !!ARTERIES[s.artery].surface(1).low })
        scene.scene.add(drawing.group)
        scene.onPlanes = () => drawing?.follow()
      }
      drawing!.update(at, plane, hidden, scanned)
    }
    scene.redraw()
  }
  const offs = [
    useAtlas.subscribe((s, p) => (s.mode !== p.mode || s.cutaway !== p.cutaway || s.cutFace !== p.cutFace) && sync()),
    useStroke.subscribe(sync),
    useMri.subscribe((s, p) => s.cut !== p.cut && sync()),
  ]
  sync()
  return () => {
    gone = true
    for (const off of offs) off()
    leave()
  }
}
