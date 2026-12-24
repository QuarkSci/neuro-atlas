// MRI in three planes, the corridor and the stroke, reached from anywhere.
//   NA_URL=http://localhost:3025/ node scripts/shot-use.mjs <dir> [mri|plan|places]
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
  const open = async (theme = 'dark', lang = 'uz') => {
    await page.evaluateOnNewDocument((t, l) => (localStorage.setItem('na:lang', l), localStorage.setItem('na:theme', t)), theme, lang)
    await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0', timeout: 120000 })
    await page.waitForFunction(() => window.__atlas?.getState().progress >= 100 && window.__scene, { timeout: 120000 })
    await wait(1000)
  }
  await open()
  const shot = (n) => page.screenshot({ path: `${dir}/${n}.png` })
  const pick = async (id) => {
    await page.evaluate((i) => {
      __atlas.getState().setMode('explode')
      __atlas.getState().selectParts([i], { kind: 'part', id: i })
    }, id)
    await page.waitForSelector('.inspector.open .use-row')
    await wait(700)
  }
  const use = (where, what) => page.evaluate((w, x) => document.querySelector(`${w} [data-use="${x}"]`).click(), where, what)
  const mriOpen = () => page.waitForFunction(() => document.querySelectorAll('.mv-plane').length === 3, { timeout: 40000 })
  const corridorReady = () => page.waitForFunction(() => __corridor.getState().path && !__corridor.getState().aim, { timeout: 60000 })
  const strokeReady = () => page.waitForFunction(() => __stroke.getState().status === 'ready' && __scene.tissueState === 'ready', { timeout: 60000 })
  const mode = () => page.evaluate(() => __atlas.getState().mode)

  if (!only || only === 'mri') {
    await pick('g-left-putamen')
    await shot('1-inspector')
    for (const [n, id] of [
      ['2-mri-putamen', 'g-left-putamen'],
      ['3-mri-precentral', 'g-right-precentral-gyrus'],
      ['4-mri-artery', 'g-trunk-of-basilar-artery'],
    ]) {
      await pick(id)
      const t0 = Date.now()
      await use('.inspector', 'mri')
      await page.waitForSelector('.mv-plane .mv-area', { timeout: 40000 })
      const ms = Date.now() - t0
      await wait(600)
      const r = await page.evaluate(() => ({ areas: document.querySelectorAll('.mv-area').length, foot: document.querySelector('.mv-read').innerText.replace(/\n/g, ' | ') }))
      check(r.areas === 3, `${id}: marked in ${r.areas}/3 planes, ${ms} ms; ${r.foot}`)
      await shot(n)
      if (n[0] === '2') {
        const drag = await page.evaluate(async () => {
          const v = document.querySelectorAll('.mv-view')[0]
          const q = v.getBoundingClientRect()
          const t = []
          v.setPointerCapture = () => {}
          for (let i = 0; i < 40; i++) {
            const a = performance.now()
            v.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 1, clientX: q.left + 100 + i * 3, clientY: q.top + 150 + i * 2 }))
            await new Promise(requestAnimationFrame)
            t.push(performance.now() - a)
          }
          return t.sort((x, y) => x - y)[20]
        })
        check(drag < 40, `dragging: ${drag.toFixed(1)} ms per step (middle value)`)
      }
      await page.keyboard.press('Escape')
      await wait(500)
    }
  }

  if (!only || only === 'plan') {
    // The stroke on the scan: size against the model, side, and the slider.
    for (const [n, a, s, br, side] of [
      ['5-mri-mca', 'mca', 'left', 'central', -1],
      ['6-mri-pca', 'pca', 'right', 'calcarine', 1],
      ['7-mri-pica', 'pica', 'left', 'main', -1],
    ]) {
      await page.evaluate(() => __atlas.getState().setMode('stroke'))
      await strokeReady()
      await page.evaluate((a, s, br) => __stroke.setState({ artery: a, side: s, branch: br, mm: 0, part: null }), a, s, br)
      await wait(700)
      await page.click('.stroke-panel .st-mri')
      await mriOpen()
      await page.waitForSelector('.mv-lost', { timeout: 40000 })
      await wait(500)
      const r = await page.evaluate(
        async (a, s, br) => {
          const S = await import('/src/data/stroke.ts')
          await S.loadTree()
          const P = await import('/src/scene/mriPlan.ts')
          const c = S.place(a, s, br, 0)
          const l = P.lostOnScan(await P.loadFed(), c.first, c.last)
          return {
            model: S.effect(a, s, c).ml,
            scan: l.ml,
            x: l.centre[0],
            planes: document.querySelectorAll('.mv-lost').length,
            name: document.querySelector('[aria-label$=", MRI"]')?.getAttribute('aria-label'),
          }
        },
        a,
        s,
        br,
      )
      check(
        r.planes === 3 && Math.sign(r.x) === side && r.scan / r.model > 0.75 && r.scan / r.model < 1.15,
        `${a} ${s}: ${r.model.toFixed(0)} ml on the model, ${r.scan.toFixed(0)} ml on the scan, x ${r.x}, ${r.planes}/3 planes, "${r.name}"`,
      )
      await shot(n)
      const area = () => page.evaluate(() => document.querySelector('.mv-lost')?.getAttribute('d').length ?? 0)
      const big = await area()
      await page.evaluate(() => __stroke.getState().setMm(60))
      await wait(600)
      const small = await area()
      check(small !== big, `moving the clot redraws the area (${big} -> ${small})`)
      await page.keyboard.press('Escape')
      await wait(500)
    }
    // The corridor on the scan ends in the chosen structure as the scan has it.
    for (const id of ['g-left-thalamus', 'g-right-hippocampus-proper', 'g-left-putamen', 'g-right-cerebellum', 'g-left-pons', 'g-right-middle-frontal-gyrus', 'g-left-insula']) {
      await pick(id)
      await use('.inspector', 'corridor')
      await corridorReady()
      await wait(900)
      const r = await page.evaluate(async (id) => {
        const V = await import('/src/scene/mriVolume.ts')
        const P = await import('/src/scene/mriPlan.ts')
        const D = await import('/src/data/mriVolume.ts')
        const labels = await V.loadLabels()
        const p = __corridor.getState().path
        const l = P.lineOnScan(p, V.regionOf([id], labels), labels)
        return {
          model: p.length,
          scan: l.length,
          end: D.partOfLabel(V.labelAt(labels, l.target), l.target[0]),
          moved: Math.hypot(...P.toScan(p.target).map((v, i) => v - l.target[i])),
        }
      }, id)
      check(
        String(r.end).split(',')[0] === id && Math.abs(r.scan - r.model) < 14,
        `${id}: ends in ${r.end}; ${r.model.toFixed(0)} mm on the model, ${r.scan.toFixed(0)} mm on the scan; end moved ${r.moved.toFixed(1)} mm`,
      )
      if (!/thalamus|hippo/.test(id)) continue
      await page.click('.corridor-panel .st-mri')
      await mriOpen()
      await page.waitForSelector('.mv-way', { timeout: 40000 })
      await page.evaluate(() => __corridor.getState().setAt(0.5))
      await wait(700)
      check((await page.evaluate(() => document.querySelectorAll('.mv-target').length)) === 3, 'line and target in all three planes')
      await shot(`8-mri-way-${id.slice(2)}`)
      await page.keyboard.press('Escape')
      await wait(500)
    }
  }

  if (!only || only === 'places') {
    // Search: each row offers the uses.
    const search = async (q) => {
      await page.evaluate(() => __atlas.getState().setMode('explode'))
      await page.evaluate(() => __atlas.getState().setPanel(null))
      await wait(200)
      await page.evaluate(() => __atlas.getState().setPanel('search'))
      await page.waitForSelector('.search-input input', { timeout: 5000 })
      await wait(500)
      await page.evaluate(() => {
        const i = document.querySelector('.search-input input')
        i.focus()
        i.select()
      })
      await page.keyboard.type(q)
      await wait(700)
    }
    await search('putamen')
    await page.hover('.search-row')
    await wait(300)
    await shot('9-search')
    check(!!(await page.$('.search-row [data-use="mri"]')), 'search rows carry the buttons')
    await use('.search-row', 'mri')
    await mriOpen()
    check((await page.$$('.mv-area')).length > 0, 'search -> MRI')
    await page.keyboard.press('Escape')
    await wait(500)
    await search('putamen')
    await use('.search-row', 'corridor')
    await corridorReady()
    check((await mode()) === 'corridor', 'search -> corridor')
    await search('putamen')
    await use('.search-row', 'stroke')
    await strokeReady()
    check((await mode()) === 'stroke', 'search -> stroke')
    // A stroke stays open in 3D: the MRI of another structure must not draw it.
    await search('pons')
    await use('.search-row', 'mri')
    await mriOpen()
    await page.waitForSelector('.mv-area', { timeout: 20000 })
    await wait(600)
    check((await mode()) === 'explode' || !(await page.$('.mv-lost')), 'another structure on the MRI: no stroke over it')
    await page.evaluate(() => {
      __mri.getState().close()
      __atlas.getState().setMode('stroke')
      __mri.getState().show(['g-left-pons'], 'pons')
    })
    await page.waitForSelector('.mv-area', { timeout: 20000 })
    await wait(800)
    check(!(await page.$('.mv-lost')), 'the same with the stroke section open')
    await page.keyboard.press('Escape')
    await wait(500)
    // Lesson.
    for (const what of ['mri', 'corridor', 'stroke']) {
      await page.evaluate(async () => {
        __atlas.getState().setMode('learn')
        const { LESSONS } = await import('/src/data/lessons/index.ts')
        __atlas.getState().setLesson(LESSONS[1].id)
      })
      await wait(1200)
      for (let i = 0; i < 12 && !(await page.$(`.lesson-use [data-use="${what}"]`)); i++) {
        await page.evaluate(() => __atlas.getState().setLessonStep(__atlas.getState().lessonStep + 1))
        await wait(300)
      }
      if (what === 'mri') await shot('10-lesson')
      const there = await page.$(`.lesson-use [data-use="${what}"]`)
      check(!!there, `lesson has the ${what} button`)
      if (!there) continue
      await use('.lesson-use', what)
      if (what === 'mri') await mriOpen()
      else await page.waitForFunction((m) => __atlas.getState().mode === m, { timeout: 20000 }, what)
      await wait(what === 'mri' ? 500 : 1500)
      check(true, `lesson -> ${what}`)
      await page.keyboard.press('Escape')
      await wait(400)
    }
    // Section: a structure picked on the plate.
    for (const what of ['mri', 'corridor', 'stroke']) {
      await page.evaluate(async () => {
        const { SECTIONS } = await import('/src/data/sections/index.ts')
        __atlas.getState().openSection((SECTIONS.find((x) => /^T1$/i.test(x.id)) ?? SECTIONS[0]).id)
      })
      await page.waitForSelector('.sv-svg [data-id]', { timeout: 20000 })
      await wait(900)
      // The first structure of the plate that offers this use.
      const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('.sv-svg [data-id]')].map((g) => g.dataset.id))])
      let got = null
      for (const id of ids) {
        await page.evaluate((i) => document.querySelector(`.sv-svg [data-id="${i}"] path, .sv-svg [data-id="${i}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true })), id)
        await wait(120)
        if (await page.$(`.sv-detail [data-use="${what}"]`)) {
          got = id
          break
        }
      }
      check(!!got, `section: ${got} offers ${what}`)
      if (!got) continue
      if (what === 'mri') await wait(500).then(() => shot('11-section'))
      await use('.sv-detail', what)
      if (what === 'mri') await mriOpen()
      else await page.waitForFunction((m) => __atlas.getState().mode === m && !__atlas.getState().sectionId, { timeout: 20000 }, what)
      await wait(what === 'mri' ? 600 : 1500)
      if (what === 'mri') await shot('12-section-mri')
      check(
        what !== 'mri' ||
          (await page.waitForSelector('.mv-area', { timeout: 20000 }).then(
            () => true,
            () => false,
          )),
        `section -> ${what}${what === 'mri' ? ', marked' : ''}`,
      )
      await page.keyboard.press('Escape')
      await wait(500)
      if (what === 'mri') check(await page.evaluate(() => !!__atlas.getState().sectionId), 'closing the MRI leaves the section open')
      await page.evaluate(() => __atlas.getState().openSection(null))
      await wait(400)
    }
    check(!errors.length, `page errors so far: ${errors.slice(0, 3).join(' | ') || 'none'}`)
  }
  check(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`)
} finally {
  await b.close()
}
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
