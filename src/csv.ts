export function parseCsv(text: string, delimiter: string, maxRecords = Infinity) {
  const rows: string[][] = []
  const n = text.length
  let row: string[] = []
  let i = 0
  let unclosedQuote = false
  const atEnd = (c: string) => c === delimiter || c === '\n' || c === '\r'

  for (;;) {
    let j = i
    while (text[j] === ' ') j++
    let value = ''
    if (text[j] === '"') {
      let start = j + 1
      for (;;) {
        const quote = text.indexOf('"', start)
        if (quote === -1) {
          value += text.slice(start)
          i = n
          unclosedQuote = true
          break
        }
        if (text[quote + 1] === '"') {
          value += text.slice(start, quote + 1)
          start = quote + 2
          continue
        }
        value += text.slice(start, quote)
        i = quote + 1
        break
      }
      // Be lenient about text after a closing quote: keep it.
      const rest = i
      while (i < n && !atEnd(text[i]!)) i++
      value += text.slice(rest, i).trimEnd()
    } else {
      const start = i
      while (i < n && !atEnd(text[i]!)) i++
      value = text.slice(start, i)
    }
    row.push(value)

    if (i >= n) {
      rows.push(row)
      break
    }
    if (text[i] === delimiter) {
      i++
      continue
    }
    i += text[i] === '\r' && text[i + 1] === '\n' ? 2 : 1
    rows.push(row)
    row = []
    if (i >= n || rows.length >= maxRecords) break
  }
  return { rows, unclosedQuote }
}

export function detectDelimiter(text: string): string {
  const sample = text.slice(0, 65536)
  let best = ','
  let bestScore = 0
  for (const delimiter of [',', ';', '\t', '|']) {
    const widths = parseCsv(sample, delimiter, 30)
      .rows.filter((r) => r.some((c) => c.trim()))
      .map((r) => r.length)
    const tally = new Map<number, number>()
    for (const w of widths) if (w > 1) tally.set(w, (tally.get(w) ?? 0) + 1)
    for (const [width, count] of tally) {
      const score = count / widths.length + Math.min(width, 50) / 1000
      if (score > bestScore) {
        bestScore = score
        best = delimiter
      }
    }
  }
  return best
}

/** Writes CSV that is safe to open in Excel: cells that look like formulas are neutralised. */
export function toCsv(rows: readonly (readonly unknown[])[], delimiter = ','): string {
  const cell = (value: unknown) => {
    let s = value == null ? '' : String(value)
    if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d.,]+$/.test(s)) s = `'${s}`
    return /["\r\n]/.test(s) || s.includes(delimiter) ? `"${s.replaceAll('"', '""')}"` : s
  }
  return rows.map((r) => r.map(cell).join(delimiter)).join('\r\n')
}
