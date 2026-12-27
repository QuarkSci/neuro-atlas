#!/usr/bin/env node
/**
 * Free lesions on MRI, every plate: node scripts/audit-focalmri.mjs
 * A lesion is put on the middle of every drawn structure, on each side. It must land in the brain of the scan, on its own side,
 * and near the same structure where the scan names it. Numbers only, no pictures.
 */
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal'] })
let bad = 0
try {
  const p = await b.newPage()
  p.on('pageerror', (e) => (bad++, console.log('FAIL', e.message)))
  await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
  await p.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 60000 })
  const out = await p.evaluate(async () => {
    const { SECTIONS, STRUCTURE_BY_ID } = await import('/src/data/sections/index.ts')
    const { PARTS } = await import('/src/data/index.ts')
    const F = await import('/src/ui/lesionFocal.ts')
    const { ballOnScan, ballsOnScan } = await import('/src/scene/mriBall.ts')
    const { loadMask } = await import('/src/scene/mriStroke.ts')
    const { labelAt, loadLabels } = await import('/src/scene/mriVolume.ts')
    const { partOfLabel } = await import('/src/data/mriVolume.ts')
    const { focalOnScan } = await import('/src/ui/plateOnScan.ts')
    const [mask, labels] = await Promise.all([loadMask(), loadLabels()])
    const rows = []
    for (const s of SECTIONS) {
      if (!F.focalPlate(s)) {
        rows.push({ code: s.code, none: true })
        continue
      }
      const row = { code: s.code, n: 0, off: [], side: [], thin: [], far: [], lost: [], d: [] }
      for (const it of s.items) {
        const info = STRUCTURE_BY_ID.get(it.id)
        // Fluid is not brain: a lesion there is meant to be cut away.
        if (!info || info.cat === 'csf') continue
        for (const side of ['L', 'R']) {
          const q = F.structureCentre(s.id, it.id, side)
          if (!q) continue
          const mid = Math.abs(q[0] - s.w / 2) < 12
          const f = { plate: s.id, x: q[0], y: q[1], rMm: 3 }
          const m = focalOnScan(f)
          const name = `${it.id} ${side}`
          row.n++
          const ball = m && ballOnScan(m.at, 3, mask)
          if (!ball) {
            row.off.push(name)
            continue
          }
          const c = ball.region.centre
          if (!mid && Math.abs(c[0]) > 1 && c[0] < 0 !== q[0] > s.w / 2) row.side.push(`${name} x ${c[0].toFixed(1)}`)
          const share = ball.region.ml / ((4 / 3) * Math.PI * 0.027)
          if (share < 0.5) row.thin.push(`${name} ${Math.round(share * 100)}%`)
          if (!info.part || mid) continue
          const ids = PARTS.filter((x) => x.concept === info.part && (x.side === 'midline' || (x.side === 'left') === c[0] < 0)).map((x) => x.id)
          // From the lesion's middle to the nearest voxel of that structure: a long one, as the caudate, has no useful centre.
          let d = Infinity
          for (let z = -15; z <= 15; z++)
            for (let y = -15; y <= 15; y++)
              for (let x = -15; x <= 15; x++) {
                const e = Math.hypot(x, y, z)
                if (e >= d) continue
                const v = [c[0] + x, c[1] + y, c[2] + z]
                const label = labelAt(labels, v)
                if (label && partOfLabel(label, v[0]).some((id) => ids.includes(id))) d = e
              }
          if (d === Infinity) {
            row.lost.push(name)
            continue
          }
          row.d.push(d)
          if (d > 5) row.far.push(`${name} ${d.toFixed(1)} mm`)
        }
      }
      rows.push(row)
    }
    // Grouping: apart, touching, and one inside another.
    const at = (x) => [x, -14, 7]
    const g = (list) => ballsOnScan(list, mask).groups.map((k) => [k.members.join('+'), k.ml])
    const one = g([{ at: at(-23), r: 4 }])[0][1]
    return {
      rows,
      one,
      apart: g([
        { at: at(-23), r: 4 },
        { at: at(23), r: 4 },
      ]),
      chain: g([
        { at: at(-14), r: 3 },
        { at: at(-24), r: 3 },
        { at: at(-19), r: 3 },
      ]),
      inside: g([
        { at: at(-23), r: 4 },
        { at: at(-23), r: 2 },
      ]),
    }
  })
  const all = []
  let edge = 0
  for (const r of out.rows) {
    if (r.none) {
      console.log(`${r.code.padEnd(3)} no lesions on this plate`)
      continue
    }
    all.push(...r.d)
    const mean = r.d.length ? `${(r.d.reduce((a, v) => a + v, 0) / r.d.length).toFixed(1)} mm from its structure (${r.d.length})` : 'no named structure on the scan'
    const wrong = r.off.length + r.side.length
    bad += wrong
    edge += r.thin.length
    console.log(`${r.code.padEnd(3)} ${wrong ? 'FAIL' : 'ok  '} ${String(r.n).padStart(3)} lesions, ${mean}`)
    for (const [k, v] of Object.entries({
      'outside the brain': r.off,
      'wrong side': r.side,
      'mostly outside the brain': r.thin,
      'far from its structure': r.far,
      'structure not named within 15 mm on the scan': r.lost,
    }))
      if (v.length) console.log(`      ${k}: ${v.join(', ')}`)
  }
  console.log(`mean ${(all.reduce((a, v) => a + v, 0) / all.length).toFixed(2)} mm, worst ${Math.max(...all).toFixed(1)} mm, ${all.length} measured`)
  // Roots and surface tracts may stick out of the brain; a whole plate must not.
  for (const r of out.rows) if (!r.none && r.thin.length > r.n / 3) (bad++, console.log(`FAIL ${r.code}: ${r.thin.length} of ${r.n} mostly outside the brain`))
  console.log(`${edge} lesions at the surface, more than half outside the brain`)
  const same = (a, v) => Math.abs(a - v) < v * 0.12
  const check = (ok, t) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${t}`))
  check(out.apart.length === 2, `apart: ${JSON.stringify(out.apart)}`)
  check(out.chain.length === 1 && out.chain[0][0] === '0+1+2', `touching in a chain: ${JSON.stringify(out.chain)}`)
  check(out.inside.length === 1 && same(out.inside[0][1], out.one), `one inside another counts once: ${JSON.stringify(out.inside)} against ${out.one.toFixed(3)}`)
} finally {
  await b.close()
}
console.log(bad ? `${bad} problems` : 'all ok')
process.exit(bad ? 1 : 0)
