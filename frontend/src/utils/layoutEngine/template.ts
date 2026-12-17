import {
  ICON_FIELD_IDS,
  TEXT_FIELD_IDS,
  type IconFieldId,
  type LabelValues,
  type TextFieldId,
} from '../../types/labelLayout'

export const DEFAULT_DATE_FORMAT = 'MMMM yyyy'
export const MAX_DATE_FORMAT_LENGTH = 20

const TOKEN = /\{([a-z_]+)(?::([^{}]*))?\}/g
const DATE_PART = /yyyy|yy|MMMM|MMM|MM|dd/g
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export interface Token {
  field: TextFieldId
  fmt: string | null
}

export function isTextField(id: string): id is TextFieldId {
  return (TEXT_FIELD_IDS as readonly string[]).includes(id)
}

export function isIconField(id: string): id is IconFieldId {
  return (ICON_FIELD_IDS as readonly string[]).includes(id)
}

/** Python's `repr` of a str, as the backend's messages show the template. */
function pyRepr(text: string): string {
  const quote = text.includes("'") && !text.includes('"') ? '"' : "'"
  let out = ''
  for (const char of text) {
    if (char === '\\') out += '\\\\'
    else if (char === quote) out += '\\' + char
    else if (char === '\n') out += '\\n'
    else if (char === '\r') out += '\\r'
    else if (char === '\t') out += '\\t'
    else out += char
  }
  return quote + out + quote
}

function literal(text: string, template: string): string {
  if (text.includes('{') || text.includes('}')) {
    throw new Error(`Unmatched brace in ${pyRepr(template)}`)
  }
  return text
}

/** Split a template into literal strings and tokens; throws if it is malformed. */
export function parseTemplate(text: string): (string | Token)[] {
  const parts: (string | Token)[] = []
  let position = 0
  for (const match of text.matchAll(TOKEN)) {
    const before = literal(text.slice(position, match.index), text)
    if (before) parts.push(before)
    const field = match[1]
    const fmt = match[2] ?? null
    if (!isTextField(field)) throw new Error(`Unknown field {${field}}`)
    if (fmt !== null && field !== 'released') throw new Error(`{${field}} takes no format`)
    if (fmt !== null && Array.from(fmt).length > MAX_DATE_FORMAT_LENGTH) {
      throw new Error('Date format too long')
    }
    parts.push({ field, fmt })
    position = match.index + match[0].length
  }
  const tail = literal(text.slice(position), text)
  if (tail) parts.push(tail)
  return parts
}

// What Python's strptime("%Y-%m-%d") accepts: 4-digit year, 1–2 digit month and day.
const DATE = /^(\d{4})-(1[0-2]|0[1-9]|[1-9])-(3[01]|[12]\d|0[1-9]|[1-9]| [1-9])$/

function daysInMonth(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

const pad = (value: number) => String(value).padStart(2, '0')

/** A `YYYY-MM-DD` date in `fmt`; anything that doesn't parse is returned as it is. */
export function formatDate(raw: string, fmt: string): string {
  const match = DATE.exec(raw)
  if (!match) return raw
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1 || day > daysInMonth(year, month)) return raw
  const name = MONTHS[month - 1]
  return fmt.replace(DATE_PART, part => {
    switch (part) {
      case 'yyyy':
        return String(year).padStart(4, '0')
      case 'yy':
        return pad(year % 100)
      case 'MMMM':
        return name
      case 'MMM':
        return name.slice(0, 3)
      case 'MM':
        return pad(month)
      default:
        return pad(day)
    }
  })
}

/**
 * The text a template prints, or null when it has tokens and all are empty.
 * `limit` cuts the result to that many code points.
 */
export function resolveTemplate(
  parts: (string | Token)[],
  values: LabelValues,
  limit?: number
): string | null {
  let tokens = 0
  let filled = 0
  let out = ''
  for (const part of parts) {
    if (typeof part === 'string') {
      out += part
      continue
    }
    tokens += 1
    let value = values[part.field] ?? ''
    if (value && part.field === 'released') {
      value = formatDate(value, part.fmt || DEFAULT_DATE_FORMAT)
    }
    if (value) filled += 1
    out += value
  }
  if (tokens > 0 && filled === 0) return null
  return limit === undefined ? out : Array.from(out).slice(0, limit).join('')
}
