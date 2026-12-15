import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Production API, used when VITE_API_BASE_URL isn't set (no local .env, or a
// deploy without it). This is the only place the default lives: setting it on
// process.env makes it reach both import.meta.env in code (src/api/baseUrl.ts)
// and %VITE_API_BASE_URL% in index.html, which Vite would otherwise leave as
// literal text.
const DEFAULT_API_BASE_URL = 'https://mtg-labels.fly.dev'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  process.env.VITE_API_BASE_URL = env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL

  return {
    plugins: [react()],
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
