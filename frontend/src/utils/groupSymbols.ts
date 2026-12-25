import type { SetIconsMap } from '../hooks/useSetIcons'

const MAX_SYMBOLS = 6

/**
 * The first few different set symbols of a group. Sets without one are skipped, rather than
 * fetched from Scryfall: these are decoration.
 */
export function groupSymbols(
  sets: readonly { id: string }[],
  icons: SetIconsMap | undefined
): string[] {
  const symbols = new Set<string>()
  if (icons) {
    for (const { id } of sets) {
      const symbol = icons[id]
      if (symbol) symbols.add(symbol)
      if (symbols.size === MAX_SYMBOLS) break
    }
  }
  return [...symbols]
}
