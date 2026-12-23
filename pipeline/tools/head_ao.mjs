#!/usr/bin/env node
/**
 * RL-B B-2: bakes per-vertex ambient occlusion into public/or/head/head.bin (attribute maskB, alpha channel), after head_fit.py.
 * Cosine-weighted hemisphere rays (64 per vertex, 45 mm reach) against the head itself with three-mesh-bvh: the ear canal and concha,
 * nostrils, the inner canthus, the nasolabial fold and the closed-lid line come out dark, as they are under the operating lamp.
 *
 *   node pipeline/tools/head_ao.mjs [head-b3]
 */
import fs from 'node:fs'
import path from 'node:path'
import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'

const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../public/or/head')
const name = process.argv[2] ?? 'head'
const meta = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'))
const buf = fs.readFileSync(path.join(dir, `${name}.bin`))
const view = (name, Ctor) => {
  const [off, len] = meta.layout[name]
  return new Ctor(buf.buffer, buf.byteOffset + off, len / Ctor.BYTES_PER_ELEMENT)
}
const q = view('position', Uint16Array)
const n = meta.vertices
const lo = meta.boxMin,
  hi = meta.boxMax
const pos = new Float32Array(n * 3)
for (let i = 0; i < n * 3; i++) pos[i] = lo[i % 3] + (q[i] / 65535) * (hi[i % 3] - lo[i % 3])
const geo = new T.BufferGeometry()
geo.setAttribute('position', new T.BufferAttribute(pos, 3))
geo.setIndex(new T.BufferAttribute(new Uint32Array(view('index', Uint32Array)), 1))
geo.computeVertexNormals()
const bvh = new MeshBVH(geo)
const nrm = geo.getAttribute('normal')
const B = view('maskB', Uint8Array)

const RAYS = 64,
  REACH = 45
// Fixed cosine-weighted directions in the tangent frame (Hammersley), rotated per vertex.
const dirs = []
for (let i = 0; i < RAYS; i++) {
  let bits = i
  bits = ((bits << 16) | (bits >>> 16)) >>> 0
  bits = (((bits & 0x55555555) << 1) | ((bits & 0xaaaaaaaa) >>> 1)) >>> 0
  bits = (((bits & 0x33333333) << 2) | ((bits & 0xcccccccc) >>> 2)) >>> 0
  bits = (((bits & 0x0f0f0f0f) << 4) | ((bits & 0xf0f0f0f0) >>> 4)) >>> 0
  bits = (((bits & 0x00ff00ff) << 8) | ((bits & 0xff00ff00) >>> 8)) >>> 0
  const u = (i + 0.5) / RAYS,
    v = bits / 4294967296
  const r = Math.sqrt(u),
    phi = 2 * Math.PI * v
  dirs.push(new T.Vector3(r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(1 - u)))
}
const ray = new T.Ray()
const p = new T.Vector3(),
  N = new T.Vector3(),
  t1 = new T.Vector3(),
  t2 = new T.Vector3(),
  d = new T.Vector3()
const ao = new Float32Array(n)
const t0 = Date.now()
for (let i = 0; i < n; i++) {
  p.fromBufferAttribute(geo.getAttribute('position'), i)
  N.fromBufferAttribute(nrm, i).normalize()
  t1.set(Math.abs(N.x) < 0.9 ? 1 : 0, Math.abs(N.x) < 0.9 ? 0 : 1, 0)
    .cross(N)
    .normalize()
  t2.crossVectors(N, t1)
  let open = 0
  for (const s of dirs) {
    d.copy(t1).multiplyScalar(s.x).addScaledVector(t2, s.y).addScaledVector(N, s.z)
    ray.origin.copy(p).addScaledVector(N, 0.25)
    ray.direction.copy(d)
    const hit = bvh.raycastFirst(ray, T.DoubleSide, 0, REACH)
    // Near hits occlude fully, far ones fade out (a soft falloff instead of a hard reach).
    open += hit ? Math.min(1, (hit.distance / REACH) ** 1.5) : 1
  }
  ao[i] = open / RAYS
  if (i % 20000 === 0) console.log(`  ${i}/${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`)
}
// One pass of neighbour smoothing (ray noise).
const idx = geo.index.array
const sum = new Float32Array(n),
  cnt = new Float32Array(n)
for (let f = 0; f < idx.length; f += 3)
  for (let k = 0; k < 3; k++) {
    const a = idx[f + k]
    for (let m = 0; m < 3; m++) {
      sum[a] += ao[idx[f + m]]
      cnt[a]++
    }
  }
let mean = 0
for (let i = 0; i < n; i++) {
  const v = sum[i] / cnt[i]
  B[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, v)) * 255)
  mean += v
}
fs.writeFileSync(path.join(dir, `${name}.bin`), buf)
console.log(`AO baked: ${n} vertices, mean ${(mean / n).toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(1)} s`)
