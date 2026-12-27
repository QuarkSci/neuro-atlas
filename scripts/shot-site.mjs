// The finished public site, used as a visitor does: no test hooks, only real buttons.
//   node scripts/shot-site.mjs <url> <dir> [--phone] [--light]
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
const [url, dir] = process.argv.slice(2)
const phone = process.argv.includes('--phone')
const theme = process.argv.includes('--light') ? 'light' : 'dark'
fs.mkdirSync(dir, { recursive: true })
let bad = 0
// GitHub's servers can be slow from here (0.2 MB/s measured): wait for the files, do not fail on them.
const PATIENCE = 200000
const check = (ok, text) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--no-sandbox'] })
const p = await b.newPage()
const errors = []
const failed = []
let requests = 0
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => ['error', 'warn'].includes(m.type()) && /Could not load|No mesh|error|shader|WebGL/i.test(m.text()) && errors.push(m.text()))
p.on('response', (r) => (requests++, r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`)))
p.on('requestfailed', (r) => r.failure()?.errorText !== 'net::ERR_ABORTED' && failed.push(`${r.failure()?.errorText} ${r.url()}`))
await p.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 800 })
await p.evaluateOnNewDocument((t) => (localStorage.setItem('na:lang', 'uz'), localStorage.setItem('na:theme', t)), theme)
const shot = async (n) => (await wait(500), p.screenshot({ path: `${dir}/${n}.png` }))
const has = (s) => p.evaluate((s) => !!document.querySelector(s), s)
const click = async (s) => {
  await p.waitForSelector(s, { timeout: 20000 })
  await p.evaluate((s) => document.querySelector(s).click(), s)
  await wait(700)
}
/** Presses the first visible button whose text or label starts with one of these. */
const press = async (box, ...names) => {
  const ok = await p.evaluate(
    (box, names) => {
      const x = [...document.querySelectorAll(`${box} button, ${box} [role=button]`)].find(
        (x) => x.offsetParent && names.some((n) => x.textContent.trim().startsWith(n) || (x.getAttribute('aria-label') ?? '').startsWith(n)),
      )
      x?.scrollIntoView({ block: 'center' })
      x?.click()
      return !!x
    },
    box,
    names,
  )
  if (!ok) throw new Error(`no button "${names}" in ${box}`)
  await wait(700)
}
/** How much of the middle of the picture is not plain background. */
const drawn = async () => {
  const s = await p.screenshot({ encoding: 'base64' })
  return p.evaluate(async (s) => {
    const im = new Image()
    im.src = `data:image/png;base64,${s}`
    await im.decode()
    const c = Object.assign(document.createElement('canvas'), { width: 200, height: 200 })
    const g = c.getContext('2d')
    g.drawImage(im, im.width * 0.3, im.height * 0.25, im.width * 0.4, im.height * 0.4, 0, 0, 200, 200)
    const d = g.getImageData(0, 0, 200, 200).data
    const v = new Set()
    for (let i = 0; i < d.length; i += 4) v.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3))
    return v.size
  }, s)
}
const step = async (name, f) => {
  const e0 = errors.length
  const f0 = failed.length
  try {
    const note = await f()
    check(errors.length === e0 && failed.length === f0, `${name}${note ? `: ${note}` : ''}`)
  } catch (e) {
    check(false, `${name}: ${e.message}`)
    await p.screenshot({ path: `${dir}/FAIL-${name.replace(/\W+/g, '-')}.png` })
  }
}
const dockOpen = async () => {
  if (await has('.dock-pill')) await click('.dock-pill')
}
try {
  await step('the atlas loads', async () => {
    const t0 = Date.now()
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.waitForSelector('.loading', { timeout: 20000 }).catch(() => {})
    await p.waitForFunction(() => !document.querySelector('.loading') && !document.querySelector('.bar-icon[data-opens="cutaway"]')?.disabled, { timeout: PATIENCE })
    const ms = Date.now() - t0
    await wait(2500)
    const n = await drawn()
    if (n < 60) throw new Error(`empty picture (${n} colours)`)
    await shot('1-atlas')
    return `${(ms / 1000).toFixed(1)} s, ${requests} files, ${n} colours`
  })
  await step('no operating room, no camera', async () => {
    if (await has('[data-opens="or"], .or-button')) throw new Error('its button is there')
    await click('[data-opens="hands"]')
    const text = await p.evaluate(() => document.body.innerText)
    await shot('2-menu')
    await click('[data-opens="hands"]')
    const m = text.match(/operatsiya xona|kamera|operating room/i)
    if (m) throw new Error(`the text "${m[0]}" is there`)
  })
  await step('cut with real tissue', async () => {
    await click('[data-opens="cutaway"]')
    await wait(3500)
    const n = await drawn()
    await shot('3-cut')
    if (n < 60) throw new Error(`empty picture (${n})`)
    await click('[data-opens="cutaway"]')
  })
  await step('depth', async () => {
    await dockOpen()
    await press('.bottom-dock', 'Chuqurlik')
    await wait(1200)
    await shot('4-depth')
  })
  await step('corridor', async () => {
    await dockOpen()
    await click('.bottom-dock [data-opens="corridor"]')
    await wait(6000)
    const t = await p.evaluate(() => document.querySelector('.corridor-panel, [class*="co-"]')?.innerText.slice(0, 60).replace(/\n/g, ' '))
    await shot('5-corridor')
    return t
  })
  await step('stroke and its MRI over time', async () => {
    await dockOpen()
    await click('.bottom-dock [data-opens="stroke"]')
    await p.waitForFunction(() => document.querySelector('.st-mri') && !document.querySelector('.st-mri').disabled, { timeout: PATIENCE })
    await wait(2500)
    await shot('6-stroke')
    await click('.st-mri')
    await p.waitForFunction(() => document.querySelectorAll('.mv-plane canvas').length >= 1, { timeout: PATIENCE })
    await wait(2500)
    const n = await p.evaluate(() => {
      const c = document.querySelector('.mv-plane canvas')
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let s = 0
      for (let i = 0; i < d.length; i += 4) s += d[i] > 40
      return s / (c.width * c.height)
    })
    await shot('7-stroke-mri')
    if (n < 0.1) throw new Error(`the scan is empty (${n.toFixed(2)})`)
    await p.keyboard.press('Escape')
    await wait(800)
    if (await has('.mv-plane')) throw new Error('the scan does not close')
  })
  await step('study: a section with its real slice, MRI and a lesion', async () => {
    await p.evaluate(() => document.querySelectorAll('.tab-group .tab')[1].click())
    await wait(1200)
    // On a phone the topics wait behind their own button.
    if (await has('.dock-pill[data-opens~="topics"]')) await click('.dock-pill[data-opens~="topics"]')
    await shot('8-study')
    const opened = await p.evaluate(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms))
      const box = '.sidebar'
      const find = () => [...document.querySelectorAll(`${box} button`)].find((x) => /(^|\s)B5(\s|$|\W)/.test(x.textContent) || /ichki kapsula/i.test(x.textContent))
      if (!find())
        for (const h of document.querySelectorAll(`${box} [aria-expanded="false"]`)) {
          h.click()
          await w(400)
          if (find()) break
        }
      const x = find()
      x?.click()
      return x?.textContent ?? [...document.querySelectorAll(`${box} button`)].map((x) => x.textContent.slice(0, 24)).join(' | ')
    })
    await p.waitForSelector('.section-viewer .sv-svg, .section-viewer svg', { timeout: 15000 }).catch(() => {
      throw new Error(`section not opened: ${opened}`)
    })
    await wait(800)
    await shot('9-section')
    for (const v of ['Real', 'MRI']) {
      await press('.section-viewer .sv-views', v)
      await wait(500)
      await p.waitForFunction(() => !/kesilmoqda|yuklan/.test(document.querySelector('.section-viewer').innerText), { timeout: PATIENCE })
      await wait(1000)
      const numbers = await p.evaluate(() => document.querySelectorAll('.section-viewer image, .section-viewer img').length)
      if (!numbers) throw new Error(`${v}: no picture`)
      await shot(`10-section-${v}`)
    }
    await press('.section-viewer', 'Shikastlanish')
    await shot('11-lesion')
    return opened.slice(0, 50)
  })
} finally {
  check(errors.length === 0, `no errors${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' || ').slice(0, 500)}` : ''}`)
  check(failed.length === 0, `no failed files${failed.length ? ` (${failed.length}): ${failed.slice(0, 4).join(' | ')}` : ` of ${requests}`}`)
  await b.close()
}
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
