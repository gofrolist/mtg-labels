type SentryModule = typeof import('./sentrySdk')

const dsn = import.meta.env.VITE_SENTRY_DSN

/**
 * True when a DSN is configured. Every helper below no-ops without it, so the
 * SDK stays inert in local/dev/test and only reports from real deployments.
 */
export const sentryEnabled = Boolean(dsn)

let sentryModule: Promise<SentryModule> | undefined

/**
 * The SDK lives in its own chunk: it never sits on the critical path to first
 * render, and without a DSN it is never downloaded at all. Callers only reach
 * this after checking `sentryEnabled`.
 */
export function loadSentry(): Promise<SentryModule> {
  sentryModule ??= import('./sentrySdk')
    .then(Sentry => {
      // Init on the first successful load, wherever it happens, so a later
      // retry (e.g. from the feedback modal) still gets an initialized client.
      if (dsn) initWith(Sentry, dsn)
      return Sentry
    })
    .catch((error: unknown) => {
      // Don't cache a failed chunk load (flaky network at startup): the next
      // caller retries instead of failing for the rest of the session.
      sentryModule = undefined
      throw error
    })
  return sentryModule
}

/**
 * Initialize Sentry once at startup. Safe to call when no DSN is set.
 * Errors thrown before the chunk finishes loading are not reported; that's the
 * trade for keeping the SDK out of the main bundle.
 */
export function initSentry(): void {
  if (!dsn) return
  // Wait for the browser to go idle, so the SDK chunk doesn't compete with the
  // app's own chunks and API responses for bandwidth during first load.
  // (Errors are already unreported until it loads; this widens that window.)
  const load = () => {
    loadSentry().catch(() => {
      // Chunk failed to load (offline, blocked by an ad blocker): run without it.
    })
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 3000 })
  else setTimeout(load, 1000)
}

function initWith(Sentry: SentryModule, dsn: string): void {
  Sentry.init({
    dsn,
    integrations: [Sentry.browserTracingIntegration()],
    // Stale-chunk errors after a deploy: a tab on the old build imports a
    // content-hashed chunk that no longer exists on the CDN. Deploy-timing
    // noise, not actionable bugs.
    ignoreErrors: [
      /Failed to fetch dynamically imported module/i,
      /Importing a module script failed/i,
      /error loading dynamically imported module/i,
      // Browser-extension content scripts injected into the page. Their
      // uncaught errors reach window.onerror and get billed to us; none of
      // this code is ours.
      /runtime\.sendMessage/i,
      /Extension context invalidated/i,
      /message channel closed before a response was received/i,
      // In-app browsers (Facebook/Instagram Android WebView) inject their own
      // instrumentation and lose the JS↔Java bridge when the WebView is torn
      // down. Their failures surface as our uncaught errors.
      /Java object is gone/i,
      /Error invoking postMessage/i,
    ],
    // Same reason: drop anything whose stack points at extension-injected or
    // in-app-browser-injected code (iabjs:// is the Facebook WebView scheme).
    denyUrls: [
      /^chrome-extension:\/\//i,
      /^moz-extension:\/\//i,
      /^safari-(web-)?extension:\/\//i,
      /^iabjs:\/\//i,
    ],
    tracesSampleRate: 0.1,
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || import.meta.env.MODE,
    // Per-deploy regression grouping (git SHA injected at build time).
    // Empty → no release tag.
    release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
  })
}

/** Capture an uncaught render error along with its React component stack. */
export function reportRenderError(error: Error, componentStack?: string | null): void {
  if (!sentryEnabled) return
  loadSentry()
    .then(Sentry =>
      Sentry.captureException(error, {
        contexts: componentStack ? { react: { componentStack } } : undefined,
      })
    )
    .catch(() => {})
}
