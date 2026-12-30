/**
 * Run `load` once the browser goes idle, so an optional SDK's chunk doesn't compete
 * with the app's own chunks and API responses for bandwidth during first load.
 */
export function whenIdle(load: () => void): void {
  if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 3000 })
  else setTimeout(load, 1000)
}
