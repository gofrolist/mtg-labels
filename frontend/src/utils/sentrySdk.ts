// The only Sentry APIs the app uses. `loadSentry()` imports this module rather
// than '@sentry/react' itself so the lazy chunk stays tree-shaken: a dynamic
// import of the package's whole namespace would pull in all of it.
export {
  browserTracingIntegration,
  captureException,
  init,
  sendFeedback,
  withScope,
} from '@sentry/react'
