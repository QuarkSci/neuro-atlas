#!/usr/bin/env node
/**
 * A buried structure is seen through the brain: the cortex turns to glass when something deep is selected, by hand or by
 * the AI, stays as it is for a gyrus, and comes back whole afterwards. The structure stands clear of the panels.
 * NA_URL=http://localhost:3026/ scripts/or-lock.sh node scripts/audit-see.mjs [dir for pictures]
 */
import { mkdirSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const dir = process.argv[2]
if (dir) mkdirSync(dir, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const say = (ok, what, more = '') => (ok || bad++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? ` (${more})` : ''}`))
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--hide-scrollbars'],
})

const open = async (theme, vp) => {
  const p = await (await b.createBrowserContext()).newPage()
  p.on('pageerror', (e) => say(false, 'page error', e.message))
  await p.setViewport(vp)
  await p.evaluateOnNewDocument((t) => (localStorage.setItem('na:theme', t), localStorage.setItem('na:lang', 'uz')), theme)
  await p.goto(process.env.NA_URL ?? 'http://localhost:3026/')
  await p.waitForFunction(() => window.__atlas?.getState().progress >= 100 && window.__scene, { timeout: 60000 })
  await wait(1200)
  return p
}
const pick = (p, id) =>
  p.evaluate(async (id) => {
    const D = await import('/src/data/index.ts')
    const A = __atlas.getState()
    if (!id) return A.clearSelection()
    const ids = D.CONCEPT_BY_ID.has(id) ? D.conceptLeafIds(id) : [id]
    A.selectParts(ids, D.CONCEPT_BY_ID.has(id) ? { kind: 'concept', id } : { kind: 'part', id })
  }, id)
/** Fades and glides at rest, whatever they are heading for. */
const rest = async (p) => {
  await wait(250)
  await p.waitForFunction(
    () => {
      const S = __scene
      const here = __atlas.getState().selected.every((id) => S.byId.has(id))
      return here && S.see === +S.seeing && !S.glide && (S.buriedAt || !S.seeKey)
    },
    { timeout: 25000 },
  )
  await wait(450)
}
const state = (p) =>
  p.evaluate(() => {
    const S = __scene
    const sel = __atlas.getState().selected
    const free = S.insets()
    const at = S.screenPoint(sel)
    // The whole brain's outline on screen.
    const xs = [],
      ys = []
    const V = S.camera.position.constructor
    for (const x of S.parts.filter((q) => q.layer === 'gross' && q.system === 'telencephalon')) {
      const pos = x.mesh.geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i += 60) {
        const v = new V().fromBufferAttribute(pos, i).project(S.camera)
        xs.push(((v.x + 1) * innerWidth) / 2)
        ys.push(((1 - v.y) * innerHeight) / 2)
      }
    }
    return {
      see: S.see,
      on: S.parts.filter((x) => x.mesh.visible).length,
      stray: S.parts.filter((x) => x.mesh.visible && !sel.includes(x.id)).length,
      faded: S.parts.filter((x) => x.mesh.visible && (x.mesh.material.opacity < 1 || x.mesh.material.transparent)).length,
      ghost: !!S.seeView?.outer.group.visible,
      at,
      free: { l: free.left, r: innerWidth - free.right, t: free.top, b: innerHeight - free.bottom },
      brain: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(Math.round),
      list: [...document.querySelectorAll('.neighbours button')].map((x) => x.innerText.replace('\n', ' ')),
    }
  })
const clear = (s) => s.at && s.at.x > s.free.l && s.at.x < s.free.r && s.at.y > s.free.t && s.at.y < s.free.b
const shot = (p, name) => dir && p.screenshot({ path: `${dir}/${name}.png` })

const desk = async () => {
  const p = await open('light', { width: 1280, height: 800 })
  const whole = await state(p)
  await pick(p, 'red-nucleus')
  await wait(130)
  await shot(p, 'light-halfway')
  await rest(p)
  let s = await state(p)
  await shot(p, 'light-red-nucleus')
  say(s.see === 1 && s.ghost && !s.stray, 'red nucleus: the brain is see-through', `${s.on} solid`)
  say(clear(s), 'red nucleus: clear of the panels', JSON.stringify([s.at, s.free]))
  say(s.list[0]?.includes('ora modda'), 'red nucleus: the substantia nigra is its first neighbour', s.list.join(' | '))
  await p.evaluate(() => document.querySelector('.neighbours button').click())
  await rest(p)
  s = await state(p)
  say(s.see === 1 && s.on === 1, 'a neighbour chosen from the list is seen through too', `${s.on} solid`)
  await pick(p, 'g-left-precentral-gyrus')
  await rest(p)
  s = await state(p)
  say(s.see === 0 && !s.ghost && s.on === whole.on && !s.faded, 'a gyrus: the brain is whole again', `${s.on}/${whole.on}, ${s.faded} faded`)
  await pick(p, 'g-right-precentral-gyrus')
  await rest(p)
  say((await state(p)).see === 0, 'a gyrus on the far side: the brain stays whole')
  await pick(p, 'g-optic-chiasm')
  await rest(p)
  say((await state(p)).see === 1, 'optic chiasm from the side: see-through')
  await pick(p, null)
  await rest(p)
  s = await state(p)
  say(s.see === 0 && s.on === whole.on && !s.faded && !s.ghost, 'selection cleared: the brain is whole again', `${s.on}/${whole.on}`)
  say(Math.abs(s.brain[0] - whole.brain[0]) < 3 && Math.abs(s.brain[1] - whole.brain[1]) < 3, 'and stands where it stood', `${s.brain} / ${whole.brain}`)
  // An atlas that is fetched only now.
  await pick(p, 'j-vpl')
  await rest(p)
  s = await state(p)
  await shot(p, 'light-vpl')
  say(s.see === 1 && s.on === 2 && clear(s), 'VPL, fetched on demand: seen and clear of the panels', `${s.on} solid`)
  await p.evaluate(() => __atlas.getState().setIsolate(true))
  await rest(p)
  s = await state(p)
  say(s.see === 0 && s.on === 2 && !s.ghost, 'isolated: no glass', `${s.on} solid`)
  await p.evaluate(() => __atlas.getState().setIsolate(false))
  await rest(p)
  say((await state(p)).see === 1, 'and back')
  await p.evaluate(() => __atlas.getState().setInspectorOpen(false))
  await wait(400)
  await rest(p)
  s = await state(p)
  say(s.see === 1 && Math.abs((s.brain[0] + s.brain[1]) / 2 - (s.free.l + s.free.r) / 2) < 25, 'card closed: still seen, the brain back in the middle', `${s.brain}`)
  await p.evaluate(() => __atlas.setState({ peel: 0.4, mode: 'peel' }))
  await wait(900)
  s = await state(p)
  say(s.see === 0 && s.stray > 0, 'depth slider: its own picture', `${s.stray} others`)
  await p.evaluate(() => __atlas.setState({ peel: 0, mode: 'explode' }))
  await wait(900)
  // The reader has the cortex off already: the nuclei in plain view stay solid.
  await p.evaluate(() => {
    const a = __atlas.getState()
    __atlas.setState({ visible: a.visible.filter((v) => ['basal-ganglia', 'diencephalon', 'brainstem', 'cerebellum'].includes(v)) })
  })
  await pick(p, 'g-left-putamen')
  await rest(p)
  s = await state(p)
  say(s.see === 0 && s.stray > 10, 'cortex off, putamen in view: nothing fades', `${s.stray} others`)
  await pick(p, 'red-nucleus')
  await rest(p)
  s = await state(p)
  await shot(p, 'light-no-cortex')
  say(s.see === 1 && !s.stray, 'cortex off, red nucleus still hidden: seen through what is left')
}
const dark = async () => {
  const p = await open('dark', { width: 1280, height: 800 })
  await pick(p, 'j-vpl')
  await rest(p)
  const s = await state(p)
  await p.evaluate(() => document.querySelector('.neighbours')?.scrollIntoView({ block: 'end' }))
  await wait(150)
  await shot(p, 'dark-vpl')
  say(s.see === 1 && s.list.length === 5, 'dark: VPL seen, five neighbours', s.list.join(' | '))
}
const phone = async () => {
  const p = await open('light', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await pick(p, 'red-nucleus')
  await rest(p)
  const s = await state(p)
  await shot(p, 'phone-red-nucleus')
  say(s.see === 1 && clear(s), 'phone: red nucleus seen above the card', JSON.stringify([s.at, s.free]))
  say(s.brain[0] > 0 && s.brain[1] < 390 && s.brain[3] < s.free.b + 30, 'phone: the whole brain is above the card', `${s.brain}`)
  await pick(p, null)
  await rest(p)
  say((await state(p)).see === 0, 'phone: cleared')
}
await Promise.all([desk(), dark(), phone()].map((x) => x.catch((e) => say(false, 'crashed', e.message))))
await b.close()
console.log(bad ? `${bad} failed` : 'all ok')
process.exit(bad ? 1 : 0)
