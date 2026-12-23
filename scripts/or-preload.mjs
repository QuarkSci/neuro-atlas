// Preload for the headless scripts: long timeouts, and the Mac's own GPU with NA_GPU=1 (several times faster than the software rasterizer).
//   NA_GPU=1 node --import ./scripts/or-preload.mjs scripts/shot-or.mjs <out>
import puppeteer from 'puppeteer-core'

const launch = puppeteer.launch.bind(puppeteer)
puppeteer.launch = async (o = {}) => {
  let args = o.args ?? []
  if (process.env.NA_GPU) args = ['--use-angle=metal', '--enable-gpu', ...args.filter((a) => !/swiftshader|use-gl|use-angle|enable-gpu/.test(a))]
  const browser = await launch({ ...o, args, protocolTimeout: 900000 })
  const newPage = browser.newPage.bind(browser)
  browser.newPage = async (...a) => {
    const page = await newPage(...a)
    page.setDefaultNavigationTimeout(180000)
    return page
  }
  return browser
}
