#!/usr/bin/env node
/**
 * The crease shadows sit on the model they were computed for: after the picture slides (AI panel opened or closed,
 * window resized) the frame on screen must equal one with the shadows computed afresh.
 * Phones draw no crease shadows, so there is nothing to check there.
 * NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/audit-shadow.mjs [dir for pictures]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const dir = process.argv[2]
if (dir) mkdirSync(dir, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--hide-scrollbars'],
})
for (const [name, theme, vp] of [
  ['light', 'light', { width: 1280, height: 860 }],
  ['dark', 'dark', { width: 1280, height: 860 }],
]) {
  const p = await (await b.createBrowserContext()).newPage()
  await p.setViewport(vp)
  await p.evaluateOnNewDocument((t) => localStorage.setItem('na:theme', t), theme)
  await p.goto(process.env.NA_URL ?? 'http://localhost:3025/')
  await p.waitForFunction(() => window.__atlas?.getState().progress >= 100 && window.__scene?.aoPipe && window.__scene.aoKey, { timeout: 60000 })
  const frame = () => p.screenshot({ encoding: 'base64' })
  const step = async (what, act) => {
    await act()
    await wait(1800)
    const seen = await frame()
    await p.evaluate(() => ((__scene.aoKey = ''), (__scene.dirty = true)))
    await wait(500)
    const fresh = await frame()
    const off = await p.evaluate(
      async (a, c) => {
        const px = async (s) => {
          const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob())
          const g = new OffscreenCanvas(i.width, i.height).getContext('2d')
          g.drawImage(i, 0, 0)
          return g.getImageData(0, 0, i.width, i.height).data
        }
        const [x, y] = [await px(a), await px(c)]
        let n = 0
        for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 24) n++
        return (100 * n) / (x.length / 4)
      },
      seen,
      fresh,
    )
    const ok = off < 0.1
    if (!ok) bad++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${what}, ${off.toFixed(2)} % of the picture differs from a fresh one`)
    if (dir) writeFileSync(`${dir}/${name}-${what.replaceAll(' ', '-')}.png`, Buffer.from(seen, 'base64'))
  }
  await step('at rest', () => {})
  await step('panel open', () => p.evaluate(() => __ai.setState({ open: true })))
  await step('panel closed', () => p.evaluate(() => __ai.setState({ open: false })))
  if (name === 'light') await step('window narrower', () => p.setViewport({ width: 1000, height: 860 }))
  await p.close()
}
await b.close()
console.log(bad ? `${bad} failed` : '0 failed')
process.exit(bad ? 1 : 0)
