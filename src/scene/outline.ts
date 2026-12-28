import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** One geometry for a whole shell: two draws per hologram instead of two per structure. */
function merged(geometries: T.BufferGeometry[]): T.BufferGeometry | null {
  if (!geometries.length) return null
  const plain = geometries.map((g) => {
    const out = new T.BufferGeometry()
    const p = g.getAttribute('position')
    // Quantised meshes come with different array types; a hologram does not need them kept apart.
    const read = (a: T.BufferAttribute | T.InterleavedBufferAttribute) => {
      const to = new Float32Array(a.count * 3)
      for (let i = 0; i < a.count; i++) to.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3)
      return new T.BufferAttribute(to, 3)
    }
    out.setAttribute('position', read(p))
    out.setAttribute('normal', read(g.getAttribute('normal')))
    const index = g.getIndex()
    const ids = new Uint32Array(index ? index.count : p.count)
    for (let i = 0; i < ids.length; i++) ids[i] = index ? index.getX(i) : i
    out.setIndex(new T.BufferAttribute(ids, 1))
    return out
  })
  const all = mergeGeometries(plain)
  for (const g of plain) g.dispose()
  return all
}

/**
 * One peeled-off shell as a hologram: light only where its surface turns away
 * from the eye, so what lies inside stays clear. A first pass writes depth
 * alone; the rim is then drawn on the outermost surface only, and the walls
 * between neighbouring structures of the shell never show.
 *
 * Shells are drawn from the inside out (`order`), so an outer one never hides
 * the holograms within it.
 */
export class ShellGhost {
  readonly group = new T.Group()
  private geometry: T.BufferGeometry | null
  private depth = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true })
  private rim = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { color: { value: new T.Color() }, strength: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-p.xyz);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float strength;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
        gl_FragColor = vec4(color, strength * (0.03 + 0.62 * f));
        #include <colorspace_fragment>
      }`,
  })

  /** `glass`: tinted all over and softly lit, clearest where one looks straight through it. */
  constructor(geometries: T.BufferGeometry[], order: number, glass = false) {
    if (glass)
      this.rim.fragmentShader = /* glsl */ `
      uniform vec3 color;
      uniform float strength;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec3 n = normalize(vN);
        float f = pow(1.0 - abs(dot(n, normalize(vV))), 1.5);
        float light = 0.62 + 0.38 * max(dot(n, normalize(vec3(0.3, 0.8, 0.55))), 0.0);
        gl_FragColor = vec4(color * light, strength * (0.3 + 0.62 * f));
        #include <colorspace_fragment>
      }`
    this.geometry = merged(geometries)
    if (this.geometry)
      for (const [m, at] of [[this.depth, order] as const, [this.rim, order + 0.5] as const]) {
        const mesh = new T.Mesh(this.geometry, m)
        mesh.renderOrder = at
        this.group.add(mesh)
      }
    // The prepass must land on exactly the same depths as the rim.
    this.depth.polygonOffset = true
    this.depth.polygonOffsetFactor = 1
    this.depth.polygonOffsetUnits = 1
    this.group.visible = false
  }

  get strength() {
    return this.rim.uniforms.strength.value as number
  }

  set(strength: number, color: T.Color) {
    this.rim.uniforms.strength.value = strength
    ;(this.rim.uniforms.color.value as T.Color).copy(color)
    this.group.visible = strength > 0.004
  }

  dispose() {
    this.geometry?.dispose()
    this.depth.dispose()
    this.rim.dispose()
  }
}
