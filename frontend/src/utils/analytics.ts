/**
 * Usage statistics, sent to PostHog. Nothing is stored in the browser, so every page load
 * counts as a new visitor. Send only counts, flags and fixed ids: never text the user typed
 * (set, template and layout names, searches).
 */
import type { ViewMode } from '../types'
import { loadOptionalChunk } from './chunkReload'
import { whenIdle } from './whenIdle'

/** Where events go. vercel.json's connect-src must allow it. */
export const POSTHOG_HOST = 'https://us.i.posthog.com'

export type DonateMethod = 'venmo' | 'paypal'

interface AnalyticsEvents {
  /** A click on an element with a `data-track` attribute, whose value is `button`. */
  button_clicked: { button: string }
  pdf_generated: PdfProperties
  pdf_failed: PdfProperties & {
    /** The HTTP status, or null if there was no response. */
    status: number | null
  }
  donate_prompt_shown: Record<string, never>
  donate_clicked: { method: DonateMethod }
}

export interface PdfProperties {
  tab: ViewMode
  label_count: number
  /** Selected sets, or card types in the Types tab. */
  selected_count: number
  /** A preset's id, or 'custom'. */
  template: string
  custom_template: boolean
  custom_layout: boolean
  /** Selected sets that print a name the user gave them. */
  renamed_set_count: number
  custom_quantity: boolean
  crop_marks: boolean
  letter_count: number
  divider_type_count: number
  rarity_count: number
}

const key = import.meta.env.VITE_POSTHOG_KEY

type PostHog = (typeof import('./posthogSdk'))['posthog']
let client: Promise<PostHog> | undefined

function loadPostHog(token: string): Promise<PostHog> {
  client ??= loadOptionalChunk(() => import('./posthogSdk'))
    .then(({ posthog }) => {
      posthog.init(token, {
        api_host: POSTHOG_HOST,
        persistence: 'memory',
        person_profiles: 'never',
        capture_pageview: true,
        capture_pageleave: true,
        // It records the text and labels of what is clicked, which include names the user typed.
        autocapture: false,
        // No feature flags or remote settings: what is collected is decided here.
        advanced_disable_flags: true,
      })
      return posthog
    })
    .catch((error: unknown) => {
      // Don't cache a failed chunk load: the next event tries again.
      client = undefined
      throw error
    })
  return client
}

/** Record an event. Does nothing without VITE_POSTHOG_KEY (local, dev, tests). */
export function track<E extends keyof AnalyticsEvents>(
  event: E,
  properties: AnalyticsEvents[E]
): void {
  if (!key) return
  loadPostHog(key)
    .then(posthog => posthog.capture(event, properties))
    .catch(() => {
      // Offline or blocked by an ad blocker: do without.
    })
}

/** Count the visit and clicks on `data-track` elements. Call once at startup. */
export function initAnalytics(): void {
  if (!key) return
  whenIdle(() => {
    loadPostHog(key).catch(() => {})
  })
  document.addEventListener(
    'click',
    event => {
      const tracked = event.target instanceof Element && event.target.closest('[data-track]')
      const button = tracked && tracked.getAttribute('data-track')
      if (button) track('button_clicked', { button })
    },
    // Before React handles the click, which may remove the button.
    { capture: true }
  )
}
