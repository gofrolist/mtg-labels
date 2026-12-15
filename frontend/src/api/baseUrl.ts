/**
 * Origin of the backend API, e.g. `https://mtg-labels.fly.dev`.
 *
 * Set with `VITE_API_BASE_URL`; vite.config.ts fills in the production URL when
 * it's unset, so this is always defined. index.html reads the same value as
 * `%VITE_API_BASE_URL%`.
 */
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL
