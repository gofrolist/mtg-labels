import type { LabelLayout } from '../types/labelLayout'
import { MAX_LAYOUT_JSON_LENGTH } from './layoutValidation'

// The largest file read: a valid layout is at most 64,000 characters, up to 4 bytes each in UTF-8.
export const MAX_IMPORT_BYTES = 4 * MAX_LAYOUT_JSON_LENGTH

/** Save `layout` as a pretty-printed .json download named after it. */
export function downloadLayout(layout: LabelLayout): void {
  const blob = new Blob([JSON.stringify(layout, null, 2) + '\n'], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${layout.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'layout'}.json`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type LayoutFileResult = { ok: true; text: string } | { ok: false; error: string }

/** A layout file's text, or why it can't be read. */
export async function readLayoutFile(file: File): Promise<LayoutFileResult> {
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: 'Layout is too large' }
  try {
    return { ok: true, text: await file.text() }
  } catch {
    return { ok: false, error: 'the file could not be read' }
  }
}
