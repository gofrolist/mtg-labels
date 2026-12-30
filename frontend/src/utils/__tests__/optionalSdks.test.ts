import { afterEach, expect, it, vi } from 'vitest'

// What Vite does when a chunk is gone or blocked: announce it, then reject the import.
let failures = 0
function failToLoad(): never {
  window.dispatchEvent(new Event('vite:preloadError'))
  failures++
  throw new Error('blocked')
}
vi.mock('../posthogSdk', () => failToLoad())
vi.mock('../sentrySdk', () => failToLoad())

afterEach(() => {
  vi.unstubAllEnvs()
  failures = 0
})

it.each([
  [
    'PostHog',
    'VITE_POSTHOG_KEY',
    async () => (await import('../analytics')).track('donate_clicked', { method: 'venmo' }),
  ],
  [
    'Sentry',
    'VITE_SENTRY_DSN',
    async () => (await import('../sentry')).reportRenderError(new Error('boom')),
  ],
])('does not reload the page when %s is blocked', async (_name, variable, use) => {
  vi.resetModules()
  vi.stubEnv(variable, 'test')
  const { installChunkReloadHandler } = await import('../chunkReload')
  const target = new EventTarget() as unknown as Window
  const reload = vi.fn()
  Object.defineProperty(target, 'location', { value: { reload } })
  const forward = (event: Event) => {
    target.dispatchEvent(new Event(event.type, { cancelable: true }))
  }
  window.addEventListener('vite:preloadError', forward)
  installChunkReloadHandler(target, { getItem: () => null, setItem: () => {} } as never)

  await use()
  await vi.waitFor(() => expect(failures).toBe(1))
  window.removeEventListener('vite:preloadError', forward)
  expect(reload).not.toHaveBeenCalled()
})
