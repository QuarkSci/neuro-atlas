#!/usr/bin/env node
/** Helper of audit-head.py: for points (Float32 xyz, stdin file) prints the radial clearance (skin radius − point radius) along rays from the head centre. */
import fs from 'node:fs'
import path from 'node:path'
import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'

const [ptsFile, outFile, name = 'head-b3'] = process.argv.slice(2)
const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/or/head')
const meta = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'))
const buf = fs.readFileSync(path.join(dir, `${name}.bin`))
const view = (name, Ctor) => new Ctor(buf.buffer, buf.byteOffset + meta.layout[name][0], meta.layout[name][1] / Ctor.BYTES_PER_ELEMENT)
const q = view('position', Uint16Array)
const pos = new Float32Array(q.length)
for (let i = 0; i < q.length; i++) pos[i] = meta.boxMin[i % 3] + (q[i] / 65535) * (meta.boxMax[i % 3] - meta.boxMin[i % 3])
const geo = new T.BufferGeometry()
geo.setAttribute('position', new T.BufferAttribute(pos, 3))
geo.setIndex(new T.BufferAttribute(new Uint32Array(view('index', Uint32Array)), 1))
const bvh = new MeshBVH(geo)
const raw = fs.readFileSync(ptsFile)
const pts = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
const c = new T.Vector3(...meta.centre)
const ray = new T.Ray()
const out = new Float32Array(pts.length / 3)
const FAR = 500
for (let i = 0; i < out.length; i++) {
  const p = new T.Vector3(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]).sub(c)
  const r = p.length()
  p.divideScalar(r)
  ray.origin.copy(c).addScaledVector(p, FAR)
  ray.direction.copy(p).negate()
  const hit = bvh.raycastFirst(ray, T.DoubleSide)
  out[i] = hit ? FAR - hit.distance - r : NaN
}
fs.writeFileSync(outFile, Buffer.from(out.buffer))
