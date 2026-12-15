import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

// Extends vite.config.ts, so tests share its plugins and env defaults
// (e.g. VITE_API_BASE_URL).
export default defineConfig(configEnv =>
  mergeConfig(
    viteConfig(configEnv),
    defineConfig({
      test: {
        globals: true,
        environment: 'jsdom',
        // One jsdom environment per worker, with a fresh window per test file.
        // The default pool rebuilt jsdom for each file, about 2/3 of the run.
        pool: 'vmThreads',
        setupFiles: ['./src/__tests__/setup.ts'],
        coverage: {
          provider: 'v8',
          reporter: ['text', 'json', 'html'],
          exclude: [
            'node_modules/',
            'src/__tests__/setup.ts',
            '**/*.d.ts',
            '**/*.config.*',
            '**/mockData',
          ],
        },
      },
    })
  )
)
