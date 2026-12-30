// The slim build without the script loader: only event capture, no session replay, surveys
// or feature flags, and nothing that could fetch code the CSP would have to allow.
export { posthog } from 'posthog-js/dist/module.slim.no-external'
