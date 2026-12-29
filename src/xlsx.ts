const MAX_UNPACKED = 500 * 1024 * 1024

export interface Workbook {
  sheets: string[]
  read: (sheet: string) => Promise<{ rows: string[][]; numbers: number[]; native: Set<number>[] }>
}

/** Reads cell values from .xlsx. Dates come out as ISO text, numbers with a dot. */
export async function openXlsx(bytes: Uint8Array): Promise<Workbook> {
  const zip = openZip(bytes)
  const workbook = await zip.text('xl/workbook.xml')
  const rels = await zip.text('xl/_rels/workbook.xml.rels')
  if (!workbook || !rels) throw new Error('This is not a readable .xlsx file.')

  const targets = new Map<string, string>()
  for (const [, attrs] of rels.matchAll(/<Relationship\b([^>]*)>/g)) {
    const target = attr(attrs!, 'Target') ?? ''
    targets.set(attr(attrs!, 'Id') ?? '', target.startsWith('/') ? target.slice(1) : `xl/${target}`)
  }
  const paths = new Map<string, string>()
  for (const [, attrs] of workbook.matchAll(/<sheet\b([^>]*)>/g)) {
    const id = /\s\w+:id="([^"]*)"/.exec(attrs!)?.[1]
    const path = targets.get(id ?? '')
    if (path && !/hidden/i.test(attr(attrs!, 'state') ?? '')) paths.set(unescapeXml(attr(attrs!, 'name') ?? ''), path)
  }
  const epoch1904 = /date1904="(?:1|true)"/.test(workbook)
  const shared = [...((await zip.text('xl/sharedStrings.xml')) ?? '').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(
    (m) => richText(m[1] ?? ''),
  )
  const formats = dateStyles((await zip.text('xl/styles.xml')) ?? '')

  return {
    sheets: [...paths.keys()],
    async read(sheet) {
      const xml = await zip.text(paths.get(sheet) ?? '')
      if (xml === null) throw new Error(`Sheet "${sheet}" was not found.`)
      const rows: string[][] = []
      const numbers: number[] = []
      const native: Set<number>[] = []
      let last = 0
      for (const [, rowAttrs, body] of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
        last = Number(attr(rowAttrs!, 'r') ?? last + 1)
        const cells: string[] = []
        const typed = new Set<number>()
        for (const [, a, inner = ''] of (body ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ref = attr(a!, 'r')
          const column = ref ? columnIndex(ref) : cells.length
          if (column > 16383) continue
          while (cells.length < column) cells.push('')
          const type = attr(a!, 't') ?? 'n'
          const v = unescapeXml(/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '')
          if (type === 's') cells[column] = shared[Number(v)] ?? ''
          else if (type === 'inlineStr') cells[column] = richText(inner)
          else if (type === 'b') cells[column] = v === '1' ? 'TRUE' : 'FALSE'
          else if (type === 'n' && v !== '') {
            const kind = formats[Number(attr(a!, 's') ?? 0)]
            const number = Number(Number(v).toPrecision(15))
            cells[column] = kind ? serialToText(Number(v), kind, epoch1904) : String(number)
            typed.add(column)
          } else cells[column] = v
        }
        rows.push(cells)
        numbers.push(last)
        native.push(typed)
      }
      return { rows, numbers, native }
    },
  }
}

const attr = (attrs: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1]
const richText = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)]
    .map((m) => unescapeXml(m[1] ?? ''))
    .join('')
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescapeXml = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    if (name) return ENTITIES[name] ?? all
    const code = hex ? parseInt(hex, 16) : Number(dec)
    return code <= 0x10ffff ? String.fromCodePoint(code) : all
  })

function columnIndex(ref: string): number {
  let n = 0
  for (const c of ref) {
    if (c < 'A' || c > 'Z') break
    n = n * 26 + c.charCodeAt(0) - 64
  }
  return n - 1
}

type DateKind = 'date' | 'time' | undefined
function dateStyles(xml: string): DateKind[] {
  const custom = new Map<number, string>()
  for (const [, a] of xml.matchAll(/<numFmt\b([^>]*)>/g)) custom.set(Number(attr(a!, 'numFmtId')), unescapeXml(attr(a!, 'formatCode') ?? ''))
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? ''
  return [...xfs.matchAll(/<xf\b([^>]*)>/g)].map(([, a]) => {
    const id = Number(attr(a!, 'numFmtId') ?? 0)
    const code = custom.get(id)
    if (code === undefined) {
      if ((id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return 'date'
      return (id >= 18 && id <= 21) || (id >= 45 && id <= 47) ? 'time' : undefined
    }
    const plain = code.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, '').replace(/general/gi, '')
    if (/[yd]/i.test(plain) || (/m/i.test(plain) && !/[hs]/i.test(plain))) return 'date'
    return /[hs]/i.test(plain) ? 'time' : undefined
  })
}

function serialToText(serial: number, kind: 'date' | 'time', epoch1904: boolean): string {
  // Excel believes 1900 was a leap year, so early serials are off by one.
  const days = epoch1904 ? serial + 1462 : serial < 60 ? serial + 1 : serial
  const date = new Date(Math.round((days - 25569) * 86400) * 1000)
  if (Number.isNaN(date.getTime())) return String(serial)
  const [day, time] = date.toISOString().split('T') as [string, string]
  const clock = time.slice(0, 8)
  if (kind === 'time' && serial < 1) return clock
  return clock === '00:00:00' ? day : `${day} ${clock}`
}

function openZip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const broken = () => new Error('This is not a readable .xlsx file.')
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw broken()
  const entries = new Map<string, { method: number; size: number; offset: number }>()
  let p = view.getUint32(end + 16, true)
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) throw broken()
    const nameLength = view.getUint16(p + 28, true)
    entries.set(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength)), {
      method: view.getUint16(p + 10, true),
      size: view.getUint32(p + 20, true),
      offset: view.getUint32(p + 42, true),
    })
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true)
  }
  let unpacked = 0
  return {
    async text(path: string): Promise<string | null> {
      const entry = entries.get(path)
      if (!entry) return null
      if (entry.offset + 30 > bytes.length) throw broken()
      const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true)
      const data = bytes.slice(start, start + entry.size)
      let xml = ''
      if (entry.method === 0) xml = new TextDecoder().decode(data)
      else if (entry.method === 8) {
        const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
        const decoder = new TextDecoder()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          unpacked += value.length
          if (unpacked > MAX_UNPACKED) {
            await reader.cancel()
            throw new Error('This file is too large once unpacked.')
          }
          xml += decoder.decode(value, { stream: true })
        }
        xml += decoder.decode()
      } else throw broken()
      // Some writers prefix every element (<x:row>). Drop the prefix so one pattern fits all.
      return /<\w+:(?:worksheet|workbook|sst|styleSheet|Relationships)\b/.test(xml.slice(0, 1000))
        ? xml.replace(/<(\/?)\w+:/g, '<$1')
        : xml
    },
  }
}
