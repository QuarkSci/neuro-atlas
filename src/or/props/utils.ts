import * as T from 'three'
import type { PropHandle, PropSpec } from './types'

/**
 * Counts triangles across all Mesh descendants of `root`, handling both indexed
 * and non-indexed BufferGeometries as well as InstancedMesh counts.
 */
export function countTriangles(root: T.Object3D): number {
  let tris = 0
  root.traverse((obj) => {
    const mesh = obj as T.Mesh
    if (!mesh.isMesh || !mesh.geometry) return
    const geo = mesh.geometry
    const base = geo.index ? geo.index.count / 3 : (geo.attributes.position?.count ?? 0) / 3
    const instances = (mesh as T.InstancedMesh).isInstancedMesh ? (mesh as T.InstancedMesh).count : 1
    tris += Math.round(base) * instances
  })
  return tris
}

/**
 * Wraps a procedural prop group into a `PropHandle` that tracks and disposes
 * all owned geometries, materials, and procedural textures cleanly.
 */
export function makePropHandle(group: T.Group, spec: PropSpec, extraDisposables: { dispose: () => void }[] = []): PropHandle {
  const triangleCount = countTriangles(group)
  const dispose = () => {
    const geos = new Set<T.BufferGeometry>()
    const mats = new Set<T.Material>()
    const texs = new Set<T.Texture>()

    group.traverse((obj) => {
      const mesh = obj as T.Mesh
      if (!mesh.isMesh) return
      if (mesh.geometry) geos.add(mesh.geometry)
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const mat of list) {
        if (!mat) continue
        mats.add(mat)
        for (const val of Object.values(mat)) {
          if (val && typeof val === 'object' && (val as T.Texture).isTexture) {
            texs.add(val as T.Texture)
          }
        }
      }
    })

    for (const d of extraDisposables) d.dispose()
    for (const tex of texs) tex.dispose()
    for (const mat of mats) mat.dispose()
    for (const geo of geos) geo.dispose()
  }

  return { group, spec, triangleCount, dispose }
}

/** Helper to create a mesh with shadows enabled and optional raycast disabled. */
export function addMesh(parent: T.Object3D, geo: T.BufferGeometry, mat: T.Material, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]): T.Mesh {
  const m = new T.Mesh(geo, mat)
  m.position.set(...pos)
  m.rotation.set(...rot)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

/**
 * Generates a deterministic pseudo-random generator (Mulberry32) so procedural
 * textures are identical across runs and headless screenshots.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Procedural fine brushed stainless steel roughness/bump texture.
 * Safe in headless/non-DOM environments by returning null if `document` is absent.
 */
export function createBrushedMetalTexture(seed = 101, size = 256): T.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) return null
  const rnd = mulberry32(seed)
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, size, size)
  for (let y = 0; y < size; y++) {
    const v = 112 + Math.floor(rnd() * 34)
    ctx.fillStyle = `rgb(${v},${v},${v})`
    ctx.fillRect(0, y, size, 1)
  }
  const tex = new T.CanvasTexture(c)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(2, 2)
  return tex
}

/**
 * Procedural SMS non-woven surgical drape fabric texture (colour + bump).
 */
export function createDrapeFabricTextures(baseHex = '#1a6b96', seed = 202, size = 256): { map: T.CanvasTexture; bump: T.CanvasTexture } | null {
  if (typeof document === 'undefined') return null
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  cMap.width = cMap.height = size
  cBump.width = cBump.height = size
  const gMap = cMap.getContext('2d')
  const gBump = cBump.getContext('2d')
  if (!gMap || !gBump) return null

  const rnd = mulberry32(seed)
  gMap.fillStyle = baseHex
  gMap.fillRect(0, 0, size, size)
  gBump.fillStyle = '#808080'
  gBump.fillRect(0, 0, size, size)

  // Non-woven SMS spunbond micro-dimple diamond pattern.
  const step = 8
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const off = ((y / step) % 2) * (step / 2)
      const px = (x + off) % size
      const shade = rnd() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)'
      gMap.fillStyle = shade
      gMap.fillRect(px, y, 3, 3)

      const bv = 104 + Math.floor(rnd() * 48)
      gBump.fillStyle = `rgb(${bv},${bv},${bv})`
      gBump.fillRect(px, y, 3, 3)
    }
  }

  // Subtle cross-fibres.
  for (let i = 0; i < 600; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const len = 4 + rnd() * 10
    const ang = rnd() * Math.PI
    gMap.strokeStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)'
    gMap.lineWidth = 1
    gMap.beginPath()
    gMap.moveTo(x, y)
    gMap.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    gMap.stroke()
  }

  const map = new T.CanvasTexture(cMap)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  map.repeat.set(4, 4)

  const bump = new T.CanvasTexture(cBump)
  bump.wrapS = bump.wrapT = T.RepeatWrapping
  bump.repeat.set(4, 4)

  return { map, bump }
}

/** Standard surgical material presets (all strictly obey `clearcoat: 0`). */
export const MAT = {
  /** Satin surgical stainless steel (316L / 420) for forceps, clamps, pins. */
  steel: (bump?: T.Texture | null) =>
    new T.MeshStandardMaterial({
      color: '#cfd6dc',
      metalness: 0.88,
      roughness: 0.24,
      bumpMap: bump ?? null,
      bumpScale: bump ? 0.08 : 0,
    }),

  /** Bead-blasted / anodized aluminum (Mayfield clamp body). */
  aluminum: (bump?: T.Texture | null) =>
    new T.MeshStandardMaterial({
      color: '#aeb8c0',
      metalness: 0.78,
      roughness: 0.36,
      bumpMap: bump ?? null,
      bumpScale: bump ? 0.12 : 0,
    }),

  /** Dark anodized aluminum / knurled grip (drill handpiece, locking knobs). */
  darkAnodized: () =>
    new T.MeshStandardMaterial({
      color: '#252b32',
      metalness: 0.55,
      roughness: 0.42,
    }),

  /** Medical-grade titanium (Ti-6Al-4V) for cranial miniplates and screws. */
  titanium: (color = '#b8c0c8') =>
    new T.MeshStandardMaterial({
      color,
      metalness: 0.9,
      roughness: 0.22,
    }),

  /** Royal blue medical polymer (Raney scalp clips, 14 mm perforator ring). */
  medicalBlue: (color = '#1769c9') =>
    new T.MeshStandardMaterial({
      color,
      metalness: 0.04,
      roughness: 0.38,
    }),

  /** Gold-anodized accent ring (surgical instrument identification collar). */
  goldAccent: () =>
    new T.MeshStandardMaterial({
      color: '#cfa346',
      metalness: 0.86,
      roughness: 0.28,
    }),
}
