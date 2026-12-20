import { describe, it, expect, vi } from 'vitest'
import { installChunkReloadHandler, loadOptionalChunk } from '../chunkReload'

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

  it('does not reload for an optional chunk, only for failures after it', async () => {
    const { reload, fire } = setup()
    const load = loadOptionalChunk(async () => {
      expect(fire()).toBe(false)
      throw new Error('gone')
    })
    await expect(load).rejects.toThrow('gone')
    expect(reload).not.toHaveBeenCalled()

    expect(fire()).toBe(true)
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
