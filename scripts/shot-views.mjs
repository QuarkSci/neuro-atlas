// The view menu and the camera's way between views, used the way a person does: real clicks and drags, then the motion frame by frame.
//   NA_URL=http://localhost:3025/ node scripts/shot-views.mjs <dir>
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'

const dir = process.argv[2] ?? '.'
fs.mkdirSync(dir, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const check = (ok, text) => {
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`)
}
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal'],
  defaultViewport: { width: 1280, height: 800 },
})
const errors = []
async function open(theme, lang, view) {
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  if (view) await page.setViewport(view)
  await page.evaluateOnNewDocument(
    (theme, lang) => {
      localStorage.setItem('na:theme', theme)
      localStorage.setItem('na:lang', lang)
      localStorage.setItem('na:sidebar', '0')
    },
    theme,
    lang,
  )
  await page.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.__atlas?.getState().progress >= 100)
  await wait(1800)
  // Every frame of the camera, from now on.
  await page.evaluate(() => {
    const s = window.__scene
    window.__log = []
    const tick = () => {
      const o = s.camera.position.clone().sub(s.controls.target)
      window.__log.push({
        t: performance.now(),
        d: o.length(),
        u: o.normalize(),
        x: s.camera.view.offsetX,
        y: s.camera.view.offsetY,
        a: s.viewAngles(),
        cut: s.clipPlanes[0].constant,
      })
      requestAnimationFrame(tick)
    }
    tick()
  })
  return page
}
const cube = (page) => page.click('.view-group [aria-haspopup="menu"]')
/** The motion since the log was last cleared: widest turn and change of speed in one 60th of a second, closest approach. */
const motion = (page) =>
  page.evaluate(() => {
    const a = window.__log
    let turn = 0,
      jerk = 0,
      before = 0,
      shift = 0
    for (let i = 1; i < a.length; i++) {
      const w = ((a[i].u.angleTo(a[i - 1].u) * 57.3) / Math.max(8, a[i].t - a[i - 1].t)) * 16.7
      turn = Math.max(turn, w)
      jerk = Math.max(jerk, Math.abs(w - before))
      shift = Math.max(shift, Math.hypot(a[i].x - a[i - 1].x, a[i].y - a[i - 1].y))
      before = w
    }
    return { turn, jerk, shift, near: Math.min(...a.map((f) => f.d)) / Math.min(a[0].d, a.at(-1).d), end: a.at(-1).a }
  })
const clear = (page) => page.evaluate(() => (window.__log.length = 0))
try {
  const page = await open('dark', 'uz')
  await cube(page)
  await wait(1200)
  await page.screenshot({ path: `${dir}/1-menu.png` })

  const want = { front: [0, 3], lateral: [90, 3], top: [8, 82], back: [180, 3], right: [-90, 3], bottom: [5, -78], 'three-quarter': [51, 18] }
  for (const v of ['front', 'lateral', 'top', 'back', 'right', 'bottom', 'three-quarter']) {
    await clear(page)
    await page.click(`.vc [data-view="${v}"]`)
    if (v === 'back') {
      await wait(420)
      await page.screenshot({ path: `${dir}/2-on-the-way.png` })
    }
    await wait(1500)
    const m = await motion(page)
    const [r, u] = want[v]
    const off = Math.abs(((m.end.round - r + 540) % 360) - 180)
    const on = await page.$$eval('.vc [aria-checked="true"]', (e) => e.map((x) => x.dataset.view).join())
    check((off < 2 || Math.abs(u) > 75) && Math.abs(m.end.up - u) < 2 && on === v, `${v}: arrives, and its picture is the one lit`)
    const faces = await page.$$eval('.vc-face', (e) =>
      e
        .filter((x) => x.style.visibility === 'visible')
        .map((x) => x.textContent)
        .join(''),
    )
    const showing = { front: 'A', lateral: 'L', top: 'S', back: 'P', right: 'R', bottom: 'I', 'three-quarter': 'ALS' }[v]
    check([...showing].every((x) => faces.includes(x)) && faces.length <= 3, `${v}: the cube shows ${faces}`)
    check(m.turn < 6 && m.near > 0.98, `${v}: at most ${m.turn.toFixed(1)}° in a frame, never nearer than ${(m.near * 100).toFixed(0)} % of the way out`)
  }

  await page.click('.vc [data-view="front"]')
  await wait(1500)
  await clear(page)
  await page.click('.vc [data-view="lateral"]')
  await wait(330)
  await page.click('.vc [data-view="top"]')
  await wait(1700)
  const turned = await motion(page)
  check(
    turned.jerk < 1.5 && Math.abs(turned.end.up - 82) < 2,
    `another view asked for on the way: speed changes by at most ${turned.jerk.toFixed(1)}° per frame, and it gets there`,
  )

  await page.click('.vc [data-view="front"]')
  await wait(1500)
  const box = await (await page.$('.vc-stage')).boundingBox()
  const cx = box.x + box.width / 2,
    cy = box.y + 80
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx - 60, cy + 20, { steps: 12 })
  await page.mouse.up()
  await wait(500)
  const dragged = await motion(page)
  check(Math.abs(dragged.end.round) > 25, `dragging the cube turns the model: ${dragged.end.round.toFixed(0)}°, and does not count as a click on a face`)
  check((await page.evaluate(() => getSelection().toString())) === '', 'the drag selects no text')
  await page.screenshot({ path: `${dir}/3-dragged.png` })
  await page.click('.vc [data-view="front"]')
  await wait(1500)
  await page.mouse.click(cx, cy)
  await wait(300)
  await page.click('.vc [data-view="lateral"]')
  await wait(1500)
  await page.mouse.click(cx, cy)
  await wait(1200)
  check(Math.abs((await motion(page)).end.round - 90) < 2, 'a click on the face in front keeps that view')

  // The model takes a drag in the middle of the way, and the camera must not be pulled on.
  await page.click('.vc [data-view="back"]')
  await wait(350)
  await page.mouse.move(500, 420)
  await page.mouse.down()
  const at = await page.evaluate(() => window.__scene.viewAngles().round)
  await page.mouse.move(520, 420, { steps: 3 })
  // The drag itself coasts to a stop; the abandoned glide would have gone on to the back of the head.
  await wait(1300)
  const held = await page.evaluate(() => window.__scene.viewAngles().round)
  await wait(400)
  const later = await page.evaluate(() => window.__scene.viewAngles().round)
  check(
    Math.abs(held - later) < 0.3 && Math.abs(held - at) < 15,
    `taking hold of the model ends the glide: ${at.toFixed(0)}° when taken, ${held.toFixed(0)}° after a small drag, still ${later.toFixed(0)}° later`,
  )
  await page.mouse.up()

  await page.evaluate(() => window.__atlas.getState().setCutaway(true))
  await wait(900)
  await cube(page)
  await wait(900)
  const mm = await page.evaluate(() => window.__atlas.getState().clip.sagittal.mm)
  await clear(page)
  await page.click('.vc [data-view="front"]')
  await wait(1700)
  const cut = await page.evaluate(() => ({
    steps: new Set(window.__log.map((f) => f.cut.toFixed(1))).size,
    on: window.__atlas.getState().cutaway,
    mm: window.__atlas.getState().clip.sagittal.mm,
  }))
  check(!cut.on && cut.steps > 8 && cut.mm === mm, `the cutaway closes in ${cut.steps} steps and remembers its place (${cut.mm} mm)`)
  await page.close()

  const light = await open('light', 'en')
  await cube(light)
  await wait(1000)
  await light.click('.vc [data-view="lateral"]')
  await wait(1600)
  await light.screenshot({ path: `${dir}/4-light-en.png` })
  await light.evaluate(() => window.__atlas.getState().setExplode(1))
  await wait(1800)
  check((await light.$$eval('.vc button:disabled', (e) => e.length)) === 6, 'laid out flat, only the front view is offered')
  await light.close()

  const phone = await open('dark', 'uz', { width: 390, height: 800, isMobile: true, hasTouch: true })
  await phone.tap('.view-group [aria-haspopup="menu"]')
  await wait(1200)
  await phone.screenshot({ path: `${dir}/5-phone.png` })
  const fit = await phone.evaluate(() => {
    const r = document.querySelector('.view-menu').getBoundingClientRect()
    return { left: r.left, right: r.right, bottom: r.bottom }
  })
  check(fit.left >= 0 && fit.right <= 390 && fit.bottom <= 800, `phone: menu inside the screen (${fit.left.toFixed(0)}–${fit.right.toFixed(0)}, down to ${fit.bottom.toFixed(0)})`)

  await phone.tap('.vc [data-view="top"]')
  await wait(1500)
  check(!(await phone.$('.view-menu')) && Math.abs((await motion(phone)).end.up - 82) < 2, 'phone: choosing a view closes the menu, which would cover the model')
  await phone.close()

  const calm = await browser.newPage()
  await calm.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await calm.goto(process.env.NA_URL ?? 'http://localhost:3019/', { waitUntil: 'networkidle0' })
  await calm.waitForFunction(() => window.__atlas?.getState().progress >= 100)
  await wait(1500)
  await calm.evaluate(() => window.__atlas.getState().setView('back'))
  await wait(120)
  check(Math.abs(Math.abs(await calm.evaluate(() => window.__scene.viewAngles().round)) - 180) < 1, 'with reduced motion asked for, the view changes at once')
} finally {
  await browser.close()
}
check(!errors.length, `page errors: ${errors.length} ${errors[0] ?? ''}`)
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
