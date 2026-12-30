import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const posthog = vi.hoisted(() => ({ init: vi.fn(), capture: vi.fn() }))
vi.mock('../posthogSdk', () => ({ posthog }))

async function loadAnalytics(key: string) {
  vi.resetModules()
  vi.stubEnv('VITE_POSTHOG_KEY', key)
  return import('../analytics')
}

describe('analytics', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('requestIdleCallback', (run: () => void) => run())
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sends nothing without a key', async () => {
    const listen = vi.spyOn(document, 'addEventListener')
    const { initAnalytics, track } = await loadAnalytics('')
    initAnalytics()
    track('donate_clicked', { method: 'venmo' })
    await new Promise(resolve => setTimeout(resolve))
    expect(listen).not.toHaveBeenCalled()
    expect(posthog.init).not.toHaveBeenCalled()
    expect(posthog.capture).not.toHaveBeenCalled()
  })

  it('starts once, keeping nothing in the browser and not reading the page', async () => {
    const { track } = await loadAnalytics('phc_test')
    track('donate_clicked', { method: 'venmo' })
    track('donate_clicked', { method: 'paypal' })
    await vi.waitFor(() => expect(posthog.capture).toHaveBeenCalledTimes(2))
    expect(posthog.init).toHaveBeenCalledTimes(1)
    expect(posthog.init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({ persistence: 'memory', autocapture: false })
    )
  })

  it("counts clicks by the element's fixed name, never its text", async () => {
    const listen = vi.spyOn(document, 'addEventListener')
    const { initAnalytics } = await loadAnalytics('phc_test')
    initAnalytics()
    document.body.innerHTML =
      '<button data-track="rename-set"><span>My secret set</span></button><button>Other</button>'
    document.querySelector('span')!.click()
    document.querySelectorAll('button')[1].click()
    await vi.waitFor(() => expect(posthog.capture).toHaveBeenCalled())
    expect(posthog.capture.mock.calls).toEqual([['button_clicked', { button: 'rename-set' }]])
    for (const [type, handler, options] of listen.mock.calls) {
      document.removeEventListener(type, handler, options)
    }
  })
})
