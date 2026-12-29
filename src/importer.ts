import { detectDateOrder, detectDecimal, parseBoolean, parseDate, parseEnum, parseNumber } from './coerce.js'
import { detectDelimiter, parseCsv, toCsv } from './csv.js'
import { decode } from './encoding.js'
import { matchColumns } from './match.js'
import type {
  DateOrder, Decimal, Field, Fields, Format, ImporterConfig, ImporterState, ImportRow, Issue, Messages, RowOf, SourceInfo,
} from './types.js'
import type { Workbook } from './xlsx.js'

interface Table {
  rows: string[][]
  numbers: number[]
  /** Columns per row that were real numbers or dates in Excel, so their text is unambiguous. */
  native?: Set<number>[]
}

const MESSAGES: Messages = {
  required: (label) => `${label} is required`,
  number: (label) => `${label} must be a number`,
  date: (label) => `${label} must be a date`,
  boolean: (label) => `${label} must be yes or no`,
  enum: (label, options) => `${label} must be one of: ${options.join(', ')}`,
  duplicate: (label, row) => `${label} is the same as in row ${row}`,
  empty: () => 'The file has no data rows.',
  tooLarge: (max) => `The file is larger than ${Math.round(max / 1024 / 1024)} MB.`,
  tooManyRows: (max) => `The file has more than ${max} rows.`,
  unclosedQuote: () => 'A quote is never closed, so some rows may be joined together. Check the end of the file.',
  extraCells: (count, row) =>
    `${count === 1 ? '1 row has' : `${count} rows have`} more cells than the header, starting at row ${row}. Check that the columns are split correctly.`,
  legacyExcel: () => 'This is an old .xls file or is password-protected. Save it as an unprotected .xlsx and try again.',
  notReadable: () => 'This does not look like a CSV or Excel file.',
}

export type Importer<F extends Fields> = ReturnType<typeof createImporter<F>>

