import { API_BASE_URL } from './baseUrl'
import { isRecord } from '../utils/guards'
import type { LabelLayout } from '../types/labelLayout'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const UNREACHABLE = "Can't reach the server. Check your internet connection and try again."

/**
 * Run a request, with a readable error when the connection fails: `fetch` and reading a
 * body then reject with a TypeError whose text ("Failed to fetch", "Load failed") only
 * makes sense to developers. Anything else, an abort included, is passed on.
 */
async function overNetwork<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request()
  } catch (error) {
    if (error instanceof TypeError) throw new Error(UNREACHABLE, { cause: error })
    throw error
  }
}

/**
 * Pull the human-readable message out of an error response.
 *
 * The backend wraps errors as `{ error: { detail } }`; a top-level `detail`
 * (FastAPI's default shape) is accepted too. Falls back to the status text,
 * then to `fallback`, when the body isn't JSON or carries no string detail.
 */
async function readErrorDetail(response: Response, fallback: string): Promise<string> {
  const body: unknown = await response.json().catch(() => null)
  const detail =
    isRecord(body) && isRecord(body.error)
      ? body.error.detail
      : isRecord(body)
        ? body.detail
        : undefined
  if (typeof detail === 'string' && detail) return detail
  return response.statusText || fallback
}

export async function customFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await overNetwork(() => fetch(`${API_BASE_URL}${url}`, init))
  if (!response.ok) {
    throw new ApiError(response.status, await readErrorDetail(response, 'Request failed'))
  }

  const data = response.status === 204 ? undefined : await overNetwork(() => response.json())

  return {
    data,
    status: response.status,
    headers: response.headers,
  } as T
}

export interface GeneratePDFOptions {
  setIds?: string[]
  cardTypeIds?: string[]
  template: string
  placeholders: number
  customTemplate?: Record<string, number>
  viewMode: 'sets' | 'types'
  letters?: string[]
  // Type dividers as "color:type" ids; sets view only, like letters.
  dividerTypes?: string[]
  // Rarity dividers (common, uncommon, rare, mythic); sets view only, like letters.
  rarities?: string[]
  // Set id → the name to print instead of Scryfall's; sets view only.
  setNames?: Record<string, string>
  // Cut guides in the page margins, for plain sticker paper cut by hand.
  cropMarks?: boolean
  // The label layout to print with; absent or null prints Classic.
  labelLayout?: LabelLayout | null
}

export async function generatePDF({
  setIds,
  cardTypeIds,
  template,
  placeholders,
  customTemplate,
  viewMode,
  letters,
  dividerTypes,
  rarities,
  setNames,
  cropMarks,
  labelLayout,
}: GeneratePDFOptions): Promise<Blob> {
  const formData = new FormData()

  if (viewMode === 'sets' && setIds) {
    for (const id of setIds) {
      formData.append('set_ids', id)
    }
  } else if (viewMode === 'types' && cardTypeIds) {
    for (const id of cardTypeIds) {
      formData.append('card_type_ids', id)
    }
  }

  formData.append('template', template)
  formData.append('placeholders', placeholders.toString())
  formData.append('view_mode', viewMode)

  if (viewMode === 'sets' && letters && letters.length > 0) {
    formData.append('letters', letters.join(','))
  }

  if (viewMode === 'sets' && dividerTypes && dividerTypes.length > 0) {
    formData.append('divider_types', dividerTypes.join(','))
  }

  if (viewMode === 'sets' && rarities && rarities.length > 0) {
    formData.append('rarities', rarities.join(','))
  }

  if (viewMode === 'sets' && setNames && Object.keys(setNames).length > 0) {
    formData.append('set_names', JSON.stringify(setNames))
  }

  if (cropMarks) {
    formData.append('crop_marks', 'true')
  }

  if (customTemplate) {
    formData.append('custom_template', JSON.stringify(customTemplate))
  }

  if (labelLayout) {
    formData.append('label_layout', JSON.stringify(labelLayout))
  }

  const response = await overNetwork(() =>
    fetch(`${API_BASE_URL}/generate-pdf`, { method: 'POST', body: formData })
  )

  if (!response.ok) {
    throw new ApiError(response.status, await readErrorDetail(response, 'Failed to generate PDF'))
  }

  return overNetwork(() => response.blob())
}
