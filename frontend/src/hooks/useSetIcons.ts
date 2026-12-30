import { useQuery } from '@tanstack/react-query'
import { API_BASE_URL } from '../api/baseUrl'
import { isRecord } from '../utils/guards'

const SET_ICONS_QUERY_KEY = ['set-icons'] as const

/** Set id → `data:` URI of the set's SVG symbol, ready for an `<img src>`. */
export type SetIconsMap = Record<string, string>

/** The `data:` URI that shows `svg` as an image. */
export function svgDataUri(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/**
 * Expand the `/api/set-icons` body into a set id → icon URI map.
 *
 * `/api/set-icons?v=2` stores each distinct SVG once (`{ icons: [svg], sets: { id: index } }`),
 * since most of the ~1000 sets share a symbol with another set. Each distinct
 * SVG is encoded once here, rather than by every list item on every render.
 *
 * The older flat `{ id: svg }` shape (the bare URL) is still accepted: the
 * frontend may deploy before the API, which ignores `v` until it knows it.
 * Anything else yields an empty map, so every set falls back to its Scryfall URL.
 */
export function toSetIconsMap(body: unknown): SetIconsMap {
  if (!isRecord(body)) return {}

  const { icons, sets } = body
  if (Array.isArray(icons) && isRecord(sets)) {
    const uris = icons.map((svg: unknown) =>
      typeof svg === 'string' && svg ? svgDataUri(svg) : undefined
    )
    const map: SetIconsMap = {}
    for (const [setId, index] of Object.entries(sets)) {
      const uri = typeof index === 'number' ? uris[index] : undefined
      if (uri !== undefined) map[setId] = uri
    }
    return map
  }

  const map: SetIconsMap = {}
  for (const [setId, svg] of Object.entries(body)) {
    if (typeof svg === 'string' && svg) map[setId] = svgDataUri(svg)
  }
  return map
}

/** Rarity id → `data:` URI of its symbol, from the same body: only some games send them. */
export function toRarityIconsMap(body: unknown): SetIconsMap {
  return isRecord(body) && isRecord(body.rarities) ? toSetIconsMap(body.rarities) : {}
}

interface Icons {
  sets: SetIconsMap
  rarities: SetIconsMap
}

async function fetchSetIcons(): Promise<Icons> {
  const response = await fetch(`${API_BASE_URL}/api/set-icons?v=2`)
  if (!response.ok) return { sets: {}, rarities: {} }
  const body: unknown = await response.json()
  return { sets: toSetIconsMap(body), rarities: toRarityIconsMap(body) }
}

export function useSetIcons() {
  return useQuery({
    queryKey: SET_ICONS_QUERY_KEY,
    queryFn: fetchSetIcons,
    staleTime: 60 * 60 * 1000, // 1 hour
  })
}
