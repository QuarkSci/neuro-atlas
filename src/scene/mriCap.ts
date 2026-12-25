import * as T from 'three'
import { MRI_VOLUME, labelsOf, partOfLabel } from '@/data/mriVolume'
import { useMri } from '@/store/useMri'
import type { TissueCap } from './tissueCap'
import { loadLabels, loadPacked, loadScan, type MriVolumeKind } from './mriVolume'

/**
 * The cut face of the 3D model shown as an MRI: the whole-head scan on the very plane that cuts the model.
 * The scan is not bent to fit the model (another head, a few mm apart): what is painted is the scan as it is, and
 * names and the chosen area come from the atlas drawn on it.
 */
const [NX, NY, NZ] = MRI_VOLUME.size
const { origin: O, step: H } = MRI_VOLUME
/** The mask's grid: head and brain, signed distance at every second voxel. */
const [MX, MY, MZ] = MRI_VOLUME.size.map((n) => Math.ceil(n / 2))
/** A phone gets the scan at 1 mm: an eighth of the memory. */
const SMALL = Math.min(innerWidth, innerHeight) < 600
/** As the tissue faces: in front of the walls that start at the plane. */
const LIFT = 0.3

const vertexShader = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
varying vec3 vWorld;
void main() {
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
}`

const fragmentShader = /* glsl */ `
precision highp sampler3D;
#include <common>
#include <clipping_planes_pars_fragment>
uniform sampler3D scan;
uniform vec3 scanOrigin;
uniform sampler3D labels;
uniform float voxel;
uniform sampler3D mask;
uniform sampler2D chosen;
uniform vec3 origin;
uniform vec3 extent;
uniform bool head;
uniform float amount;
uniform vec2 tone;
uniform vec3 lift;
uniform sampler3D field;
uniform vec3 fieldOrigin;
uniform vec3 fieldSize;
uniform float fieldStep;
varying vec3 vWorld;

