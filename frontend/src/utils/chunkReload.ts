import { lazy, type ComponentType } from 'react'

/**
 * Recover a tab that outlived a deploy.
 *
 * Lazy chunks are content-hashed, so after a deploy an open tab asks for files
 * that no longer exist and the first lazy panel it opens fails to load. Vite
 * reports that as `vite:preloadError`; reloading picks up the new build. A
 * reload that just happened is not repeated, so a broken deploy can't loop:
 * the error then reaches the error boundary as before.
 */
const RELOADED_AT_KEY = 'mtg-label-chunk-reload-at'
const RETRY_AFTER_MS = 10_000

let optionalLoads = 0

/**
 * Load a chunk the page can do without: if it fails, the promise rejects and the
 * page isn't reloaded, so work in progress (a PDF being generated) survives.
 */
export async function loadOptionalChunk<T>(load: () => Promise<T>): Promise<T> {
  optionalLoads++
  try {
    return await load()
  } finally {
    optionalLoads--
  }
}

/**
 * `React.lazy` for a panel in its own chunk. When the handler below reloads the page,
 * Vite resolves the failed import with `undefined`, which React can't render: it would
 * show the error screen until the reload arrives. Wait for the reload instead.
 */
// `any`, as in React's own `lazy`: `unknown` props would reject every real component.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPanel<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    const module = (await load()) as { default: T } | undefined
    return module ?? new Promise<never>(() => {})
  })
}

export function installChunkReloadHandler(
  target: Window = window,
  storage: Storage = sessionStorage,
  now: () => number = Date.now
): void {
  target.addEventListener('vite:preloadError', event => {
    if (optionalLoads > 0) return
    const last = Number(storage.getItem(RELOADED_AT_KEY) ?? 0)
    if (now() - last < RETRY_AFTER_MS) return
    storage.setItem(RELOADED_AT_KEY, String(now()))
    event.preventDefault()
    target.location.reload()
  })
}
