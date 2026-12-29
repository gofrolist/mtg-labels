import { Suspense } from 'react'
import { render, screen, act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { lazyPanel } from '../chunkReload'

const show = async (load: Parameters<typeof lazyPanel>[0]) => {
  const Panel = lazyPanel(load)
  await act(async () => {
    render(
      <Suspense fallback="Loading">
        <Panel />
      </Suspense>
    )
  })
}

describe('lazyPanel', () => {
  it('shows the panel once its chunk has loaded', async () => {
    await show(async () => ({ default: () => <p>Panel</p> }))
    expect(await screen.findByText('Panel')).toBeInTheDocument()
  })

  it('keeps the fallback when the page is about to reload for a new build', async () => {
    // What Vite resolves with after the handler has prevented `vite:preloadError`.
    await show(async () => undefined as never)
    expect(screen.getByText('Loading')).toBeInTheDocument()
  })
})
