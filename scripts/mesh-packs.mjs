// The models of the atlas in a few files instead of 1,700: each small file costs a round trip, and the first opening
// waited for 492 of them. A pack is gzip over: u32 length of a JSON list [[mesh, bytes], …], the list, the .glb files.
// The single files stay on the site for a browser that cannot use a pack.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

/** What the atlas opens with; the same list as FIRST in src/scene/packs.ts. */
const FIRST = new Set(['telencephalon', 'basal-ganglia', 'diencephalon', 'brainstem', 'cerebellum', 'ventricles', 'white-matter'])
export const packName = (p) => (p.layer === 'gross' ? (FIRST.has(p.system) ? 'gross-1' : 'gross-2') : p.layer)

export function readPack(file) {
  const b = gunzipSync(readFileSync(file))
  const n = b.readUInt32LE(0)
  let at = 4 + n
  return JSON.parse(b.subarray(4, at).toString()).map(([mesh, size]) => ({ mesh, data: b.subarray(at, (at += size)) }))
}

function makePacks(dir) {
  const groups = new Map()
  const walk = (o) => {
    if (!o || typeof o !== 'object') return
    if (typeof o.mesh === 'string' && o.layer) {
      const k = packName(o)
      if (!groups.has(k)) groups.set(k, new Set())
      groups.get(k).add(o.mesh)
    }
    Object.values(o).forEach(walk)
  }
  walk(JSON.parse(readFileSync('src/data/parts.json', 'utf8')))
  return [...groups].map(([name, set]) => {
    const files = [...set].map((m) => [m, readFileSync(path.join(dir, m))])
    const list = Buffer.from(JSON.stringify(files.map(([m, b]) => [m, b.length])))
    const head = Buffer.alloc(4)
    head.writeUInt32LE(list.length)
    const data = gzipSync(Buffer.concat([head, list, ...files.map(([, b]) => b)]), { level: 9 })
    // The name changes with the content, so a browser may keep a pack for good.
    return { name, file: `packs/${name}-${createHash('sha256').update(data).digest('hex').slice(0, 10)}.bin`, data }
  })
}

/** Vite plugin: writes the packs into the built site, tells the app their names and starts the first one before the app itself. */
export function meshPacks() {
  const dir = process.env.MESH_DIR || 'public/meshes'
  let packs = []
  let base = '/'
  let out = 'dist'
  return {
    name: 'mesh-packs',
    config(_, { command }) {
      // Only for models served with the site; in development the single files are used.
      if (command === 'build' && !process.env.VITE_MESH_BASE && existsSync(path.join(dir, 'gross'))) packs = makePacks(dir)
      return { define: { __MESH_PACKS__: JSON.stringify(Object.fromEntries(packs.map((p) => [p.name, { file: p.file, bytes: p.data.length }]))) } }
    },
    configResolved(c) {
      base = c.base
      out = path.resolve(c.root, c.build.outDir)
    },
    transformIndexHtml() {
      const first = packs.find((p) => p.name === 'gross-1')
      if (!first) return
      const url = JSON.stringify(base + first.file)
      const get = `fetch(${url},{priority:'low'})`
      // The same cache name as in src/scene/packs.ts.
      return [
        {
          tag: 'script',
          injectTo: 'head',
          children: `if(self.DecompressionStream){self.__firstPack=(self.caches?caches.match(${url},{cacheName:'na-packs'}).catch(function(){}):Promise.resolve()).then(function(r){return r||${get}});self.__firstPack.catch(function(){})}`,
        },
      ]
    },
    closeBundle() {
      for (const p of packs) {
        const f = path.join(out, p.file)
        mkdirSync(path.dirname(f), { recursive: true })
        writeFileSync(f, p.data)
      }
    },
  }
}
