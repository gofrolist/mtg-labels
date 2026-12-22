import { LABEL_CHARACTER_RANGES } from '../constants/labelCharacters'

const RANGES = LABEL_CHARACTER_RANGES.trim()
  .split(/\s+/)
  .map(range => {
    const [first, last = first] = range.split('-').map(hex => parseInt(hex, 16))
    return { first, last }
  })

/** Whether the default label's title font has every character of `text`. */
export function canPrintOnLabels(text: string): boolean {
  return Array.from(text, char => char.codePointAt(0)!).every(codePoint =>
    RANGES.some(({ first, last }) => first <= codePoint && codePoint <= last)
  )
}
