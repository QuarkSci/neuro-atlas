import * as T from 'three'
import { MESHES_URL } from './loader'
import meta from '@/data/tissue.json'

/**
 * The cut face of the brain itself, painted from a continuous tissue volume
 * (pipeline/tissue_volume.py) instead of from the separate meshes: no gaps
 * between structures, a cortical ribbon along every sulcus, white matter,
 * nuclei and ventricles that meet. One quad per clip plane; the fragment
 * shader reads the volume, so moving the plane costs nothing.
 *
 * Two 3D textures, both in MNI order (x fastest):
 *   field — signed distances in 0.02 mm steps: tissue edge, grey matter,
 *           sulcal line (0.01 mm), ventricle
 *   label — structure index (nearest) and how grey its grey matter looks
 */

const [NX, NY, NZ] = meta.size
const ORIGIN = new T.Vector3(...(meta.origin as [number, number, number]))
const STEP = meta.step
/** Below what the section outlines are lifted by, so those stay on top. */
const LIFT = 0.3
export const TISSUE_INDEX = new Map(meta.parts.map((id, i) => [id, i] as const).filter(([id]) => id))

async function inflate(buffer: ArrayBuffer): Promise<Uint8Array> {
  const head = new Uint8Array(buffer, 0, 2)
  // Some hosts already undo the gzip on the way (Content-Encoding).
  if (head[0] !== 0x1f || head[1] !== 0x8b) return new Uint8Array(buffer)
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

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
uniform sampler3D field;
uniform sampler3D labels;
uniform sampler2D palette;
uniform vec3 origin;
uniform vec3 size;
uniform float voxel;
uniform vec3 faceNormal;
uniform float atlas;
uniform bool allShown;
varying vec3 vWorld;

float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.1 + 7.0) + 0.15 * noise(p * 4.3 + 13.0); }

int labelAt(ivec3 c) { return int(texelFetch(labels, clamp(c, ivec3(0), ivec3(size) - 1), 0).r * 255.0 + 0.5); }
vec4 paint(int l, int row) { return texelFetch(palette, ivec2(l, row), 0); }

