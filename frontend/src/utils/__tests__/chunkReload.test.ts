import { describe, it, expect, vi } from 'vitest'
import { installChunkReloadHandler } from '../chunkReload'
import vercelConfig from '../../../vercel.json'

function setup(startAt = 100_000) {
  const target = new EventTarget() as unknown as Window
  const reload = vi.fn()
  Object.defineProperty(target, 'location', { value: { reload } })
  const store = new Map<string, string>()
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as Storage
  let clock = startAt
  installChunkReloadHandler(target, storage, () => clock)
  const fire = () => {
    const event = new Event('vite:preloadError', { cancelable: true })
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  return { reload, fire, advance: (ms: number) => (clock += ms) }
}

describe('installChunkReloadHandler', () => {
  it('reloads once on a failed chunk load and swallows the error', () => {
    const { reload, fire } = setup()
    expect(fire()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('lets a second failure right after the reload through, so it cannot loop', () => {
    const { reload, fire, advance } = setup()
    fire()
    advance(2_000)
    expect(fire()).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads again for a later deploy', () => {
    const { reload, fire, advance } = setup()
    fire()
    advance(60_000)
    fire()
    expect(reload).toHaveBeenCalledTimes(2)
  })
})

describe('vercel.json SPA rewrite', () => {
  it('leaves /assets/ alone, so a missing chunk 404s instead of returning index.html', () => {
    const source = vercelConfig.rewrites[0].source
    // Vercel matches the whole path; emulate that with anchors.
    const matches = (path: string) => new RegExp(`^${source}$`).test(path)
    expect(matches('/assets/index-abc123.js')).toBe(false)
    expect(matches('/')).toBe(true)
    expect(matches('/some/client/route')).toBe(true)
  })
})