export function createImporter<const F extends Fields>(config: ImporterConfig<F>) {
  type K = keyof F & string
  type State = ImporterState<K>
  type Row = ImportRow<K>

  const keys = Object.keys(config.fields) as K[]
  const messages = { ...MESSAGES, ...config.messages }
  const maxBytes = config.maxBytes ?? 50 * 1024 * 1024
  const maxRows = config.maxRows ?? 200_000
  const labelOf = (key: K) => config.fields[key]!.label ?? key

  const initial: State = {
    step: 'idle', source: null, head: [], headerRow: 0, columns: [],
    mapping: Object.fromEntries(keys.map((k) => [k, null])) as Record<K, number | null>,
    missing: [], formats: {}, rows: [], counts: { total: 0, valid: 0, invalid: 0 },
    progress: 0, canUndo: false, warnings: [], error: null,
  }
  let state = initial
  let table: Table = { rows: [], numbers: [] }
  let bytes: Uint8Array | null = null
  let content = ''
  let fileWarnings: string[] = []
  let workbook: Workbook | null = null
  let history: (readonly Row[])[] = []
  let chosen: Partial<Record<K, Format>> = {}
  /** Changes whenever earlier async work must be ignored. */
  let run = 0
  const pending = new Set<Promise<unknown>>()
  const listeners = new Set<() => void>()

  function set(patch: Partial<State>) {
    state = { ...state, ...patch }
    for (const listener of [...listeners]) listener()
  }
  function expect(...steps: State['step'][]) {
    if (!steps.includes(state.step)) throw new Error(`rowmend: not possible in step "${state.step}"`)
  }

  // ---- reading ----

  async function load(name: string, read: () => Promise<Uint8Array | string>) {
    const id = ++run
    history = []
    chosen = {}
    workbook = null
    bytes = null
    set({ ...initial, step: 'parsing' })
    try {
      const data = await read()
      if (id !== run) return
      if (typeof data === 'string') openText(name, data.replace(/^\uFEFF/, ''))
      else if (data[0] === 0xd0 && data[1] === 0xcf && data[2] === 0x11 && data[3] === 0xe0) throw new Error(messages.legacyExcel())
      else if (data[0] === 0x50 && data[1] === 0x4b) {
        const { openXlsx } = await import('./xlsx.js')
        const opened = await openXlsx(data)
        if (id !== run) return
        workbook = opened
        if (!opened.sheets.length) throw new Error(messages.empty())
        await openSheet(name, opened.sheets[0]!, id)
      } else {
        const { text, encoding } = decode(data)
        if (text.slice(0, 5000).includes('\0')) throw new Error(messages.notReadable())
        bytes = data
        openText(name, text, encoding)
      }
    } catch (error) {
      if (id === run) set({ ...initial, error: messageOf(error) })
    }
  }

  function openText(name: string, text: string, encoding?: string, delimiter?: string) {
    content = text
    // Excel's own hint line.
    const hint = /^sep=(.)\r?\n/i.exec(text)
    if (hint) {
      delimiter ??= hint[1]!
      text = text.slice(hint[0].length)
    }
    delimiter ??= detectDelimiter(text)
    const { rows, unclosedQuote } = parseCsv(text, delimiter)
    const offset = hint ? 2 : 1
    openTable(
      { rows, numbers: rows.map((_, i) => i + offset) },
      { name, kind: 'csv', delimiter, ...(encoding && { encoding }) },
      unclosedQuote ? [messages.unclosedQuote()] : [],
    )
  }

  async function openSheet(name: string, sheet: string, id: number) {
    const data = await workbook!.read(sheet)
    if (id === run) openTable(data, { name, kind: 'xlsx', sheets: workbook!.sheets, sheet }, [])
  }

  function openTable(data: Table, source: SourceInfo, warnings: string[]) {
    const keep = data.rows.map((_, i) => i).filter((i) => data.rows[i]!.some((c) => c.trim()))
    if (keep.length < 1) throw new Error(messages.empty())
    if (keep.length - 1 > maxRows) throw new Error(messages.tooManyRows(maxRows))
    table = {
      rows: keep.map((i) => data.rows[i]!),
      numbers: keep.map((i) => data.numbers[i]!),
      ...(data.native && { native: keep.map((i) => data.native![i]!) }),
    }
    // Exports often start with a title. Use the early row that looks most like our fields.
    let headerRow = 0
    let best = 0
    table.rows.slice(0, 10).forEach((row, i) => {
      const { score } = matchColumns(config.fields, row)
      if (score > best) {
        best = score
        headerRow = i
      }
    })
    fileWarnings = warnings
    set({ step: 'mapping', source, error: null, head: table.rows.slice(0, 10), rows: [], ...useHeader(headerRow) })
  }

  function useHeader(headerRow: number): Partial<State> {
    const header = table.rows[headerRow]!
    const body = table.rows.slice(headerRow + 1)
    const sampleRows = body.slice(0, 50)
    const width = sampleRows.reduce((w, r) => Math.max(w, r.length), header.length)
    const columns = Array.from({ length: width }, (_, index) => ({
      index,
      name: header[index]?.trim() || `Column ${index + 1}`,
      samples: sampleRows.map((r) => r[index]?.trim() ?? '').filter(Boolean).slice(0, 3),
    }))
    const mapping = matchColumns(config.fields, columns.map((c) => c.name)).mapping as State['mapping']
    // Trailing empty cells are common and harmless. Extra cells with content are not.
    const named = header.reduce((last, cell, i) => (cell.trim() ? i + 1 : last), 0)
    const extra = body.map((r, i) => (r.slice(named).some((c) => c.trim()) ? i : -1)).filter((i) => i >= 0)
    const warnings = extra.length
      ? [...fileWarnings, messages.extraCells(extra.length, table.numbers[headerRow + 1 + extra[0]!]!)]
      : fileWarnings
    return { headerRow, columns, warnings, ...mapped(mapping, headerRow) }
  }

  function mapped(mapping: State['mapping'], headerRow = state.headerRow): Pick<State, 'mapping' | 'missing' | 'formats'> {
    const formats: State['formats'] = {}
    for (const key of keys) {
      const column = mapping[key]
      const format = column === null ? undefined : (chosen[key] ?? detectFormat(config.fields[key]!, column, headerRow))
      if (format) formats[key] = format
    }
    return { mapping, formats, missing: keys.filter((k) => config.fields[k]!.required && mapping[k] === null) }
  }

  function detectFormat(field: Field, column: number, headerRow: number): Format | undefined {
    function* texts() {
      for (let i = headerRow + 1; i < table.rows.length; i++) {
        const cell = table.rows[i]![column]
        if (cell && !table.native?.[i]!.has(column)) yield cell
      }
    }
    if (field.type === 'number') {
      if (field.decimal) return { kind: 'number', decimal: field.decimal, ambiguous: false }
      return { kind: 'number', ...detectDecimal(texts()) }
    }
    if (field.type === 'date') {
      if (field.order) return { kind: 'date', order: field.order, ambiguous: false }
      return { kind: 'date', ...detectDateOrder(texts()) }
    }
    return undefined
  }

  // ---- validating ----

  function convert(key: K, text: string): { value: unknown } | { message: string } {
    const field: Field = config.fields[key]!
    const label = labelOf(key)
    const format = state.formats[key]
    const result = (value: unknown, message: string) => (value === null ? { message } : { value })
    switch (field.type) {
      case 'number':
        return result(parseNumber(text, format?.kind === 'number' ? format.decimal : (field.decimal ?? '.')), messages.number(label))
      case 'date':
        return result(parseDate(text, format?.kind === 'date' ? format.order : (field.order ?? 'dmy')), messages.date(label))
      case 'boolean':
        return result(parseBoolean(text), messages.boolean(label))
      case 'enum':
        return result(
          parseEnum(text, field.options),
          messages.enum(label, field.options.map((o) => (typeof o === 'string' ? o : (o.label ?? o.value)))),
        )
      default:
        return { value: text }
    }
  }

  /** Stays synchronous unless a schema or validateRow is async, so typing in a cell never lags. */
  function check(row: Pick<Row, 'id' | 'number' | 'raw'>): Row | Promise<Row> {
    const values: Partial<Record<K, unknown>> = {}
    const issues: Issue<K>[] = []
    const waits: Promise<void>[] = []
    for (const key of keys) {
      const field = config.fields[key]!
      const text = row.raw[key].trim()
      if (!text) {
        if (field.required) issues.push({ field: key, code: 'required', message: messages.required(labelOf(key)) })
        continue
      }
      const converted = convert(key, text)
      if ('message' in converted) {
        issues.push({ field: key, code: 'type', message: converted.message })
        continue
      }
      if (!field.schema) {
        values[key] = converted.value
        continue
      }
      type Result = Awaited<ReturnType<typeof field.schema['~standard']['validate']>>
      const accept = (result: Result) => {
        if (result.issues) for (const i of result.issues) issues.push({ field: key, code: 'schema', message: i.message })
        else values[key] = result.value
      }
      const result = field.schema['~standard'].validate(converted.value)
      if (isPromise(result)) waits.push(result.then(accept))
      else accept(result)
    }
    const finish = (): Row | Promise<Row> => {
      const done = { ...row, values, issues }
      if (issues.length || !config.validateRow) return done
      const addAll = (found: Awaited<ReturnType<NonNullable<typeof config.validateRow>>>) => {
        for (const i of found ?? []) issues.push({ field: i.field ?? null, code: 'row', message: i.message })
        return done
      }
      const found = config.validateRow({ ...values } as RowOf<F>)
      return isPromise(found) ? found.then(addAll) : addAll(found)
    }
    return waits.length ? Promise.all(waits).then(finish) : finish()
  }

  const uniqueKeys = keys.filter((k) => config.fields[k]!.unique)
  function withDuplicates(rows: readonly Row[]): readonly Row[] {
    if (!uniqueKeys.length) return rows
    const seen = new Map(uniqueKeys.map((k) => [k, new Map<string, number>()]))
    return rows.map((row) => {
      const found: Issue<K>[] = []
      for (const key of uniqueKeys) {
        const value = row.values[key]
        if (value === undefined) continue
        const first = seen.get(key)!.get(String(value))
        if (first === undefined) seen.get(key)!.set(String(value), row.number)
        else found.push({ field: key, code: 'duplicate', message: messages.duplicate(labelOf(key), first) })
      }
      const old = row.issues.filter((i) => i.code === 'duplicate')
      if (old.length === found.length && old.every((o, i) => o.message === found[i]!.message)) return row
      return { ...row, issues: [...row.issues.filter((i) => i.code !== 'duplicate'), ...found] }
    })
  }

  function reviewed(rows: readonly Row[]): Pick<State, 'rows' | 'counts' | 'canUndo'> {
    const checked = withDuplicates(rows)
    const invalid = checked.reduce((n, r) => n + (r.issues.length ? 1 : 0), 0)
    return {
      rows: checked,
      counts: { total: checked.length, valid: checked.length - invalid, invalid },
      canUndo: history.length > 0,
    }
  }

  function remember() {
    history.push(state.rows)
    if (history.length > 50) history.shift()
  }

  /** Applies new cell text to some rows and re-checks just those. */
  function edit(changes: Map<number, Partial<Record<K, string>>>) {
    expect('review')
    if (!changes.size) return
    remember()
    const late: Promise<Row>[] = []
    const rows = state.rows.map((row) => {
      const change = changes.get(row.id)
      if (!change) return row
      const next = { ...row, raw: { ...row.raw, ...change } }
      const result = check(next)
      if (!isPromise(result)) return result
      late.push(result)
      return next
    })
    set({ ...reviewed(rows), error: null })
    if (!late.length) return
    const id = run
    const work = Promise.all(late)
      .then((results) => {
        if (id !== run) return
        // Skip rows edited again (or removed) while this check was running.
        const fresh = new Map(results.map((r) => [r.id, r]))
        set(reviewed(state.rows.map((r) => (fresh.get(r.id)?.raw === r.raw ? fresh.get(r.id)! : r))))
      })
      .catch((error) => {
        if (id === run) set({ error: messageOf(error) })
      })
      .finally(() => pending.delete(work))
    pending.add(work)
  }

  const importer = {
    fields: config.fields,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    /** Reads a .csv, .tsv, .txt or .xlsx file. */
    async loadFile(file: (Blob & { name?: string }) | null | undefined) {
      // Closing the file picker without choosing gives no file.
      if (!file) return
      return load(file.name ?? 'file', async () => {
        if (file.size > maxBytes) throw new Error(messages.tooLarge(maxBytes))
        return new Uint8Array(await file.arrayBuffer())
      })
    },
    /** Reads pasted text, including cells copied from a spreadsheet. */
    loadText(text: string, name = 'Pasted data') {
      return load(name, async () => {
        if (text.length > maxBytes) throw new Error(messages.tooLarge(maxBytes))
        return text
      })
    },

    setHeaderRow(index: number) {
      expect('mapping')
      if (!table.rows[index]) throw new RangeError('rowmend: no such row')
      chosen = {}
      set(useHeader(index))
    },
    /** Re-reads a CSV with another encoding, for example "windows-1250". */
    setEncoding(encoding: string) {
      expect('mapping')
      if (!bytes || !state.source) return
      chosen = {}
      openText(state.source.name, decode(bytes, encoding).text, encoding)
    },
    /** Re-reads a CSV with another delimiter. An empty string means one column. */
    setDelimiter(delimiter: string) {
      expect('mapping')
      if (state.source?.kind !== 'csv') return
      chosen = {}
      openText(state.source.name, content, state.source.encoding, delimiter)
    },
    async selectSheet(sheet: string) {
      expect('mapping')
      if (!workbook || !state.source) return
      const id = ++run
      chosen = {}
      try {
        await openSheet(state.source.name, sheet, id)
      } catch (error) {
        if (id === run) set({ error: messageOf(error) })
      }
    },
    /** Assigns a column to a field. A column already used elsewhere moves here. */
    setMapping(field: K, column: number | null) {
      expect('mapping')
      const mapping = { ...state.mapping }
      if (column !== null) for (const key of keys) if (mapping[key] === column) mapping[key] = null
      mapping[field] = column
      for (const key of keys) if (mapping[key] !== state.mapping[key]) delete chosen[key]
      set(mapped(mapping))
    },
    /** Settles how a number or date column is read. */
    setFormat(field: K, format: { decimal: Decimal } | { order: DateOrder }) {
      expect('mapping')
      const current: Format | undefined = state.formats[field]
      if (!current) return
      if (current.kind === 'number' && 'decimal' in format) chosen[field] = { ...current, decimal: format.decimal, ambiguous: false }
      if (current.kind === 'date' && 'order' in format) chosen[field] = { ...current, order: format.order, ambiguous: false }
      set(mapped(state.mapping))
    },

    /**
     * Checks every row and moves to review. Yields often, so the page stays responsive.
     * Refuses to run while a date or number column can be read two ways, unless allowAmbiguous is set.
     */
    async validate(options: { allowAmbiguous?: boolean } = {}) {
      expect('mapping')
      if (state.missing.length) throw new Error(`rowmend: map these fields first: ${state.missing.join(', ')}`)
      if (keys.every((k) => state.mapping[k] === null)) throw new Error('rowmend: map at least one column first')
      const unsettled = keys.filter((k) => state.formats[k]?.ambiguous)
      if (unsettled.length && !options.allowAmbiguous) {
        throw new Error(`rowmend: settle these with setFormat first: ${unsettled.join(', ')}`)
      }
      const id = ++run
      const { mapping, formats, headerRow } = state
      history = []
      set({ step: 'validating', progress: 0, error: null })
      try {
        const rows: Row[] = []
        let batch: Promise<Row>[] = []
        let slice = performance.now()
        for (let i = headerRow + 1; i < table.rows.length; i++) {
          const raw = {} as Record<K, string>
          for (const key of keys) {
            const column = mapping[key]
            let text = column === null ? '' : (table.rows[i]![column] ?? '').trim()
            const format = formats[key]
            // Excel numbers use a dot. Match the column so every cell reads the same way.
            if (format?.kind === 'number' && format.decimal === ',' && table.native?.[i]!.has(column!) && !/e/i.test(text)) {
              text = text.replace('.', ',')
            }
            raw[key] = text
          }
          const at = rows.length
          const result = check({ id: at, number: table.numbers[i]!, raw })
          if (isPromise(result)) {
            rows.push(undefined as never)
            batch.push(result.then((row) => (rows[at] = row)))
          } else rows.push(result)
          if (batch.length >= 100 || performance.now() - slice > 12) {
            await Promise.all(batch)
            batch = []
            await new Promise((resolve) => setTimeout(resolve))
            if (id !== run) return
            set({ progress: i / table.rows.length })
            slice = performance.now()
          }
        }
        await Promise.all(batch)
        if (id !== run) return
        if (!rows.length) throw new Error(messages.empty())
        set({ step: 'review', progress: 1, ...reviewed(rows) })
      } catch (error) {
        if (id === run) set({ step: 'mapping', error: messageOf(error) })
      }
    },

    setCell(rowId: number, field: K, text: string) {
      edit(new Map([[rowId, { [field]: text } as Partial<Record<K, string>>]]))
    },
    /** Replaces one value everywhere in a field. Returns how many cells changed. */
    replaceAll(field: K, from: string, to: string) {
      const hits = state.rows.filter((r) => r.raw[field] === from)
      edit(new Map(hits.map((r) => [r.id, { [field]: to } as Partial<Record<K, string>>])))
      return hits.length
    },
    removeRows(rowIds: Iterable<number>) {
      expect('review')
      const gone = new Set(rowIds)
      if (!gone.size) return
      remember()
      set(reviewed(state.rows.filter((r) => !gone.has(r.id))))
    },
    undo() {
      expect('review')
      const rows = history.pop()
      if (rows) set(reviewed(rows))
    },
    /** Returns from review to mapping. Edits are dropped. */
    back() {
      expect('review', 'validating')
      run++
      history = []
      set({ step: 'mapping', rows: [], counts: initial.counts, canUndo: false, progress: 0, error: null })
    },

    /** The invalid rows and what is wrong with them, as CSV to send back to whoever made the file. */
    errorReport() {
      return toCsv([
        ['Row', ...keys.map(labelOf), 'Problems'],
        ...state.rows
          .filter((r) => r.issues.length)
          .map((r) => [r.number, ...keys.map((k) => r.raw[k]), r.issues.map((i) => i.message).join('; ')]),
      ])
    },

    /** Hands clean rows to onComplete and returns them. Throws on invalid rows unless skipInvalid is set. */
    async submit(options: { skipInvalid?: boolean } = {}): Promise<RowOf<F>[]> {
      expect('review')
      const id = run
      while (pending.size) await Promise.all(pending)
      if (id !== run) throw new Error('rowmend: the import was reset')
      expect('review')
      const { invalid } = state.counts
      if (invalid && !options.skipInvalid) throw new Error(`rowmend: ${invalid} rows still have problems`)
      const rows = state.rows.filter((r) => !r.issues.length).map((r) => ({ ...r.values }) as RowOf<F>)
      set({ step: 'submitting', error: null })
      try {
        await config.onComplete?.(rows, { source: state.source!, skipped: invalid })
      } catch (error) {
        if (id === run) set({ step: 'review', error: messageOf(error) })
        throw error
      }
      if (id === run) set({ step: 'done' })
      return rows
    },
    reset() {
      run++
      history = []
      chosen = {}
      table = { rows: [], numbers: [] }
      bytes = null
      content = ''
      workbook = null
      set(initial)
    },
  }
  return importer
}

const isPromise = <T>(value: T | Promise<T>): value is Promise<T> => typeof (value as Promise<T> | null)?.then === 'function'
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