void main() {
  #include <clipping_planes_fragment>
  // The face floats a touch in front of the plane; the scan is read on the plane itself.
  vec3 at = vWorld + lift;
  vec3 mni = vec3(-at.x, at.z, at.y);
  vec3 size = vec3(textureSize(labels, 0));
  vec3 g = (mni - origin) / voxel;
  if (any(lessThan(mni, origin - 0.25)) || any(greaterThan(mni, origin + extent))) discard;
  // Signed distance to the rim, mm: the head, or the brain together with the model's own outline. Where the two brains differ the scan's fluid shows, not a hole.
  vec2 m = (texture(mask, ((mni - origin) / 1.0 + 0.5) / vec3(textureSize(mask, 0))).rg * 255.0 - 128.0) / 10.0;
  float rim = m.r;
  if (!head) {
    rim = m.g;
    vec3 f = ((mni - fieldOrigin) / fieldStep + 0.5) / fieldSize;
    if (fieldStep > 0.0 && all(greaterThan(f, vec3(0.0))) && all(lessThan(f, vec3(1.0)))) rim = max(rim, (texture(field, f).r * 255.0 - 128.0) / 50.0);
  }
  float px = max(length(fwidth(mni)) * 0.7, 0.02);
  float cover = clamp(rim / px + 0.5, 0.0, 1.0);
  if (cover * amount < 0.01) discard;

  // The chosen structure, blended between voxels so its border runs smooth.
  ivec3 c0 = ivec3(floor(g));
  vec3 t = fract(g);
  float mine = 0.0;
  for (int k = 0; k < 8; k++) {
    ivec3 o = ivec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    vec3 b = mix(1.0 - t, t, vec3(o));
    int l = int(texelFetch(labels, clamp(c0 + o, ivec3(0), ivec3(size) - 1), 0).r * 255.0 + 0.5);
    if (l > 0) mine += b.x * b.y * b.z * texelFetch(chosen, ivec2(l, mni.x < 0.0 ? 0 : 1), 0).r;
  }
  float v = texture(scan, ((mni - scanOrigin) / voxel + 0.5) / size).r;
  vec3 col = vec3(clamp((v - tone.x) / tone.y + 0.5, 0.0, 1.0));
  float line = max(fwidth(mine), 1e-4);
  col = mix(col, vec3(0.10, 0.52, 1.0), 0.28 * smoothstep(0.4, 0.6, mine));
  col = mix(col, vec3(0.25, 0.66, 1.0), (1.0 - smoothstep(1.0, 2.0, abs(mine - 0.5) / line)) * step(0.001, mine) * step(mine, 0.999));
  if (!head) {
    // The half-covered pixels of the rim turn dark: blended, the light backdrop would shine through as a halo.
    col *= mix(0.3, 1.0, cover);
    cover = 1.0;
  }
  gl_FragColor = vec4(sRGBTransferEOTF(vec4(col, 1.0)).rgb, cover * amount);
  #include <colorspace_fragment>
}`

function volume(d: Uint8Array, size: readonly number[], linear: boolean, format: T.PixelFormat = T.RedFormat) {
  const t = new T.Data3DTexture(d as Uint8Array<ArrayBuffer>, size[0], size[1], size[2])
  t.format = format
  t.type = T.UnsignedByteType
  t.minFilter = t.magFilter = linear ? T.LinearFilter : T.NearestFilter
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}

/** Every second voxel, the mean of eight (scan) or the voxel itself (labels). */
function halve(d: Uint8Array, mean: boolean) {
  const out = new Uint8Array(MX * MY * MZ)
  for (let z = 0, o = 0; z < MZ; z++)
    for (let y = 0; y < MY; y++)
      for (let x = 0; x < MX; x++, o++) {
        const at = ((2 * z * NY + 2 * y) * NX + 2 * x) | 0
        const X = 1,
          Y = NX,
          Z = NX * NY
        out[o] = mean ? (d[at] + d[at + X] + d[at + Y] + d[at + X + Y] + d[at + Z] + d[at + Z + X] + d[at + Z + Y] + d[at + Z + X + Y]) >> 3 : d[at]
      }
  return out
}

/** What the panel says about the scan now asked for. */
const say = (cut: 'loading' | 'ready' | 'failed') => useMri.getState().cut !== cut && useMri.setState({ cut })

export class MriCap {
  private scans = new Map<MriVolumeKind, T.Data3DTexture>()
  private labels: T.Data3DTexture | null = null
  private mask: T.Data3DTexture | null = null
  private rims: Uint8Array | null = null
  /** Shared by every face, so a slider moves them without rebuilding anything. */
  private amount = { value: 1 }
  private tone = { value: new T.Vector2(0.5, 1) }
  private raw: Uint8Array | null = null
  private tissue: TissueCap
  private asked = new Set<MriVolumeKind>()
  private failed = new Set<MriVolumeKind>()
  private last: MriVolumeKind | null = null
  private chosen = new T.DataTexture(new Uint8Array(256 * 2 * 4), 256, 2, T.RGBAFormat)
  private onReady: () => void

  constructor(tissue: TissueCap, onReady: () => void) {
    this.tissue = tissue
    this.onReady = onReady
    this.chosen.minFilter = this.chosen.magFilter = T.NearestFilter
  }

  /** True once this scan can be painted; the first call starts the download. */
  ready(kind: MriVolumeKind) {
    // Choosing a scan again retries a failed download; the frames in between do not.
    if (kind !== this.last && this.failed.delete(kind)) this.asked.delete(kind)
    this.last = kind
    if (this.scans.has(kind) && this.labels) {
      say('ready')
      return true
    }
    say(this.failed.has(kind) ? 'failed' : 'loading')
    if (!this.asked.has(kind)) {
      this.asked.add(kind)
      void Promise.all([loadScan(kind), loadLabels(), loadPacked('mask', MX * MY * MZ * 2)]).then(
        ([scan, labels, mask]) => {
          const size = SMALL ? [MX, MY, MZ] : MRI_VOLUME.size
          if (!this.raw) {
            const n = MX * MY * MZ
            const rims = new Uint8Array(n * 2)
            for (let i = 0; i < n; i++) {
              rims[i * 2] = mask[i]
              rims[i * 2 + 1] = mask[n + i]
            }
            this.raw = labels
            this.rims = rims
            this.mask = volume(rims, [MX, MY, MZ], true, T.RGFormat)
            this.labels = volume(SMALL ? halve(labels, false) : labels, size, false)
          }
          this.scans.set(kind, volume(SMALL ? halve(scan, true) : scan, size, true))
          this.onReady()
        },
        (err) => {
          this.failed.add(kind)
          console.warn('MRI unavailable, the cut stays as tissue', err)
          this.onReady()
        },
      )
    }
    return false
  }

  /** The tissue is shown again: the next choice of a scan counts as a new one. */
  rest() {
    this.last = null
  }

  /** The chosen parts, as the atlas drawn on the scan has them. */
  choose(ids: string[]) {
    const d = this.chosen.image.data as Uint8Array
    d.fill(0)
    for (const id of ids) {
      const f = labelsOf(id)
      for (const l of f?.labels ?? []) for (const row of [0, 1]) if (!f!.side || f!.side < 0 === (row === 0)) d[(row * 256 + l) * 4] = 255
    }
    this.chosen.needsUpdate = true
  }

  /** How much of the scan shows and how its greys are spread; true when that changed. */
  tune(amount: number, tone: { level: number; width: number }) {
    const t = this.tone.value
    if (this.amount.value === amount && t.x === tone.level && t.y === tone.width) return false
    this.amount.value = amount
    t.set(tone.level, tone.width)
    return true
  }

  face(kind: MriVolumeKind, head: boolean, plane: T.Plane, others: T.Plane[]) {
    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        scan: { value: this.scans.get(kind) },
        labels: { value: this.labels },
        chosen: { value: this.chosen },
        mask: { value: this.mask },
        origin: { value: new T.Vector3(...O) },
        // The mean of two voxels sits between them.
        scanOrigin: { value: new T.Vector3(...O).addScalar(SMALL ? H / 2 : 0) },
        extent: { value: new T.Vector3(NX - 0.5, NY - 0.5, NZ - 0.5).multiplyScalar(H) },
        voxel: { value: SMALL ? H * 2 : H },
        lift: { value: plane.normal.clone().multiplyScalar(LIFT) },
        amount: this.amount,
        tone: this.tone,
        head: { value: head },
        ...this.tissue.shape(),
      },
      side: T.DoubleSide,
      clipping: true,
      clippingPlanes: others,
      depthFunc: T.LessEqualDepth,
      // Depth a little nearer than the face: walls of the model meeting the plane edge-on would prick through it.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -400,
      // A soft rim, still drawn with the solid things: a transparent face would come last, over what stands in front of it.
      blending: T.CustomBlending,
      blendSrc: T.SrcAlphaFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.OneFactor,
      blendDstAlpha: T.OneMinusSrcAlphaFactor,
      toneMapped: false,
    })
    const mesh = new T.Mesh(new T.PlaneGeometry(520, 520), material)
    mesh.position.copy(plane.projectPoint(new T.Vector3(0, 10, -18), new T.Vector3())).addScaledVector(plane.normal, -LIFT)
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), plane.normal)
    mesh.renderOrder = 5 // after the model: a half-faded scan lets what lies behind it show, not the backdrop
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    return mesh
  }

  /** What the scan shows at a scene point: candidate part ids, [] for unnamed tissue, null where nothing is painted. */
  at(p: { x: number; y: number; z: number }, head: boolean): string[] | null {
    if (!this.raw) return null
    const v = [(-p.x - O[0]) / H, (p.z - O[1]) / H, (p.y - O[2]) / H].map(Math.round)
    if (v[0] < 0 || v[1] < 0 || v[2] < 0 || v[0] >= NX || v[1] >= NY || v[2] >= NZ) return null
    const m = v.map((n) => n >> 1)
    const rim = this.rims![(Math.min(m[2], MZ - 1) * MY * MX + Math.min(m[1], MY - 1) * MX + Math.min(m[0], MX - 1)) * 2 + (head ? 0 : 1)]
    if (rim < 128 && (head || !this.tissue.at(p, true))) return null
    const l = this.raw[(v[2] * NY + v[1]) * NX + v[0]]
    return l ? partOfLabel(l, -p.x) : []
  }

  dispose() {
    for (const t of this.scans.values()) t.dispose()
    this.labels?.dispose()
    this.mask?.dispose()
    this.chosen.dispose()
  }
}
