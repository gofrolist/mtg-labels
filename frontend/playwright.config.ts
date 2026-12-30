import { defineConfig, devices } from '@playwright/test'

// Kept out of dist/, so a build for the fake API below can't be mistaken for a real one.
const GAMES = [
  { game: 'mtg', port: 4173, outDir: 'node_modules/.cache/e2e-dist' },
  { game: 'pokemon', port: 4174, outDir: 'node_modules/.cache/e2e-dist-pokemon' },
]

/** Browser tests of the production build. The API is faked: see e2e/fixtures.ts. */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
  },
  // Each game's site has its own spec: labels.spec.ts is Magic's, and covers what they share.
  projects: GAMES.map(({ game, port }) => ({
    name: game,
    testMatch: game === 'mtg' ? 'labels.spec.ts' : `${game}.spec.ts`,
    use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${port}` },
  })),
  // Vite allows one preview per project and mode, so each has its game as the mode.
  webServer: GAMES.map(({ game, port, outDir }) => ({
    command: `bunx vite build --outDir ${outDir} && bunx vite preview --mode ${game} --outDir ${outDir} --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    // Never another server on this port: it could serve an old build or the real API.
    reuseExistingServer: false,
    // Set here, they win over .env. `.invalid` never resolves, so a request the
    // tests forgot to fake can't reach a real server; an empty DSN and key
    // turn Sentry and PostHog off.
    env: {
      VITE_GAME: game,
      VITE_API_BASE_URL: 'https://api.invalid',
      VITE_SENTRY_DSN: '',
      VITE_POSTHOG_KEY: '',
    },
  })),
})
