#!/usr/bin/env node
/**
 * Are small infarcts still there on the modelled MRI? node scripts/audit-smallstroke.mjs [--all] [--sheet <file.png>] (with --all the sheet shows the other arteries)
 * For each clot: the territory's volume, how much of the full signal change its own pixels get (DWI at 24 h, every layer that
 * holds a piece of it), the same at its deepest point, and how far that point has turned into fluid after 6 months.
 */
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
const sheet = process.argv.includes('--sheet') ? process.argv[process.argv.indexOf('--sheet') + 1] : null
const all = process.argv.includes('--all')
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--no-sandbox'] })
let bad = 0
try {
  const p = await b.newPage()
  p.on('pageerror', (e) => (bad++, console.log('FAIL', e.message)))
  await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
  await p.waitForFunction(() => window.__stroke, { timeout: 60000 })
  const rows = await p.evaluate(async (all) => {
    const S = await import('/src/data/stroke.ts')
    const { MRI_VOLUME } = await import('/src/data/mriVolume.ts')
    const { PLANES, loadScan } = await import('/src/scene/mriVolume.ts')
    const { loadFed, lostOnScan } = await import('/src/scene/mriPlan.ts')
    const { drawStroke, lesionOf, loadMask } = await import('/src/scene/mriStroke.ts')
    const { lookAt } = await import('/src/data/strokeMri.ts')
    await S.loadTree()
    const [fed, mask, t2] = await Promise.all([loadFed(), loadMask(), loadScan('t2')])
    const [NX, NY, NZ] = MRI_VOLUME.size
    const MX = Math.ceil(NX / 2),
      MY = Math.ceil(NY / 2)
    const O = MRI_VOLUME.origin,
      H = MRI_VOLUME.step
    const { w, h } = PLANES.axial
    const cv = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const g = cv.getContext('2d', { willReadFrequently: true })
    const pic = (kind, les, look, z) => {
      drawStroke(cv, t2, mask, kind, les, look, 'axial', [0, 0, O[2] + z * H])
      return g.getImageData(0, 0, w, h).data
    }
    // The healthy picture is the same for every clot; one channel of it is enough.
    const healthy = new Map()
    const plain = (kind, z) => {
      const key = kind + z
      if (!healthy.has(key))
        healthy.set(
          key,
          pic(kind, null, lookAt(24), z).filter((_, i) => i % 4 === 0),
        )
      return healthy.get(key)
    }
    const day = lookAt(24),
      late = lookAt(4320)
    const wanted = all ? S.ARTERY_IDS : ['pons', 'pca', 'acha', 'mca']
    const out = []
    // Branches share their trunk: each territory is measured once.
    const seen = new Set()
    for (const a of wanted)
      for (const br of Object.keys(S.ARTERIES[a].branches)) {
        if (!all && !((a === 'pca' && /thal|midb/.test(br)) || (a === 'mca' && br === 'deep') || a === 'pons' || a === 'acha')) continue
        for (const side of a === 'ba' ? ['left'] : ['left', 'right']) {
          const full = S.routeLength(a, side, br)
          for (const part of [0, 0.5, 0.8, 1]) {
            const c = S.place(a, side, br, full * part)
            const les = c && lesionOf(fed, c.first, c.last)
            if (!les || seen.has(les.from + ':' + les.to)) continue
            seen.add(les.from + ':' + les.to)
            const vox = les.list.subarray(les.from, les.to)
            const own = new Set(vox)
            // Depth of a voxel: how many steps in any of the 26 directions until the territory ends.
            const ways = []
            for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) ways.push([x + MX * (y + MY * z), Math.hypot(x, y, z)])
            const deep = (i) => {
              for (let r = 1; r < 12; r++) for (const [s, len] of ways) if (r % len < 1 && !own.has(i + Math.floor(r / len) * s)) return r
              return 12
            }
            const layers = new Map()
            let best = [0, 0]
            for (const i of vox) {
              const z = Math.floor(i / (MX * MY))
              ;(layers.get(z) ?? layers.set(z, []).get(z)).push(i)
              const d = deep(i)
              if (d > best[0]) best = [d, i]
            }
            const px = (i) => {
              const x = (i % MX) * 2,
                y = (Math.floor(i / MX) % MY) * 2
              return ((h - 1 - y) * w + (w - 1 - x)) * 4
            }
            // Ten layers spread over a large territory are enough; a small one is read whole.
            const every = vox.length < 3000 ? 1 : Math.ceil(layers.size / 10)
            const zs = [...layers.keys()].filter((_, i) => i % every === 0)
            let got = 0,
              n = 0,
              dim = 0
            for (const z of zs) {
              const one = pic('dwi', les, day, z * 2),
                none = plain('dwi', z * 2)
              for (const i of layers.get(z)) {
                const o = px(i)
                if (none[o / 4] < 50) continue // fluid and the rim of the brain
                const e = Math.min(1, (one[o] / none[o / 4] - 1) / (day.dwi - 1))
                got += e
                n++
                if (e < 0.5) dim++
              }
            }
            // How much of the territory the opening planes show, against its fullest layers.
            const at = lostOnScan(fed, c.first, c.last).centre
            const fill = [
              [1, MX],
              [MX, MY],
              [MX * MY, Infinity],
            ].map(([by, n], k) => {
              const count = new Map()
              for (const i of vox) {
                const v = Math.floor(i / by) % n
                count.set(v, (count.get(v) ?? 0) + 1)
              }
              return (count.get(Math.round((at[k] - O[k]) / H / 2)) ?? 0) / Math.max(...count.values())
            })
            const z = Math.floor(best[1] / (MX * MY)),
              o = px(best[1])
            const mid = (k, look) => pic(k, les, look, z * 2)[o] / Math.max(1, plain(k, z * 2)[o / 4])
            out.push({
              name: `${a}/${br}/${side} ${Math.round(c.mm)} mm`,
              ml: vox.length / 1000,
              deep: best[0],
              mean: got / n,
              dim: dim / n,
              dwi: mid('dwi', day),
              want: day.dwi,
              adc: mid('adc', day),
              adcWant: day.adc,
              flair: mid('flair', late),
              open: Math.min(...fill),
              z: O[2] + z * 2 * H,
            })
          }
        }
      }
    return out
  }, all)
  console.log('clot'.padEnd(32), '   ml deep | signal  lost | DWI 24h (want)  ADC 24h (want) | FLAIR 6 mo | opens at |   z')
  for (const r of rows) {
    // Nothing may be lost, however small; the centre carries the full change; whatever is wide enough hollows out; the viewer opens where there is something to see.
    const ok = r.mean > 0.84 && r.dim < 0.12 && Math.abs(r.dwi / r.want - 1) < 0.05 && (r.deep < 5 || r.flair < 1.2) && (r.ml < 0.2 || r.open >= 0.4)
    if (!ok) bad++
    console.log(
      r.name.padEnd(32),
      r.ml.toFixed(2).padStart(6),
      String(r.deep).padStart(3),
      ` | ${(r.mean * 100).toFixed(0).padStart(4)}% ${(r.dim * 100).toFixed(0).padStart(4)}% | ${r.dwi.toFixed(2)} (${r.want.toFixed(2)})     ${r.adc.toFixed(2)} (${r.adcWant.toFixed(2)})    | ${r.flair.toFixed(2)}       | ${(r.open * 100).toFixed(0).padStart(4)}%    | ${r.z.toFixed(0)}${ok ? '' : '  FAIL'}`,
    )
  }
  console.log(bad ? `${bad} failed` : `all ok (${rows.length} territories)`)
  if (sheet) {
    // The same places side by side, cut out around the infarct: a day old and half a year old.
    const url = await p.evaluate(async (all) => {
      const S = await import('/src/data/stroke.ts')
      const { MRI_VOLUME } = await import('/src/data/mriVolume.ts')
      const { PLANES, loadScan, toPicture } = await import('/src/scene/mriVolume.ts')
      const { loadFed, lostOnScan } = await import('/src/scene/mriPlan.ts')
      const { drawStroke, lesionOf, loadMask } = await import('/src/scene/mriStroke.ts')
      const { lookAt } = await import('/src/data/strokeMri.ts')
      const [fed, mask, t2] = await Promise.all([loadFed(), loadMask(), loadScan('t2')])
      const { w, h } = PLANES.axial
      const pic = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const cases = all
        ? [
            ['ica', 'top', 0, 'Ichki uyqu', 'left'],
            ['aca', 'paracentral', 0.3, 'Oldingi miya', 'left'],
            ['acha', 'capsule', 0, 'Oldingi xorioid', 'left'],
            ['pca', 'calcarine', 0.5, 'Orqa miya', 'left'],
            ['ba', 'top', 0, 'Bazilyar', 'left'],
            ['sca', 'lateral', 0, 'Yuqori miyacha', 'left'],
            ['aica', 'main', 0, 'Oldingi pastki miyacha', 'left'],
            ['aica', 'main', 0, 'Oldingi pastki miyacha', 'right'],
            ['pica', 'main', 0, 'Umurtqa va orqa pastki miyacha', 'left'],
          ]
        : [
            ['pons', 'medial', 0, "Ko'prik, ichki", 'left'],
            ['pons', 'lateral', 0, "Ko'prik, yon", 'left'],
            ['pca', 'thalamic', 0.5, 'Talamus', 'left'],
            ['pca', 'thalamic', 1, 'Talamus, shox oxiri', 'left'],
            ['acha', 'choroid', 0.6, 'Oldingi xorioid, mayda', 'left'],
          ]
      const cols = [
        ['dwi', 24],
        ['adc', 24],
        ['flair', 24],
        ['t2', 24],
        ['dwi', 4320],
        ['adc', 4320],
        ['flair', 4320],
        ['t2', 4320],
      ]
      const C = 190,
        R = all ? 300 : 95, // pixels of the scan shown across
        cv = Object.assign(document.createElement('canvas'), { width: cols.length * C, height: cases.length * (C + 20) + 22 })
      const g = cv.getContext('2d')
      g.fillStyle = '#000'
      g.fillRect(0, 0, cv.width, cv.height)
      g.font = '13px sans-serif'
      cols.forEach(([k, t], i) => ((g.fillStyle = '#9cf'), g.fillText(`${k.toUpperCase()}  ${t === 24 ? '1 kun' : '6 oy'}`, i * C + 6, 15)))
      cases.forEach(([a, br, part, name, side], j) => {
        const c = S.place(a, side, br, S.routeLength(a, side, br) * part)
        const lost = lostOnScan(fed, c.first, c.last)
        const les = lesionOf(fed, c.first, c.last)
        const [u, v] = toPicture('axial', lost.centre)
        const y0 = 22 + j * (C + 20)
        g.fillStyle = '#fff'
        g.fillText(`${name}, ${side === 'left' ? 'chap' : "o'ng"}: ${lost.ml.toFixed(2)} ml, z ${lost.centre[2].toFixed(0)}`, 6, y0 + 14)
        cols.forEach(([k, t], i) => {
          drawStroke(pic, t2, mask, k, les, lookAt(t), 'axial', lost.centre)
          g.imageSmoothingQuality = 'high'
          g.drawImage(pic, u - R / 2, v - R / 2, R, R, i * C, y0 + 20, C - 4, C - 4)
          if (k === 't2') {
            g.save()
            g.beginPath()
            g.rect(i * C, y0 + 20, C - 4, C - 4)
            g.clip()
            g.translate(i * C, y0 + 20)
            g.scale((C - 4) / R, (C - 4) / R)
            g.translate(R / 2 - u, R / 2 - v)
            g.strokeStyle = '#a895ff'
            g.lineWidth = 0.6
            for (const o of lost.outline('axial', lost.centre)) {
              g.beginPath()
              o.forEach(([x, y], q) => (q ? g.lineTo(x, y) : g.moveTo(x, y)))
              g.closePath()
              g.stroke()
            }
            g.restore()
          }
        })
      })
      return cv.toDataURL()
    }, all)
    fs.writeFileSync(sheet, Buffer.from(url.split(',')[1], 'base64'))
  }
} finally {
  await b.close()
}
process.exit(bad ? 1 : 0)
