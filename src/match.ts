import type { Fields } from './types.js'

export function normalize(text: string): string {
  return text
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replaceAll('đ', 'd')
    .replaceAll('ł', 'l')
    .replaceAll('ø', 'o')
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Similarity of two headers, 0 to 1. */
export function similarity(a: string, b: string): number {
  const x = normalize(a)
  const y = normalize(b)
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.replaceAll(' ', '') === y.replaceAll(' ', '')) return 0.98
  const xs = new Set(x.split(' '))
  const ys = new Set(y.split(' '))
  let shared = 0
  for (const t of xs) if (ys.has(t)) shared++
  const larger = Math.max(xs.size, ys.size)
  if (shared === Math.min(xs.size, ys.size)) return shared === larger ? 0.95 : 0.6 + 0.3 * (shared / larger)
  // Typos only: short words are too easy to confuse.
  const longest = Math.max(x.length, y.length)
  const typo = longest >= 5 ? 1 - distance(x, y) / longest : 0
  return typo >= 0.8 ? typo * 0.9 : 0
}

function distance(a: string, b: string): number {
  let before: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
      // Two swapped letters are one mistake.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        current[j] = Math.min(current[j]!, before[j - 2]! + 1)
      }
    }
    before = previous
    previous = current
  }
  return previous[b.length]!
}

/** Gives each field its best column, strongest pairs first, each column used once. */
export function matchColumns(fields: Fields, headers: readonly string[]) {
  const pairs: { key: string; index: number; score: number }[] = []
  for (const [key, field] of Object.entries(fields)) {
    const names = [key, field.label ?? key, ...(field.aliases ?? [])]
    headers.forEach((header, index) => {
      const score = Math.max(...names.map((name) => similarity(name, header)))
      if (score >= 0.7) pairs.push({ key, index, score })
    })
  }
  pairs.sort((a, b) => b.score - a.score)
  const mapping: Record<string, number | null> = Object.fromEntries(Object.keys(fields).map((k) => [k, null]))
  const used = new Set<number>()
  let score = 0
  for (const pair of pairs) {
    if (mapping[pair.key] !== null || used.has(pair.index)) continue
    mapping[pair.key] = pair.index
    used.add(pair.index)
    score += pair.score
  }
  return { mapping, score }
}
