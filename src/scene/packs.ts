import type { Part, SystemId } from '@/data/types'
import { steadyStream } from './steady'

/** Written by scripts/mesh-packs.mjs at build time; empty in development, where every model is its own file. */
declare const __MESH_PACKS__: Record<string, { file: string; bytes: number }>
const PACKS = typeof __MESH_PACKS__ === 'undefined' ? {} : __MESH_PACKS__

/** The brain itself: what the atlas opens with. Vessels, nerves, skull and covers follow. The same list as in scripts/mesh-packs.mjs. */
const FIRST = new Set<SystemId>(['telencephalon', 'basal-ganglia', 'diencephalon', 'brainstem', 'cerebellum', 'ventricles', 'white-matter'])
export const comesFirst = (p: Part) => p.layer !== 'gross' || FIRST.has(p.system)

const CACHE = 'na-packs'
const urlOf = (name: string) => import.meta.env.BASE_URL + PACKS[name].file
const packOf = (p: Part) => (p.layer === 'gross' ? (FIRST.has(p.system) ? 'gross-1' : 'gross-2') : p.layer)

/** Packs stay in the browser: their names change with their content. Those of an earlier version are thrown out. */
const store = async () => {
  try {
    return await caches.open(CACHE)
  } catch {
    return null // a private window, or a page without https
  }
}
let swept = false
async function sweep(c: Cache) {
  if (swept) return
  swept = true
  const mine = new Set(Object.keys(PACKS).map((n) => new URL(urlOf(n), location.href).href))
  for (const r of await c.keys()) if (!mine.has(r.url)) await c.delete(r)
}

/** Under this many models of a pack, single files are the smaller download (a plate of the cross-section atlas asks for a few). */
const FEW = 12

/**
 * Hands over the models that are in packs, each as soon as its last byte is here; resolves with those that must be
 * fetched one by one: no packs, an old browser, or a pack that is no longer on the site (a page left open over a release).
 */
export async function fromPacks(parts: Part[], give: (part: Part, glb: ArrayBuffer) => void): Promise<Part[]> {
  if (typeof DecompressionStream === 'undefined') return parts
  const groups = new Map<string, Part[]>()
  const rest: Part[] = []
  for (const p of parts) {
    const n = packOf(p)
    if (!PACKS[n]) rest.push(p)
    else if (groups.has(n)) groups.get(n)!.push(p)
    else groups.set(n, [p])
  }
  if (!groups.size) return parts
  const cache = await store()
  await Promise.all(
    [...groups].map(async ([name, wanted]) => {
      const left = new Map<string, Part[]>()
      for (const p of wanted) left.set(p.mesh ?? '', [...(left.get(p.mesh ?? '') ?? []), p])
      try {
        const url = urlOf(name)
        const kept = await cache?.match(url)
        if (kept || wanted.length > FEW)
          await unpack(name, url, kept, cache, (mesh, glb) => {
            const own = left.get(mesh)
            if (!own) return
            left.delete(mesh)
            own.forEach((p, i) => give(p, i ? glb.slice(0) : glb))
          })
      } catch (e) {
        console.warn(`Pack ${name}: the rest is fetched file by file`, e)
        void cache?.delete(urlOf(name))
      }
      for (const own of left.values()) rest.push(...own)
    }),
  )
  return rest
}

async function unpack(name: string, url: string, kept: Response | undefined, cache: Cache | null, give: (mesh: string, glb: ArrayBuffer) => void) {
  // index.html asked for the first pack before the app had even arrived.
  const w = window as unknown as { __firstPack?: Promise<Response> }
  const early = name === 'gross-1' ? w.__firstPack : undefined
  if (early) delete w.__firstPack
  const bytes: Uint8Array<ArrayBuffer>[] = []
  const source = kept?.body ?? steadyStream(url, PACKS[name].bytes, early, (b) => bytes.push(b))
  const reader = source.pipeThrough(new DecompressionStream('gzip')).getReader()

  let waiting: Uint8Array[] = []
  let have = 0
  /** The next n bytes as a buffer of their own. */
  const take = async (n: number) => {
    while (have < n) {
      const { done, value } = await reader.read()
      if (done) throw new Error('the pack ends early')
      waiting.push(value)
      have += value.length
    }
    const out = new Uint8Array(n)
    let at = 0
    while (at < n) {
      const c = waiting[0]
      const k = Math.min(c.length, n - at)
      out.set(c.subarray(0, k), at)
      at += k
      if (k === c.length) waiting.shift()
      else waiting[0] = c.subarray(k)
    }
    have -= n
    return out.buffer
  }
  const size = new DataView(await take(4)).getUint32(0, true)
  const list = JSON.parse(new TextDecoder().decode(await take(size))) as [string, number][]
  for (const [mesh, n] of list) give(mesh, await take(n))
  // Read to the end: gzip checks its sum there.
  while (!(await reader.read()).done);
  waiting = []
  if (!kept && cache)
    void cache
      .put(url, new Response(new Blob(bytes)))
      .then(() => sweep(cache))
      .catch(() => {}) // no room: it is downloaded again next time
}
