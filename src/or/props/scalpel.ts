import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PropHandle, PropSpec } from './types'
import { MAT, addMesh, createBrushedMetalTexture, makePropHandle } from './utils'

export type ScalpelBlade = '10' | '11'

export interface ScalpelOptions {
  /** Surgical blade profile: '10' (curved skin incision, video ~20 s) or '11' (pointed dural stab, video ~47 s). */
  blade?: ScalpelBlade
}

const SPEC: PropSpec = {
  id: 'scalpel-bp3',
  name: { en: 'Bard-Parker #3 Scalpel (#10 / #11 Blade)', uz: 'Bard-Parker #3 skalpel (#10 / #11 tigʻ)' },
  dimensionsMm: {
    handleLength: 125,
    handleWidth: 11.5,
    handleThickness: 3.4,
    bladeLength: 42,
    totalLength: 158,
  },
  sources: [
    {
      title: 'Langford et al. (2009), J Neurosurg — Wound healing after craniotomy: a randomized trial comparing scalp clips to artery forceps for scalp hemostasis',
      url: 'https://doi.org/10.3171/2009.5.jns081481',
    },
  ],
}

/**
 * Builds an extruded #10 (curved belly) or #11 (straight pointed triangle) surgical blade.
 * Local frame: cutting tip at `(0, 0, 0)`, blade tang extends along `+Y` to +42 mm.
 */
function buildBladeGeometry(blade: ScalpelBlade): T.BufferGeometry {
  const s = new T.Shape()
  if (blade === '11') {
    // #11 triangular stab blade (straight hypotenuse cutting edge, sharp point at Y = 0)
    s.moveTo(0, 0)
    s.lineTo(-4.8, 22)
    s.lineTo(-4.2, 42)
    s.lineTo(3.2, 42)
    s.lineTo(3.2, 22)
    s.lineTo(0.8, 2.5)
    s.closePath()
  } else {
    // #10 curved-belly skin incision blade
    s.moveTo(0.5, 0)
    s.quadraticCurveTo(-6.2, 4.5, -5.8, 18)
    s.lineTo(-4.6, 42)
    s.lineTo(3.4, 42)
    s.lineTo(3.4, 19)
    s.quadraticCurveTo(3.2, 5.5, 0.5, 0)
    s.closePath()
  }
  const geo = new T.ExtrudeGeometry(s, {
    depth: 0.45,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 1,
    curveSegments: 18,
  })
  geo.translate(0, 0, -0.225)
  return geo
}

/**
 * Procedural Bard-Parker #3 stainless-steel scalpel with interchangeable #10 or #11 blade.
 *
 * Local frame (mm, matches `src/or/tools/models.ts` convention):
 * - Origin `(0, 0, 0)`: distal cutting tip of the blade.
 * - `+Y`: blade tang, neck, and ribbed #3 flat handle (extends to +158 mm).
 */
export function createScalpel(opts: ScalpelOptions = {}): PropHandle {
  const blade = opts.blade ?? '10'

  const root = new T.Group()
  root.name = `prop-scalpel-${blade}`

  const brushed = createBrushedMetalTexture(106)
  const steel = MAT.steel(brushed)
  const bladeSteel = new T.MeshStandardMaterial({ color: '#e2e8ee', metalness: 0.94, roughness: 0.14 })
  const grooveMat = MAT.darkAnodized()

  // 1. Surgical blade (0..42 mm)
  const bladeMesh = addMesh(root, buildBladeGeometry(blade), bladeSteel, [0, 0, 0])
  bladeMesh.name = `scalpel-blade-${blade}`

  // 2. Tang lock & tapered neck (33..60 mm)
  addMesh(root, new RoundedBoxGeometry(6.8, 18, 2.4, 1, 0.5), steel, [0, 42, 0])
  addMesh(root, new RoundedBoxGeometry(8.6, 16, 3.0, 2, 0.7), steel, [0, 56, 0])

  // 3. Flat Bard-Parker #3 handle body (60..158 mm, rounded tail)
  addMesh(root, new RoundedBoxGeometry(11.4, 92, 3.4, 2, 1.1), steel, [0, 108, 0])
  addMesh(root, new T.CylinderGeometry(5.7, 5.7, 3.4, 18), steel, [0, 154, 0], [Math.PI / 2, 0, 0])

  // Anti-slip diagonal grip flutes on both faces (64..96 mm)
  const ribGeo = new T.BoxGeometry(8.2, 1.0, 3.7)
  for (let i = 0; i < 9; i++) {
    addMesh(root, ribGeo, grooveMat, [0, 66 + i * 3.4, 0], [0, 0, 0.22])
  }

  // Engraved centimetre ruler ticks along the upper handle (104..144 mm, 0–4 cm)
  const tickGeo = new T.BoxGeometry(3.2, 0.45, 3.6)
  for (let mm = 0; mm <= 40; mm += 5) {
    const major = mm % 10 === 0
    addMesh(root, tickGeo, grooveMat, [major ? -3.0 : -3.6, 104 + mm, 0])
  }

  return makePropHandle(root, {
    ...SPEC,
    id: `scalpel-bp3-b${blade}`,
    name: {
      en: `Bard-Parker #3 Scalpel (#${blade} Blade)`,
      uz: `Bard-Parker #3 skalpel (#${blade} tigʻ)`,
    },
  })
}
