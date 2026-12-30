import { defineConfig, devices } from '@playwright/test'

const PORT = 4173
// Kept out of dist/, so a build for the fake API below can't be mistaken for a real one.
const OUT_DIR = 'node_modules/.cache/e2e-dist'

/** Browser tests of the production build. The API is faked: see e2e/fixtures.ts. */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `bunx vite build --outDir ${OUT_DIR} && bunx vite preview --outDir ${OUT_DIR} --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Never another server on this port: it could serve an old build or the real API.
    reuseExistingServer: false,
    // Set here, they win over .env. `.invalid` never resolves, so a request the
    // tests forgot to fake can't reach a real server; an empty DSN and key
    // turn Sentry and PostHog off.
    env: {
      VITE_GAME: 'mtg',
      VITE_API_BASE_URL: 'https://api.invalid',
      VITE_SENTRY_DSN: '',
      VITE_POSTHOG_KEY: '',
    },
  },
})
