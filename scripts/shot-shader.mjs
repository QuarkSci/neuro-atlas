#!/usr/bin/env node
/**
 * Acceptance & screenshot script for AG-23 (wet-tissue shader).
 *
 * Launches headless Chrome against the standalone `scripts/shader-demo.html`, verifies
 * Three.js invariants (`clearcoat === 0`, shared `clippingPlanes` array untouched, 0 shader errors),
 * captures dark + light screenshots of all 5 presets plus a clipping-plane verification shot,
 * and measures demo frame time / FPS.
 *
 * Usage:
 *   NA_URL=http://localhost:3020/ node scripts/shot-shader.mjs [--out docs/handoff/AG-23] [--each] [--gpu]
 */
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const args = process.argv.slice(2)
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : def
}
const has = (name) => args.includes(`--${name}`)

const baseUrl = (opt('url', process.env.NA_URL ?? 'http://localhost:3020/') || '').replace(/\/?$/, '/')
const outDir = opt('out', 'docs/handoff/AG-23')
const each = has('each')
const useGpu = has('gpu')
const width = +opt('w', 960)
const height = +opt('h', 540)

fs.mkdirSync(outDir, { recursive: true })

const launchArgs = ['--no-sandbox', '--hide-scrollbars']
if (!useGpu) {
  launchArgs.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader')
}

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: launchArgs,
})

const errors = []
try {
  const page = await browser.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`)
  })

  await page.goto(`${baseUrl}scripts/shader-demo.html?spin=0`, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => Boolean(window.__shaderDemo), { timeout: 20000 })
  await new Promise((r) => setTimeout(r, 400))

  const invariants = await page.evaluate(() => window.__shaderDemo.verifyInvariants())

  const shots = []
  async function snap(name, theme, preset, clip, shadow = false) {
    await page.evaluate(
      (th, pr, cl, sh) => {
        window.__shaderDemo.setTheme(th)
        window.__shaderDemo.setPreset(pr)
        window.__shaderDemo.setClip(cl)
        window.__shaderDemo.setShadowBlocker(sh)
        window.__shaderDemo.setRotation(0.35)
      },
      theme,
      preset,
      clip,
      shadow,
    )
    await new Promise((r) => setTimeout(r, 180))
    const file = path.join(outDir, `${name}.png`)
    await page.screenshot({ path: file })
    shots.push(file)
  }

  await snap('presets-dark', 'dark', 'all', false, false)
  await snap('presets-light', 'light', 'all', false, false)
  await snap('clip-check-dark', 'dark', 'all', true, false)
  await snap('shadow-check-dark', 'dark', 'all', false, true)

  if (each) {
    for (const p of ['cortex', 'pia', 'vessel', 'dura', 'skin']) {
      await snap(`${p}-dark`, 'dark', p, false)
      await snap(`${p}-light`, 'light', p, false)
    }
  }

  // Benchmark demo FPS with all 5 presets visible and animating.
  await page.evaluate(() => {
    window.__shaderDemo.setTheme('dark')
    window.__shaderDemo.setPreset('all')
    window.__shaderDemo.setClip(false)
    window.__shaderDemo.setSpin(true)
  })
  const perf = await page.evaluate(() => window.__shaderDemo.measureFrames(60))

  const report = {
    url: `${baseUrl}scripts/shader-demo.html`,
    renderer: useGpu ? 'hardware-gpu' : 'swiftshader-headless',
    invariants,
    perf,
    errors,
    shots,
  }
  console.log(JSON.stringify(report, null, 2))

  if (errors.length > 0 || !invariants.clearcoatZero || !invariants.clippingPreserved || !invariants.presetsCovered) {
    process.exitCode = 1
  }
} finally {
  await browser.close()
}
