import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Production API, used when VITE_API_BASE_URL isn't set (no local .env, or a
// deploy without it). This is the only place the default lives: setting it on
// process.env makes it reach both import.meta.env in code (src/api/baseUrl.ts)
// and %VITE_API_BASE_URL% in index.html, which Vite would otherwise leave as
// literal text.
const DEFAULT_API_BASE_URL = 'https://mtg-labels.fly.dev'

/** The profile `@game` stands for, so a build holds the one game `VITE_GAME` names. */
function gameProfile(game: string): string {
  const path = fileURLToPath(new URL(`./src/games/${game}/index.ts`, import.meta.url))
  if (!/^[a-z]+$/.test(game) || !existsSync(path)) {
    throw new Error(`Unknown VITE_GAME '${game}': there is no src/games/${game}/index.ts`)
  }
  return path
}

/**
 * Fills in index.html with the game's own text: `<!-- @game about.html -->` becomes the
 * `site/about.html` beside the profile. It is plain HTML in the page, not React, so
 * crawlers that don't run JavaScript can read it. Tests that import `index.html?raw` get
 * the filled-in page too.
 */
function gamePage(profile: string): Plugin {
  const site = resolve(dirname(profile), 'site')
  const page = resolve(import.meta.dirname, 'index.html')
  const fill = (html: string) =>
    html.replace(/<!-- @game ([\w.]+) -->/g, (_, file: string) =>
      readFileSync(resolve(site, file), 'utf8').trim()
    )
  return {
    name: 'game-page',
    enforce: 'pre',
    // Before Vite's own transforms, which fill in %VITE_API_BASE_URL%.
    transformIndexHtml: { order: 'pre', handler: fill },
    load(id) {
      if (id !== `${page}?raw`) return
      return `export default ${JSON.stringify(fill(readFileSync(page, 'utf8')))}`
    },
    hotUpdate({ file }) {
      if (this.environment.name !== 'client' || !resolve(file).startsWith(site + sep)) return
      this.environment.hot.send({ type: 'full-reload' })
      return []
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  process.env.VITE_API_BASE_URL = env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL

  const profile = gameProfile(env.VITE_GAME || 'mtg')

  return {
    plugins: [react(), gamePage(profile)],
    resolve: { alias: { '@game': profile } },
    server: {
      port: 5173,
      host: true,
    },
    build: {
      outDir: 'dist',
      sourcemap: true,
    },
  }
})
