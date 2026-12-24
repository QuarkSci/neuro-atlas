import * as T from 'three'

/**
 * The brain's outline as faint glass: light only where the surface turns away
 * from the eye, so what lies inside stays clear. A first pass writes depth
 * alone; the rim is then drawn on the outermost surface only, and the walls
 * between neighbouring gyri never show.
 */
export class BrainOutline {
  readonly group = new T.Group()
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

  constructor(geometries: T.BufferGeometry[]) {
    for (const g of geometries) {
      for (const [m, order] of [[this.depth, 900] as const, [this.rim, 901] as const]) {
        const mesh = new T.Mesh(g, m)
        mesh.renderOrder = order
        this.group.add(mesh)
      }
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

  set(strength: number, dark: boolean) {
    this.rim.uniforms.strength.value = strength
    ;(this.rim.uniforms.color.value as T.Color).set(dark ? '#b9d2ff' : '#3f5c8c')
    this.group.visible = strength > 0.004
  }

  /** Geometries belong to the parts; only the materials are ours. */
  dispose() {
    this.depth.dispose()
    this.rim.dispose()
  }
}
