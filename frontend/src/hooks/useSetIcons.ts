import { useQuery } from '@tanstack/react-query'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://mtg-labels.fly.dev'

export const SET_ICONS_QUERY_KEY = ['set-icons'] as const

/** Set id → raw SVG markup. */
export type SetIconsMap = Record<string, string>

/**
 * Expand the `/api/set-icons` body into a set id → SVG map.
 *
 * `/api/set-icons?v=2` stores each distinct SVG once (`{ icons: [svg], sets: { id: index } }`),
 * since most of the ~1000 sets share a symbol with another set. The resulting
 * map's values are references into `icons`, so expanding it costs no copies.
 *
 * The older flat `{ id: svg }` shape (the bare URL) is still accepted: the
 * frontend may deploy before the API, which ignores `v` until it knows it.
 * Anything else yields an empty map, so every set falls back to its Scryfall URL.
 */
export function toSetIconsMap(body: unknown): SetIconsMap {
  if (!isRecord(body)) return {}

  const { icons, sets } = body
  if (Array.isArray(icons) && isRecord(sets)) {
    const map: SetIconsMap = {}
    for (const [setId, index] of Object.entries(sets)) {
      const svg: unknown = typeof index === 'number' ? icons[index] : undefined
      if (typeof svg === 'string') map[setId] = svg
    }
    return map
  }

  const map: SetIconsMap = {}
  for (const [setId, svg] of Object.entries(body)) {
    if (typeof svg === 'string') map[setId] = svg
  }
  return map
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function fetchSetIcons(): Promise<SetIconsMap> {
  const response = await fetch(`${API_BASE_URL}/api/set-icons?v=2`)
  if (!response.ok) return {}
  return toSetIconsMap(await response.json())
}

export function useSetIcons() {
  return useQuery({
    queryKey: SET_ICONS_QUERY_KEY,
    queryFn: fetchSetIcons,
    staleTime: 60 * 60 * 1000, // 1 hour
  })
}
