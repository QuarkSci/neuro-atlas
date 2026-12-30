import { rmSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { meshPacks } from './scripts/mesh-packs.mjs'

const src = path.resolve(import.meta.dirname, './src')

// The public site is built without the operating room and the camera features:
// their code is swapped for an empty module, their files are left out of dist.
const publicSite = process.env.VITE_SIMULATOR === 'off'
let outDir = ''
const dropSimulatorFiles: Plugin = {
  name: 'drop-simulator-files',
  apply: 'build',
  configResolved: (c) => {
    outDir = path.resolve(c.root, c.build.outDir)
  },
  closeBundle: () => {
    for (const d of ['or', 'models']) rmSync(path.join(outDir, d), { recursive: true, force: true })
  },
}

/** The privacy policy is written at build time (scripts/build-pages.mjs); in development the same page is served here. */
const devPrivacy: Plugin = {
  name: 'dev-privacy',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const m = /^(\/uz)?\/privacy\/?(\?.*)?$/.exec(req.url ?? '')
      if (!m) return next()
      const load = (f: string) => import(pathToFileURL(path.resolve(import.meta.dirname, 'scripts', f)).href)
      try {
        const [{ shell }, { privacyPage }] = await Promise.all([load('page-shell.mjs'), load('privacy.mjs')])
        res.setHeader('content-type', 'text/html; charset=utf-8')
        res.end(shell(privacyPage(m[1] ? 'uz' : 'en')))
      } catch (e) {
        next(e)
      }
    })
  },
}

export default defineConfig({
  // GitHub Pages serves the site under /<repo>/; the deploy workflow sets
  // this, local dev and any root-hosted deploy stay at '/'.
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), tailwindcss(), devPrivacy, meshPacks(), ...(publicSite ? [dropSimulatorFiles] : [])],
  resolve: {
    alias: [...(publicSite ? [{ find: '@/ui/simulator', replacement: `${src}/ui/simulator.none.tsx` }] : []), { find: '@', replacement: src }],
  },
  server: { port: 3019, host: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
})