void main() {
  #include <clipping_planes_fragment>
  vec3 mni = vec3(-vWorld.x, vWorld.z, vWorld.y);
  vec3 g = (mni - origin) / voxel;
  vec3 uvw = (g + 0.5) / size;
  if (any(lessThan(uvw, vec3(0.0))) || any(greaterThan(uvw, vec3(1.0)))) discard;
  vec4 f = texture(field, uvw);
  float edge = (f.r * 255.0 - 128.0) / 50.0;
  float w = max(length(fwidth(vWorld)) * 0.7, 0.05);
  if (edge < 0.0) discard;
  float grey = (f.g * 255.0 - 128.0) / 50.0;
  float line = f.b * 2.55;
  float vent = (f.a * 255.0 - 128.0) / 50.0;

  // Colour and visibility of the structure here, blended between voxels so a hidden neighbour leaves a smooth edge.
  ivec3 c0 = ivec3(floor(g));
  vec3 t = fract(g);
  vec4 own = vec4(0.0), tone = vec4(0.0);
  float chosen = 0.0, tint = 0.0;
  for (int k = 0; k < 8; k++) {
    ivec3 o = ivec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    vec3 b = mix(1.0 - t, t, vec3(o));
    float weight = b.x * b.y * b.z;
    int l = labelAt(c0 + o);
    vec4 p = paint(l, 0), m = paint(l, 1);
    own += vec4(p.rgb * p.a, p.a) * weight;
    tint += paint(l, 2).r * weight;
    if (m.a > 0.25 && m.a < 0.75) tone += vec4(m.rgb, 1.0) * weight;
    if (m.a > 0.75) chosen += weight;
  }
  if (!allShown && own.a < 0.5) discard;
  own.rgb /= max(own.a, 1e-3);
  float greyness = texture(labels, uvw).g;

  float soft = 0.28 + w;
  float inGrey = smoothstep(-soft, soft, grey);
  float inVent = smoothstep(-0.15 - w, 0.15 + w, vent);

  // Fresh-tissue tones: ivory white matter with a faint grain along its fibres, grey-pink cortex, a paler band at its base.
  float coarse = fbm(mni * 0.16);
  float grain = fbm(mni * vec3(1.6, 0.9, 1.3));
  vec3 white = mix(vec3(0.80, 0.725, 0.62), vec3(0.885, 0.825, 0.735), coarse) * (0.965 + 0.07 * grain);
  vec3 cortex = mix(vec3(0.60, 0.425, 0.375), vec3(0.68, 0.505, 0.445), coarse) * (0.94 + 0.12 * grain);
  if (tone.a > 0.0) cortex = mix(cortex, tone.rgb / tone.a * (0.92 + 0.16 * grain), smoothstep(0.2, 0.7, tone.a));
  // Grey matter leans to its structure's own tissue tone; white matter stays ivory.
  if (tone.a <= 0.0) cortex = mix(cortex, own.rgb * (0.92 + 0.16 * grain), 0.75 * (1.0 - atlas));
  vec3 col = mix(white, cortex, inGrey * greyness);
  // Cut vessels of the white matter: sparse dark points.
  vec3 cell = floor(mni / 3.4);
  vec3 at = (cell + 0.2 + 0.6 * vec3(hash(cell), hash(cell + 17.0), hash(cell + 41.0))) * 3.4;
  float dotR = 0.13 + 0.17 * hash(cell + 5.0);
  col = mix(col, vec3(0.40, 0.13, 0.11), (1.0 - smoothstep(dotR, dotR + 0.12 + w, distance(mni, at))) * step(0.62, hash(cell + 71.0)) * (1.0 - inGrey) * 0.6);

  // Atlas colours: full in the grey matter, a pale tint of it in the white matter of a gyrus (tint: named tracts keep theirs), with the tissue still readable underneath.
  if (atlas > 0.0) {
    float lum = dot(col, vec3(0.3, 0.55, 0.15));
    vec3 paper = mix(vec3(0.95, 0.93, 0.88), own.rgb, tint);
    col = mix(col, mix(paper, own.rgb, inGrey) * (0.80 + 0.28 * lum), 0.92 * atlas);
  }

  // Pia and the shadow inside sulci; ventricle: a dark wet hollow, lighter near its wall.
  float sulcus = 1.0 - smoothstep(0.08, 0.62 + w, line);
  col = mix(col, vec3(0.20, 0.085, 0.075), sulcus * 0.78);
  col = mix(vec3(0.33, 0.16, 0.14), col, smoothstep(0.0, 0.42 + w, edge));
  vec3 hollow = mix(vec3(0.30, 0.19, 0.175), vec3(0.085, 0.055, 0.06), smoothstep(0.0, 2.2, vent));
  col = mix(col, hollow, inVent);

  // Selected structure.
  col = mix(col, vec3(0.0, 0.42, 1.0), 0.42 * smoothstep(0.3, 0.7, chosen));

  // A soft light with a little wet relief; the cut is a real surface, not a printed one.
  vec3 view = normalize(cameraPosition - vWorld);
  float e = 0.35;
  float h0 = noise(mni * 1.3), hx = noise((mni + vec3(e, 0, 0)) * 1.3), hy = noise((mni + vec3(0, e, 0)) * 1.3), hz = noise((mni + vec3(0, 0, e)) * 1.3);
  vec3 grad = vec3(-(hx - h0), hz - h0, hy - h0);
  vec3 n = normalize(faceNormal * sign(dot(faceNormal, view)) - 0.16 * grad - 0.12 * inGrey * grad);
  vec3 light = normalize(view + vec3(0.25, 0.55, 0.15));
  float diffuse = 0.80 + 0.22 * max(dot(n, light), 0.0);
  float spec = pow(max(dot(n, normalize(light + view)), 0.0), 60.0) * 0.05;
  col = col * diffuse + spec;

  gl_FragColor = vec4(sRGBTransferEOTF(vec4(col, 1.0)).rgb, 1.0);
  #include <colorspace_fragment>
}`

export interface TissueLook {
  visible: boolean
  selected: boolean
  colour: T.Color
  /** Fixed tone of a nucleus that does not look like cortex (substantia nigra, red nucleus). */
  tone?: T.Color
  /** How much of its atlas colour its white matter takes (0–1). */
  tint?: number
}

export class TissueCap {
  private field: T.Data3DTexture | null = null
  private labels: T.Data3DTexture | null = null
  private raw: Uint8Array | null = null
  private palette: T.DataTexture
  private loading = false
  private hiddenIds = new Set<number>()
  private failed = false

  private onReady: () => void

  constructor(onReady: () => void) {
    this.onReady = onReady
    this.palette = new T.DataTexture(new Uint8Array(256 * 3 * 4), 256, 3, T.RGBAFormat)
    this.palette.minFilter = this.palette.magFilter = T.NearestFilter
  }

  /** True once the volume is there; the first call starts the download. */
  get ready(): boolean {
    if (!this.raw && !this.loading && !this.failed) void this.load()
    return !!this.raw
  }

  private async load() {
    this.loading = true
    try {
      const res = await fetch(`${MESHES_URL}volume/tissue.bin.gz`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await inflate(await res.arrayBuffer())
      const n = NX * NY * NZ
      if (data.length !== n * 6) throw new Error(`unexpected size ${data.length}`)
      // Stored channel after channel (it compresses far better); interleaved here for the GPU.
      const field = new Uint8Array(n * 4)
      const labels = new Uint8Array(n * 2)
      for (let c = 0; c < 4; c++) for (let i = 0, o = c * n; i < n; i++) field[i * 4 + c] = data[o + i]
      for (let c = 0; c < 2; c++) for (let i = 0, o = (4 + c) * n; i < n; i++) labels[i * 2 + c] = data[o + i]
      const make = (d: Uint8Array<ArrayBuffer>, format: T.PixelFormat) => {
        const t = new T.Data3DTexture(d, NX, NY, NZ)
        t.format = format
        t.type = T.UnsignedByteType
        t.minFilter = t.magFilter = T.LinearFilter
        t.unpackAlignment = 1
        t.needsUpdate = true
        return t
      }
      this.field = make(field, T.RGBAFormat)
      this.labels = make(labels, T.RGFormat)
      this.raw = data
      this.onReady()
    } catch (err) {
      this.failed = true
      console.warn('Tissue volume unavailable, cut faces fall back to the meshes', err)
    }
    this.loading = false
  }

  /** The volume could not be fetched: there will be no tissue. */
  get broken() {
    return this.failed
  }

  has(id: string) {
    return TISSUE_INDEX.has(id)
  }

  /** Repaints the look-up table: which structures show, their colour, which are selected. */
  paint(look: (id: string) => TissueLook | null) {
    const d = this.palette.image.data as Uint8Array
    this.hiddenIds.clear()
    const srgb = new T.Color()
    const put = (o: number, c: T.Color, a: number) => {
      srgb.copy(c).convertLinearToSRGB()
      d.set([srgb.r * 255, srgb.g * 255, srgb.b * 255, a], o)
    }
    for (const [id, i] of TISSUE_INDEX) {
      const l = look(id)
      if (!l?.visible) this.hiddenIds.add(i)
      put(i * 4, l?.colour ?? srgb, l?.visible ? 255 : 0)
      put((512 + i) * 4, srgb.setRGB(0, 0, 0), 255)
      d[(512 + i) * 4] = (l?.tint ?? 0.34) * 255
      put((256 + i) * 4, l?.tone ?? srgb.set(0x808080), l?.selected ? 255 : l?.tone ? 128 : 0)
    }
    this.palette.needsUpdate = true
  }

  /** The brain's outline for another painter of the same faces; a step of 0 until the volume is there. */
  shape() {
    return {
      field: { value: this.field },
      fieldOrigin: { value: ORIGIN },
      fieldSize: { value: new T.Vector3(NX, NY, NZ) },
      fieldStep: { value: this.field ? STEP : 0 },
    }
  }

  get anyShown() {
    return this.hiddenIds.size < TISSUE_INDEX.size
  }

  /** One cut face, in scene space; `others` are the remaining clip planes. */
  face(plane: T.Plane, others: T.Plane[], atlas: number): T.Mesh {
    const centre = plane.projectPoint(new T.Vector3(-(ORIGIN.x + (NX * STEP) / 2), ORIGIN.z + (NZ * STEP) / 2, ORIGIN.y + (NY * STEP) / 2), new T.Vector3())
    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        field: { value: this.field },
        labels: { value: this.labels },
        palette: { value: this.palette },
        origin: { value: ORIGIN },
        size: { value: new T.Vector3(NX, NY, NZ) },
        voxel: { value: STEP },
        faceNormal: { value: plane.normal.clone().negate() },
        atlas: { value: atlas },
        allShown: { value: this.hiddenIds.size === 0 },
      },
      side: T.DoubleSide,
      clipping: true,
      clippingPlanes: others,
      depthFunc: T.AlwaysDepth,
      toneMapped: false,
    })
    const mesh = new T.Mesh(new T.PlaneGeometry(420, 420), material)
    // A touch in front of the plane: the walls of the meshes that start right behind it must not shimmer through.
    mesh.position.copy(centre).addScaledVector(plane.normal, -LIFT)
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), plane.normal)
    mesh.renderOrder = -11
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    return mesh
  }

  /** The structure whose cut tissue lies at a scene point, or null outside the brain or on a hidden one (`all`: hidden ones too). */
  at(p: { x: number; y: number; z: number }, all = false): string | null {
    if (!this.raw) return null
    const i = Math.round((-p.x - ORIGIN.x) / STEP),
      j = Math.round((p.z - ORIGIN.y) / STEP),
      k = Math.round((p.y - ORIGIN.z) / STEP)
    if (i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ) return null
    const n = NX * NY * NZ,
      o = i + NX * (j + NY * k)
    if (this.raw[o] < 128) return null
    const l = this.raw[4 * n + o]
    return l && (all || !this.hiddenIds.has(l)) ? meta.parts[l] : null
  }

  dispose() {
    this.field?.dispose()
    this.labels?.dispose()
    this.palette.dispose()
  }
}
