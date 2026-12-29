import type { DateOrder, Decimal, EnumOption } from './types.js'
import { normalize } from './match.js'

const CURRENCY = /\p{Sc}|\b(?:EUR|USD|GBP|CHF|BAM|KM|RSD|PLN|CZK|HUF|RON|SEK|NOK|DKK|JPY|CAD|AUD)\b/gu
const SPACE = "[ \\u00a0\\u202f'’]"
const NUMBER = {
  '.': new RegExp(`^[+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d{1,3}(?:${SPACE}\\d{3})+|\\d+)?(?:\\.\\d+)?$`),
  ',': new RegExp(`^[+-]?(?:\\d{1,3}(?:\\.\\d{3})+|\\d{1,3}(?:${SPACE}\\d{3})+|\\d+)?(?:,\\d+)?$`),
}
const bare = (raw: string) => raw.replace(CURRENCY, '').trim().replace(/^([+-])\s+/, '$1')

export function parseNumber(raw: string, decimal: Decimal): number | null {
  let s = bare(raw)
  if (/^[+-]?\d+(\.\d+)?e[+-]?\d+$/i.test(s)) return Number(s)
  if (/^\(.+\)$/.test(s)) s = `-${s.slice(1, -1).trim()}`
  if (!/\d/.test(s) || !NUMBER[decimal].test(s)) return null
  s = s.replace(new RegExp(SPACE, 'g'), '')
  s = decimal === ',' ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', '')
  const value = Number(s)
  // More digits than a number can hold would be changed silently. Such ids belong in a string field.
  if (!s.includes('.') && !Number.isSafeInteger(value)) return null
  return value
}

export function detectDecimal(values: Iterable<string>) {
  let dot = 0
  let comma = 0
  let unsure: string | undefined
  for (const raw of values) {
    const s = bare(raw)
    if (!/^[(+-]?[\d.,\s\u00a0\u202f'’]+\)?$/.test(s)) continue
    const lastDot = s.lastIndexOf('.')
    const lastComma = s.lastIndexOf(',')
    if (lastDot < 0 && lastComma < 0) continue
    if (lastDot >= 0 && lastComma >= 0) {
      lastDot > lastComma ? dot++ : comma++
      continue
    }
    const mark = lastDot >= 0 ? '.' : ','
    const parts = s.replace(/[^\d.,]/g, '').split(mark)
    let isDecimal: boolean
    if (parts.length > 2) isDecimal = false
    else if (parts[1]!.length !== 3 || parts[0]!.length > 3 || /^0?$/.test(parts[0]!)) isDecimal = true
    else {
      unsure ??= raw
      continue
    }
    ;(mark === '.') === isDecimal ? dot++ : comma++
  }
  const conflict = dot > 0 && comma > 0
  return {
    decimal: (comma > dot ? ',' : '.') as Decimal,
    ambiguous: conflict || (dot + comma === 0 && unsure !== undefined),
    example: unsure,
  }
}

const TIME = '(?:[T ,]+\\d{1,2}:\\d{2}.*)?'
const YMD = new RegExp(`^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})\\.?${TIME}$`)
const NUMERIC = new RegExp(`^(\\d{1,2})\\s*[-/.]\\s*(\\d{1,2})\\s*[-/.]\\s*(\\d{4}|\\d{2})\\.?${TIME}$`)
const DAY_MONTH = new RegExp(`^(\\d{1,2})[ .-]+([a-z]{3,9})[ .,-]+(\\d{4})${TIME}$`, 'i')
const MONTH_DAY = new RegExp(`^([a-z]{3,9})[ .]+(\\d{1,2})[ ,]+(\\d{4})${TIME}$`, 'i')
const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
]

/** Returns YYYY-MM-DD, never a Date, so time zones cannot shift the day. */
export function parseDate(raw: string, order: DateOrder): string | null {
  const s = raw.trim()
  let m = YMD.exec(s)
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!)
  m = NUMERIC.exec(s)
  if (m) {
    const year = m[3]!.length === 4 ? +m[3]! : +m[3]! + (+m[3]! < 50 ? 2000 : 1900)
    return order === 'dmy' ? iso(year, +m[2]!, +m[1]!) : iso(year, +m[1]!, +m[2]!)
  }
  m = DAY_MONTH.exec(s)
  if (m) return iso(+m[3]!, month(m[2]!), +m[1]!)
  m = MONTH_DAY.exec(s)
  if (m) return iso(+m[3]!, month(m[1]!), +m[2]!)
  return null
}
const month = (name: string) => MONTHS.findIndex((x) => x.startsWith(name.toLowerCase())) + 1
function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function detectDateOrder(values: Iterable<string>) {
  let dmy = 0
  let mdy = 0
  let unsure: string | undefined
  for (const raw of values) {
    const m = NUMERIC.exec(raw.trim())
    if (!m) continue
    if (+m[1]! > 12) dmy++
    else if (+m[2]! > 12) mdy++
    else if (m[1] !== m[2]) unsure ??= raw
  }
  return {
    order: (mdy > dmy ? 'mdy' : 'dmy') as DateOrder,
    ambiguous: (dmy > 0 && mdy > 0) || (dmy + mdy === 0 && unsure !== undefined),
    example: unsure,
  }
}

const TRUE = new Set(['true', 'yes', 'y', '1', 'x', 'on', 'da', 'ja', 'oui', 'si', 'tak'])
const FALSE = new Set(['false', 'no', 'n', '0', 'off', 'ne', 'nein', 'non', 'nie'])
export function parseBoolean(raw: string): boolean | null {
  const s = normalize(raw)
  return TRUE.has(s) ? true : FALSE.has(s) ? false : null
}

export function parseEnum(raw: string, options: readonly EnumOption[]): string | null {
  const names = (o: EnumOption) => (typeof o === 'string' ? [o] : [o.value, o.label ?? o.value, ...(o.aliases ?? [])])
  const value = (o: EnumOption) => (typeof o === 'string' ? o : o.value)
  const exact = options.find((o) => names(o).includes(raw))
  if (exact !== undefined) return value(exact)
  const wanted = normalize(raw)
  const loose = wanted ? options.find((o) => names(o).some((name) => normalize(name) === wanted)) : undefined
  return loose === undefined ? null : value(loose)
}
