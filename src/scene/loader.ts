import * as T from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Part } from '@/data/types'
import { fromPacks } from './packs'
import { fetchSteady } from './steady'

/**
 * MNI152 is RAS (+X right, +Y anterior, +Z superior); three.js scenes are
 * Y-up with the camera's "front" view looking down −Z. Mapping
 * three = (−x, z, y) is a proper rotation that puts superior up, anterior
 * toward +Z (facing the front camera) and the subject's left on the viewer's
 * right — the ordinary anatomical convention. Baked into each geometry once
 * so everything downstream works in plain scene coordinates.
 */
export const MNI_TO_SCENE = new T.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1)

const rawMeshBase = (import.meta.env.VITE_MESH_BASE as string | undefined)?.trim()
export const MESHES_URL = rawMeshBase ? (rawMeshBase.endsWith('/') ? rawMeshBase : `${rawMeshBase}/`) : `${import.meta.env.BASE_URL}meshes/`

let sharedDracoLoader: Promise<DRACOLoader> | null = null

function getDracoLoader(): Promise<DRACOLoader> {
  return (sharedDracoLoader ??= (async () => {
    const path = `${import.meta.env.BASE_URL}draco/`
    const files = await Promise.all(['draco_wasm_wrapper.js', 'draco_decoder.wasm'].map((f) => fetchSteady(path + f)))
    const urls = files.map((f) => URL.createObjectURL(new Blob([f])))
    // The decoder asks for its files by name; it gets the ones already here, so nothing of it is left to the line.
    const manager = new T.LoadingManager().setURLModifier((u) => (u.endsWith('wrapper.js') ? urls[0] : u.endsWith('.wasm') ? urls[1] : u))
    return new DRACOLoader(manager).setDecoderPath(path)
  })().catch((e) => {
    sharedDracoLoader = null
    throw e
  }))
}

export interface LoadedGeometry {
  part: Part
  geometry: T.BufferGeometry
}

/**
 * Every model asked for, from the packs or else one by one with bounded concurrency, reporting progress as a
 * fraction. A missing file is logged and skipped rather than failing the
 * whole atlas, so a partial mesh set still renders.
 */
export async function loadGeometries(parts: Part[], onProgress: (done: number, total: number) => void, concurrency = 12): Promise<LoadedGeometry[]> {
  const loader = new GLTFLoader()
  const decoder = getDracoLoader()
  const out: LoadedGeometry[] = []
  let done = 0
  const read = async (part: Part, glb: ArrayBuffer | Promise<ArrayBuffer>) => {
    try {
      loader.setDRACOLoader(await decoder)
      const gltf = await loader.parseAsync(await glb, '')
      let geometry: T.BufferGeometry | null = null
      gltf.scene.traverse((o) => {
        if (!geometry && o instanceof T.Mesh) geometry = o.geometry as T.BufferGeometry
      })
      if (geometry) {
        const g = geometry as T.BufferGeometry
        g.applyMatrix4(MNI_TO_SCENE)
        if (!g.attributes.normal) g.computeVertexNormals()
        g.computeBoundingBox()
        g.computeBoundingSphere()
        out.push({ part, geometry: g })
      } else console.warn(`No mesh inside ${part.mesh}`)
    } catch (e) {
      console.warn(`Could not load ${part.mesh}`, e)
    }
    done++
    onProgress(done, parts.length)
  }
  const reading: Promise<void>[] = []
  const rest = await fromPacks(parts, (part, glb) => reading.push(read(part, glb)))
  let next = 0
  const worker = async () => {
    while (next < rest.length) {
      const part = rest[next++]
      await read(part, fetchSteady(MESHES_URL + part.mesh))
    }
  }
  await Promise.all([...reading, decoder, ...Array.from({ length: Math.min(concurrency, rest.length) }, worker)])
  return out
}
