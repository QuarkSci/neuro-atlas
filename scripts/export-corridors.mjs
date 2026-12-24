// The ready-made corridors: entry and target of each approach on the atlas's own meshes, both sides → src/data/corridors.json
//   NA_URL=http://localhost:3025/ node scripts/export-corridors.mjs [--check]     (--check: compare with the file, write nothing)
// The approaches are not typed in: Kocher's point comes from src/or/evd/kocher.ts (suture found on the skull meshes, distances from
// the literature in params.ts), the stimulation targets from src/or/dbs (AC–PC coordinates, entry distances from the midline and the coronal suture, angles, with their sources).
// Among the entries the literature allows, those through the motor cortex are out; then the fewest contacts with what they say to avoid, then the widest berth to every vessel, wins.
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'

const FILE = 'src/data/corridors.json'
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--no-sandbox'] })
let out
try {
  const page = await b.newPage()
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0', timeout: 120000 })
  await page.waitForFunction(() => window.__atlas?.getState().progress >= 100, { timeout: 120000 })
  await page.waitForFunction(() => window.__scene.tissueState === 'ready', { timeout: 60000, polling: 200 })
  out = await page.evaluate(async () => {
    const { sceneWorld } = await import('/src/or/evd/world.ts')
    const { findKocher } = await import('/src/or/evd/kocher.ts')
    const { EVD_PARAMS } = await import('/src/or/evd/params.ts')
    const { DBS_TARGETS } = await import('/src/or/dbs/data.ts')
    const { DBS_PARAMS } = await import('/src/or/dbs/params.ts')
    const { makeFrame, toAcpc, plannedPoint, lineAngles } = await import('/src/or/dbs/geometry.ts')
    const { analyseTrajectory } = await import('/src/or/dbs/trajectory.ts')
    const { PART_BY_ID } = await import('/src/data/index.ts')
    const { nearest } = await import('/src/scene/corridor.ts')
    const { add, mul, unit } = await import('/src/or/vec.ts')
    const sw = sceneWorld(window.__scene)
    const world = { isInside: sw.isInside, distanceTo: sw.distanceTo, centroid: (id) => PART_BY_ID.get(id)?.centroid ?? sw.centroid(id) }
    const round = (p) => p.map((v) => +v.toFixed(1))
    const res = {}
    const monro = sw.centroid(EVD_PARAMS.monroPartId)
    res.kocher = {}
    for (const side of ['right', 'left']) res.kocher[side] = { entry: round(findKocher(sw, EVD_PARAMS, side).entry), target: round(monro) }
    const frame = makeFrame(world.centroid('g-anterior-commissure'), world.centroid('g-posterior-commissure'))
    const VESSELS = window.__scene
      .toolTargets()
      .filter((t) => t.system === 'arteries' || t.system === 'veins')
      .map((t) => t.id)
    const SKULL = [...PART_BY_ID.values()].filter((p) => p.system === 'skull' && p.layer === 'gross').map((p) => p.id)
    const mid = (r) => (r.min + r.max) / 2
    for (const [id, T] of Object.entries(DBS_TARGETS)) {
      res[id] = {}
      for (const side of ['right', 'left']) {
        const c = T.acpc ?? T.target ?? T
        const target = plannedPoint(frame, [mid(c.lateral.value), mid(c.y.value), mid(c.z.value)], side)
        const { sagittalDeg: S, coronalDeg: C, lateralMm: LAT, aheadOfCoronalMm: AHEAD } = T.entry
        const k = findKocher(sw, EVD_PARAMS, side)
        const over = (r, v) => Math.max(0, r.min - v, v - r.max)
        // Every skull point the literature allows: this far from the midline, this far ahead of the coronal suture.
        const spots = []
        for (let lat = LAT.value.min; lat <= LAT.value.max; lat++)
          for (let ahead = AHEAD.value.min; ahead <= AHEAD.value.max; ahead++) {
            const suture = k.sutureAt(lat)
            const hit = suture && sw.raycast(SKULL, [side === 'right' ? lat : -lat, suture[1] + ahead, 300], [0, 0, -1])
            if (!hit) continue
            const entry = hit.point
            const g = lineAngles(frame, entry, target)
            const L = Math.hypot(...entry.map((v, n) => v - target[n]))
            let motor = false
            for (let t = 0; t < L; t += 0.5) motor ||= /precentral/.test(window.__scene.tissueAt(add(entry, mul(add(target, mul(entry, -1)), t / L))) ?? '')
            if (!motor) spots.push({ entry, L, lat, ahead, off: over(S.value, g.sagittalDeg) + over(C.value, g.coronalDeg) })
          }
        // This head is not the literature's average one, so its angles may not fit exactly: stay within 3 degrees of the best fit, or as many more as it takes to clear every vessel by CLEAR mm.
        const fit = Math.min(...spots.map((x) => x.off))
        let best = null
        const CLEAR = 1.5
        for (const x of spots.sort((p, q) => p.off - q.off)) {
          if (x.off > fit + 3 && best && best.a.collisions === 0 && best.vessel >= CLEAR) break
          if (x.off > fit + 12) break
          const a = analyseTrajectory(world, { targets: DBS_TARGETS }, DBS_PARAMS, frame, id, side, x.entry, target)
          if (best && a.collisions > best.a.collisions) continue
          const beat = best && a.collisions === best.a.collisions ? best.vessel : 0
          // Every vessel of the model, not only the ones the literature names: the widest berth wins.
          let vessel = Infinity
          for (const v of VESSELS) {
            const n = nearest((t) => sw.distanceTo(v, add(x.entry, mul(add(target, mul(x.entry, -1)), t / x.L))), x.L, vessel)
            if (n) vessel = n.mm
            if (vessel <= beat) break
          }
          if (vessel > beat) best = { a, vessel, ...x }
        }
        const ang = lineAngles(frame, best.entry, target)
        res[id][side] = { entry: round(best.entry), target: round(target) }
        console.log(id, side)
        ;(res.log ??= []).push(
          `${id} ${side}: ${best.lat} mm lateral, ${best.ahead} mm ahead of the suture, angles ${ang.sagittalDeg.toFixed(1)}/${ang.coronalDeg.toFixed(1)} (${best.off.toFixed(1)} outside the published), collisions ${best.a.collisions}, nearest vessel ${best.vessel.toFixed(1)} mm, AC-PC ${toAcpc(frame, target).map((v) => v.toFixed(1))}`,
        )
      }
    }
    // Deep structures to aim at: the point of each farthest from its own surface, inside the tissue volume
    const IDS = [
      'g-#-lateral-ventricle',
      'g-third-ventricle',
      'g-fourth-ventricle',
      'g-#-thalamus',
      'g-#-caudate-nucleus',
      'g-#-putamen',
      'g-#-globus-pallidus',
      'g-#-amygdala',
      'g-#-hippocampus-proper',
      'g-pineal-body',
      'g-pituitary-gland',
      'g-#-red-nucleus',
      'g-#-substantia-nigra',
    ]
    res.targets = {}
    for (const id of IDS.flatMap((i) => (i.includes('#') ? [i.replace('#', 'right'), i.replace('#', 'left')] : [i]))) {
      const pts = sw.vertices(id, 1e9)
      const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))),
        hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])))
      const step = Math.max(...hi.map((h, k) => h - lo[k])) > 25 ? 1.5 : 0.5
      let best = null
      for (let x = lo[0]; x <= hi[0]; x += step)
        for (let y = lo[1]; y <= hi[1]; y += step)
          for (let z = lo[2]; z <= hi[2]; z += step) {
            if (window.__scene.tissueAt([x, y, z]) !== id || !sw.isInside(id, [x, y, z])) continue
            const d = sw.distanceTo(id, [x, y, z])
            if (!best || d > best.d) best = { d, p: [x, y, z] }
          }
      if (best) res.targets[id] = round(best.p)
      ;(res.log ??= []).push(`${id}: ${best ? round(best.p) + ', ' + best.d.toFixed(1) + ' mm inside' : 'no point'}`)
    }
    return res
  })
} finally {
  await b.close()
}
for (const l of out.log ?? []) console.log(l)
delete out.log
const json = JSON.stringify(out, null, 1) + '\n'
if (process.argv.includes('--check')) {
  const same = fs.readFileSync(FILE, 'utf8').replace(/\s/g, '') === json.replace(/\s/g, '')
  console.log(same ? 'corridors.json: up to date' : 'corridors.json: DIFFERS from the meshes and parameters')
  process.exit(same ? 0 : 1)
}
fs.writeFileSync(FILE, json)
