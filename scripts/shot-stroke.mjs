// The stroke section: pictures and checks of every artery.   NA_URL=http://localhost:3025/ node scripts/shot-stroke.mjs <dir> [numbers|pictures]
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
const dir = process.argv[2] ?? '/tmp'
const only = process.argv[3]
fs.mkdirSync(dir, { recursive: true })
let bad = 0
const check = (ok, text) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--no-sandbox'] })
try {
  const page = await b.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.setViewport({ width: 1280, height: 800 })
  const open = async (theme, lang = 'uz') => {
    await page.evaluateOnNewDocument((t, l) => (localStorage.setItem('na:lang', l), localStorage.setItem('na:theme', t)), theme, lang)
    await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0', timeout: 120000 })
    await page.waitForFunction(() => window.__atlas?.getState().progress >= 100 && window.__scene, { timeout: 120000 })
    await wait(1000)
  }
  const enter = async () => {
    await page.click('.dock-pill')
    await wait(700)
    await page.click('[data-opens="stroke"]')
    await page.waitForFunction(() => __stroke.getState().status === 'ready' && __scene.tissueState === 'ready', { timeout: 60000 })
    await wait(1400)
  }
  const at = async (artery, side, branch, mm, view = 'surface') => {
    await page.evaluate((a, s, br, m, v) => __stroke.setState({ artery: a, side: s, branch: br, mm: m, view: v, part: null }), artery, side, branch, mm, view)
    await wait(1200)
    return page.evaluate(() => ({
      big: document.querySelector('.st-now strong').textContent,
      signs: [...document.querySelectorAll('.st-sign')].map((x) => (x.classList.contains('maybe') ? '(' : '') + x.querySelector('span').firstChild.textContent),
    }))
  }
  const shot = (n) => page.screenshot({ path: `${dir}/${n}.png` })
  await open('dark')
  const seen0 = await page.evaluate(() => __atlas.getState().visible.join())
  check((await page.evaluate(() => __atlas.getState().mode)) === 'explode', 'opens on Explode as before')
  await enter()

  if (only !== 'pictures') {
    // Every artery, side and branch, in numbers: straight from the data module.
    const table = await page.evaluate(async () => {
      const S = await import('/src/data/stroke.ts')
      await S.loadTree()
      const out = []
      for (const a of S.ARTERY_IDS)
        for (const side of a === 'ba' ? ['left'] : ['left', 'right'])
          for (const br of Object.keys(S.ARTERIES[a].branches)) {
            const full = S.routeLength(a, side, br)
            let was = Infinity
            let falls = true
            for (let m = 0; m <= full; m += 2) {
              const e = S.effect(a, side, S.place(a, side, br, m))
              falls &&= e.ml <= was + 1e-9
              was = e.ml
            }
            const e = S.effect(a, side, S.place(a, side, br, 0))
            out.push({
              a,
              side,
              br,
              full,
              falls,
              all: e.ofTerritory,
              ids: e.signs.filter((x) => x.level === 2).map((x) => x.id),
              text: e.signs.map((x) => (x.level === 2 ? '' : '(') + x.text.uz),
              score: e.score,
              syn: e.syndromes.map((x) => x.en),
              ml: e.ml,
            })
          }
      return out
    })
    for (const r of table.filter((x, i) => table.findIndex((y) => y.a === x.a && y.side === x.side) === i))
      console.log(`${r.a} ${r.side} ${Math.round(r.ml)} ml, ${r.score}/10, ${r.syn.join('; ')} | ${r.text.join(' | ')}`)
    check(
      table.every((r) => r.full > 5),
      `${table.length} routes, all with a length`,
    )
    check(
      table.every((r) => r.falls),
      'farther along a branch the loss never grows',
    )
    check(
      table.every((r) => Math.abs(r.all - 1) < 1e-9),
      'at the mouth the whole territory is lost',
    )
    const ids = (a, side) => table.find((r) => r.a === a && r.side === side).ids
    const need = (a, side, yes, no = []) =>
      check(yes.every((x) => ids(a, side).includes(x)) && !no.some((x) => ids(a, side).includes(x)), `${a} ${side}: ${yes.join(', ')}${no.length ? `; not ${no.join(', ')}` : ''}`)
    need('mca', 'left', ['face', 'arm', 'aphasia', 'gaze', 'field'], ['neglect'])
    need('mca', 'right', ['face', 'arm', 'neglect', 'gaze', 'field'], ['aphasia', 'broca', 'wernicke'])
    need('aca', 'left', ['leg', 'drive'], ['face', 'arm', 'aphasia'])
    need('aca', 'right', ['leg', 'drive'], ['face', 'arm', 'neglect'])
    need('acha', 'left', ['face', 'arm', 'field'], ['aphasia', 'broca'])
    need('pca', 'left', ['field', 'sensory', 'third'], ['aphasia', 'neglect'])
    need('ica', 'right', ['face', 'arm', 'leg', 'neglect'])
    need('ba', 'left', ['face', 'arm', 'leg', 'field', 'coma'])
    need('sca', 'left', ['ataxia', 'gait'], ['face', 'arm', 'seventh'])
    need('aica', 'left', ['seventh'], ['arm', 'field'])
    need('pica', 'left', ['swallow', 'pain', 'face-pain', 'horner', 'ataxia', 'vertigo'], ['face', 'field'])
    const mirror = table.filter((r) => r.side === 'left' && r.a !== 'ba').map((r) => ({ r, o: table.find((x) => x.a === r.a && x.br === r.br && x.side === 'right') }))
    check(
      mirror.every(({ r, o }) => o.ml / r.ml > 0.7 && o.ml / r.ml < 1.45),
      `left and right alike in size: ${[...new Set(mirror.map(({ r, o }) => `${r.a} ${(o.ml / r.ml).toFixed(2)}`))].join(', ')}`,
    )
  }
  if (only !== 'numbers') {
    for (const [n, a, s, br, mm, v] of [
      ['1-mca-l', 'mca', 'left', 'central', 2],
      ['2-mca-r', 'mca', 'right', 'temporal', 42],
      ['3-mca-r-cut', 'mca', 'right', 'central', 1, 'cut'],
      ['4-aca-l', 'aca', 'left', 'paracentral', 2],
      ['5-aca-r-cut', 'aca', 'right', 'paracentral', 2, 'cut'],
      ['6-pca-l', 'pca', 'left', 'calcarine', 2],
      ['7-pca-r-cut', 'pca', 'right', 'calcarine', 2, 'cut'],
      ['8-acha-cut', 'acha', 'left', 'capsule', 2, 'cut'],
      ['9-ica', 'ica', 'right', 'top', 2],
      ['10-ba', 'ba', 'left', 'top', 1],
      ['11-ba-cut', 'ba', 'left', 'top', 1, 'cut'],
      ['12-pons', 'pons', 'left', 'medial', 0],
      ['13-pons-cut', 'pons', 'left', 'lateral', 0, 'cut'],
      ['14-sca', 'sca', 'left', 'medial', 1],
      ['15-sca-cut', 'sca', 'right', 'lateral', 1, 'cut'],
      ['16-aica', 'aica', 'left', 'main', 1],
      ['17-aica-cut', 'aica', 'left', 'main', 1, 'cut'],
      ['18-pica', 'pica', 'right', 'main', 1],
      ['19-pica-cut', 'pica', 'left', 'main', 1, 'cut'],
    ]) {
      const r = await at(a, s, br, mm, v)
      if (!r.signs.length) check(false, `${n}: no signs`)
      await shot(n)
    }
    // By hand: another artery, the other side, a branch.
    await page.click('.st-arteries .co-chip:nth-child(3)')
    await wait(500)
    await page.click('.st-side button:nth-child(2)')
    await wait(900)
    const now = await page.evaluate(() => (({ artery, side, mm }) => ({ artery, side, mm }))(__stroke.getState()))
    check(now.artery === 'aca' && now.side === 'right' && now.mm === 0, `buttons: ${JSON.stringify(now)}`)
    // keyboard moves one millimetre
    await page.focus('.rail-track input')
    const mm = () => page.evaluate(() => parseInt(document.querySelector('.rail-detail').textContent))
    const m0 = await mm()
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
    check((await mm()) >= m0 + 1, `three arrow keys: ${m0} -> ${await mm()} mm`)
    // leaving puts everything back; Explode still works
    await at('sca', 'left', 'medial', 1)
    await page.evaluate(() => __atlas.getState().setMode('explode'))
    await wait(900)
    check((await page.evaluate(() => __scene.sectionPlanes[3].constant)) >= 1e5, 'leaving removes the cut')
    check((await page.evaluate(() => __atlas.getState().visible.join())) === seen0, 'leaving brings the hidden systems back')
    await open('light', 'en')
    await enter()
    await at('pca', 'left', 'calcarine', 2)
    await page.click('.co-more')
    await wait(600)
    await shot('20-light-en')
    await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true })
    await open('dark')
    await enter()
    await at('aca', 'left', 'paracentral', 20)
    await shot('21-phone')
  }
  check(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`)
} finally {
  await b.close()
}
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
