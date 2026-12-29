/**
 * A complete import screen built on rowmend/react.
 * Copy this file and ImportWizard.css into your app and change whatever you like.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Fields, Format, ImporterConfig, ImportRow, RowOf } from 'rowmend'
import { useImporter } from 'rowmend/react'
import './ImportWizard.css'

const PAGE = 50

interface Props<F extends Fields> extends ImporterConfig<F> {
  /** Loaded once on mount. */
  initialFile?: File
  /** Extra controls on the first screen. */
  extras?: (loadFile: (file: File) => void) => ReactNode
  /** Shown after a successful import. */
  done?: (rows: RowOf<F>[]) => ReactNode
}

export function ImportWizard<const F extends Fields>({ initialFile, extras, done, ...config }: Props<F>) {
  const [result, setResult] = useState<RowOf<F>[]>([])
  const importer = useImporter<F>(config)
  const { state } = importer
  const heading = useRef<HTMLHeadingElement>(null)
  const firstStep = useRef(true)

  useEffect(() => {
    if (initialFile) void importer.loadFile(initialFile)
    // Only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Move focus with the screen, so keyboard and screen reader users are not left behind.
  const screen = { idle: 0, parsing: 0, mapping: 1, validating: 1, review: 2, submitting: 2, done: 3 }[state.step]
  useEffect(() => {
    if (firstStep.current) {
      if (screen > 0) firstStep.current = false
      if (initialFile || screen === 0) return
    }
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [screen, initialFile])

  const titles = ['Choose a file', 'Match the columns', 'Fix what needs fixing', 'Import finished']
  return (
    <section className="iw" aria-label="Import">
      <header className="iw-head">
        <h2 ref={heading} tabIndex={-1}>{titles[screen]}</h2>
        <ol className="iw-steps" aria-label="Progress">
          {['File', 'Columns', 'Review'].map((name, i) => (
            <li key={name} aria-current={i === screen ? 'step' : undefined} data-done={i < screen || undefined}>{name}</li>
          ))}
        </ol>
      </header>
      {state.source && screen > 0 && screen < 3 && (
        <p className="iw-source">
          <strong>{state.source.name}</strong>
          <button type="button" className="iw-link" onClick={importer.reset}>Use another file</button>
        </p>
      )}
      {state.error && <p className="iw-alert" role="alert">{state.error}</p>}
      {screen < 3 && state.warnings.map((w) => <p key={w} className="iw-alert" data-kind="warning">{w}</p>)}

      {screen === 0 && <Upload importer={importer} extras={extras?.((file) => void importer.loadFile(file))} />}
      {screen === 1 && <Mapping importer={importer} />}
      {screen === 2 && <Review importer={importer} onDone={(rows) => setResult(rows as RowOf<F>[])} />}
      {screen === 3 && (
        <div className="iw-body">
          <p>{plural(result.length, 'row')} imported.</p>
          {done?.(result)}
          <div className="iw-actions">
            <button type="button" onClick={importer.reset}>Import another file</button>
          </div>
        </div>
      )}
    </section>
  )
}

type AnyImporter = Pick<
  ReturnType<typeof useImporter<Fields>>,
  | 'state' | 'fields' | 'isDragging' | 'getInputProps' | 'getDropzoneProps' | 'loadText' | 'setHeaderRow' | 'setEncoding'
  | 'setDelimiter' | 'selectSheet' | 'setMapping' | 'setFormat' | 'validate' | 'setCell' | 'replaceAll' | 'removeRows' | 'undo' | 'back'
  | 'errorReport' | 'submit'
>

function Upload({ importer, extras }: { importer: AnyImporter; extras?: ReactNode }) {
  const [pasted, setPasted] = useState('')
  const id = useId()
  if (importer.state.step === 'parsing') return <p className="iw-body" role="status">Reading the file…</p>
  return (
    <div className="iw-body">
      <label className="iw-drop" data-over={importer.isDragging || undefined} {...importer.getDropzoneProps()}>
        <input {...importer.getInputProps()} />
        <strong>Drop a file here, or choose one</strong>
        <span>CSV, TSV or Excel (.xlsx)</span>
      </label>
      {extras}
      <details>
        <summary>Paste cells instead</summary>
        <label htmlFor={id}>Copy the cells in your spreadsheet, headers included, and paste them here.</label>
        <textarea id={id} rows={5} value={pasted} onChange={(e) => setPasted(e.target.value)} />
        <button type="button" disabled={!pasted.trim()} onClick={() => importer.loadText(pasted)}>Use pasted cells</button>
      </details>
    </div>
  )
}

function Mapping({ importer }: { importer: AnyImporter }) {
  const { state, fields } = importer
  const { source, columns } = state
  const id = useId()
  const open = Object.values(state.formats).filter((f) => f?.ambiguous).length
  const unused = columns.filter((c) => !Object.values(state.mapping).includes(c.index))

  if (state.step === 'validating') {
    return (
      <div className="iw-body" role="status">
        <label htmlFor={id}>Checking every row…</label>
        <progress id={id} value={state.progress} />
      </div>
    )
  }
  const blocked = state.missing.length
    ? `Still needs a column: ${state.missing.map((k) => fields[k]!.label ?? k).join(', ')}`
    : unused.length === columns.length
      ? 'Choose at least one column'
      : open
      ? `Answer the ${open === 1 ? 'question' : `${open} questions`} above to continue`
      : ''
  return (
    <div className="iw-body">
      <div className="iw-options">
        {source?.sheets && source.sheets.length > 1 && (
          <label>
            Sheet
            <select value={source.sheet} onChange={(e) => importer.selectSheet(e.target.value)}>
              {source.sheets.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        )}
        <label>
          Headers are in
          <select value={state.headerRow} onChange={(e) => importer.setHeaderRow(Number(e.target.value))}>
            {state.head.map((row, i) => (
              <option key={i} value={i}>{clip(row.filter((c) => c.trim()).join(' · '), 48)}</option>
            ))}
          </select>
        </label>
        {source?.kind === 'csv' && (
          <label>
            Columns are split by
            <select value={source.delimiter} onChange={(e) => importer.setDelimiter(e.target.value)}>
              {[[',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab'], ['|', 'Vertical bar'], ['', 'Nothing, it’s one column']].map(([value, name]) => (
                <option key={name} value={value}>{name}</option>
              ))}
            </select>
          </label>
        )}
        {source?.encoding && source.encoding !== 'utf-8' && (
          <label>
            Letters look wrong?
            <select value={source.encoding} onChange={(e) => importer.setEncoding(e.target.value)}>
              {['windows-1252', 'windows-1250', 'windows-1251', 'windows-1254', 'utf-16le', 'utf-16be', 'utf-8'].map((e) => (
                <option key={e}>{e}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <ul className="iw-map">
        {Object.entries(fields).map(([key, field]) => {
          const label = field.label ?? key
          const index = state.mapping[key]!
          const format = state.formats[key]
          return (
            <li key={key} data-missing={state.missing.includes(key) || undefined}>
              <label htmlFor={`${id}-${key}`}>{label}{field.required && <small> required</small>}</label>
              <select
                id={`${id}-${key}`}
                value={index ?? ''}
                onChange={(e) => importer.setMapping(key, e.target.value === '' ? null : Number(e.target.value))}
              >
                <option value="">Not in this file</option>
                {columns.map((c) => <option key={c.index} value={c.index}>{c.name}</option>)}
              </select>
              <span className="iw-samples">{index === null ? '' : columns[index]?.samples.join(', ')}</span>
              {format && <FormatChoice label={label} format={format} onPick={(f) => importer.setFormat(key, f)} />}
            </li>
          )
        })}
      </ul>
      {unused.length > 0 && <p className="iw-note">Not imported: {unused.map((c) => c.name).join(', ')}</p>}
      <div className="iw-actions">
        <button type="button" className="iw-primary" disabled={!!blocked} onClick={() => importer.validate()}>Check the rows</button>
        <span role="status">{blocked}</span>
      </div>
    </div>
  )
}

/** Asks only when the file itself does not settle how a column should be read. */
function FormatChoice({ label, format, onPick }: {
  label: string
  format: Format
  onPick: (format: { decimal: '.' | ',' } | { order: 'dmy' | 'mdy' }) => void
}) {
  const [asked] = useState(format.ambiguous)
  if (!asked && !format.ambiguous) return null
  const { example } = format
  const options =
    format.kind === 'date'
      ? (['dmy', 'mdy'] as const).map((order) => ({
          text: example ? readDate(example, order) : order === 'dmy' ? 'Day first' : 'Month first',
          picked: !format.ambiguous && format.order === order,
          pick: () => onPick({ order }),
        }))
      : ([',', '.'] as const).map((decimal) => ({
          text: example ? readNumber(example, decimal) : decimal === ',' ? 'Decimal comma' : 'Decimal point',
          picked: !format.ambiguous && format.decimal === decimal,
          pick: () => onPick({ decimal }),
        }))
  return (
    <div className="iw-ask" role="group" aria-label={`How to read ${label}`} data-open={format.ambiguous || undefined}>
      <span>{example ? <>In this file, <b>{example}</b> means</> : 'This column mixes two formats. Read it as'}</span>
      {options.map((o) => (
        <button type="button" key={o.text} aria-pressed={o.picked} onClick={o.pick}>{o.text}</button>
      ))}
    </div>
  )
}

function Review({ importer, onDone }: { importer: AnyImporter; onDone: (rows: unknown[]) => void }) {
  const { state, fields } = importer
  const { rows, counts } = state
  const keys = Object.keys(fields).filter((k) => state.mapping[k] !== null)
  const [onlyProblems, setOnlyProblems] = useState(counts.invalid > 0)
  // Rows stay on screen after they are fixed, so nothing jumps while someone is typing.
  const [listed, setListed] = useState(() => new Set(rows.filter((r) => r.issues.length).map((r) => r.id)))
  const [page, setPage] = useState(0)
  const [offer, setOffer] = useState<{ key: string; from: string; to: string; count: number } | null>(null)
  const busy = state.step === 'submitting'
  const whenReleased = useMouseRelease()

  const visible = onlyProblems ? rows.filter((r) => listed.has(r.id) || r.issues.length) : rows
  const pages = Math.max(1, Math.ceil(visible.length / PAGE))
  const current = Math.min(page, pages - 1)

  function filter(problems: boolean) {
    setListed(new Set(rows.filter((r) => r.issues.length).map((r) => r.id)))
    setOnlyProblems(problems)
    setPage(0)
  }
  function commit(row: ImportRow, key: string, text: string) {
    const from = row.raw[key]!
    if (text === from) return
    const wrong = row.issues.some((i) => i.field === key && i.code !== 'duplicate')
    const count = wrong && from ? rows.filter((r) => r.id !== row.id && r.raw[key] === from).length : 0
    importer.setCell(row.id, key, text)
    setOffer(count ? { key, from, to: text, count } : null)
  }
  async function submit(skipInvalid: boolean) {
    try {
      onDone(await importer.submit({ skipInvalid }))
    } catch {
      // The importer is back in review and state.error says why.
    }
  }

  return (
    <div className="iw-body">
      <div className="iw-bar">
        <div role="group" aria-label="Show">
          <button type="button" aria-pressed={onlyProblems} onClick={() => filter(true)}>Problems ({counts.invalid})</button>
          <button type="button" aria-pressed={!onlyProblems} onClick={() => filter(false)}>All rows ({counts.total})</button>
        </div>
        <button type="button" disabled={!state.canUndo || busy} onClick={() => { importer.undo(); setOffer(null) }}>Undo</button>
        {counts.invalid > 0 && (
          <button type="button" onClick={() => download('problems.csv', importer.errorReport())}>Download problems</button>
        )}
      </div>
      {offer && (
        <p className="iw-offer" role="status">
          <span>{plural(offer.count, 'other row')} also {offer.count === 1 ? 'has' : 'have'} “{offer.from}”.</span>
          <button type="button" onClick={() => { importer.replaceAll(offer.key, offer.from, offer.to); setOffer(null) }}>
            {offer.to ? `Change to “${offer.to}”` : 'Clear too'}
          </button>
        </p>
      )}
      {visible.length === 0 ? (
        <p className="iw-empty">{counts.total ? 'Every row is ready to import.' : 'There are no rows left. Undo, or use another file.'}</p>
      ) : (
        <div className="iw-scroll" tabIndex={0} role="region" aria-label="Rows">
          <table>
            <thead>
              <tr>
                <th scope="col">Row</th>
                {keys.map((k) => <th scope="col" key={k}>{fields[k]!.label ?? k}</th>)}
                <th><span className="iw-hidden">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(current * PAGE, (current + 1) * PAGE).map((row) => (
                <tr key={row.id}>
                  <th scope="row">
                    {row.number}
                    {row.issues.filter((i) => !i.field || !keys.includes(i.field)).map((i) => <em key={i.message}>{i.message}</em>)}
                  </th>
                  {keys.map((key) => (
                    <Cell
                      key={key}
                      label={`${fields[key]!.label ?? key}, row ${row.number}`}
                      value={row.raw[key]!}
                      problem={row.issues.filter((i) => i.field === key).map((i) => i.message).join('. ')}
                      disabled={busy}
                      whenReleased={whenReleased}
                      onCommit={(text) => commit(row, key, text)}
                    />
                  ))}
                  <td>
                    <button type="button" className="iw-link" disabled={busy} aria-label={`Remove row ${row.number}`} onClick={() => importer.removeRows([row.id])}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="iw-pages" aria-label="Pages">
          <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
          <span>Page {current + 1} of {pages}</span>
          <button type="button" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</button>
        </nav>
      )}
      <div className="iw-actions">
        <button type="button" className="iw-primary" disabled={busy || counts.valid === 0} onClick={() => submit(counts.invalid > 0)}>
          {busy ? 'Importing…' : `Import ${plural(counts.valid, 'row')}`}
        </button>
        <button type="button" disabled={busy} onClick={importer.back}>Back to columns</button>
        <span role="status">{counts.invalid ? `${plural(counts.invalid, 'row')} with problems will be left out` : 'No problems left'}</span>
      </div>
    </div>
  )
}

/**
 * Clicking a button while editing a cell saves the cell first. That can add or remove a message and
 * move the button from under the mouse, so the save waits until the mouse is up, just before the click.
 */
function useMouseRelease() {
  const pressed = useRef(false)
  const waiting = useRef<(() => void)[]>([])
  useEffect(() => {
    const down = () => void (pressed.current = true)
    const up = () => {
      pressed.current = false
      for (const run of waiting.current.splice(0)) run()
    }
    window.addEventListener('mousedown', down, true)
    window.addEventListener('mouseup', up, true)
    window.addEventListener('dragend', up, true)
    return () => {
      window.removeEventListener('mousedown', down, true)
      window.removeEventListener('mouseup', up, true)
      window.removeEventListener('dragend', up, true)
    }
  }, [])
  return useCallback((run: () => void) => {
    if (pressed.current) waiting.current.push(run)
    else run()
  }, [])
}

function Cell({ label, value, problem, disabled, whenReleased, onCommit }: {
  label: string
  value: string
  problem: string
  disabled: boolean
  whenReleased: (run: () => void) => void
  onCommit: (text: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const id = useId()
  return (
    <td>
      <input
        aria-label={label}
        aria-invalid={!!problem}
        aria-describedby={problem ? id : undefined}
        disabled={disabled}
        style={{ minWidth: `${Math.min(32, Math.max(12, value.length + 3))}ch` }}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft === null) return
          whenReleased(() => {
            onCommit(draft)
            setDraft(null)
          })
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && draft !== null) {
            onCommit(draft)
            setDraft(null)
          }
          if (e.key === 'Escape') setDraft(null)
        }}
      />
      {problem && <em id={id}>{problem}</em>}
    </td>
  )
}

export function download(name: string, text: string) {
  // The byte order mark tells Excel the file is UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const plural = (n: number, noun: string) => `${n.toLocaleString('en')} ${noun}${n === 1 ? '' : 's'}`
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

function readDate(example: string, order: 'dmy' | 'mdy'): string {
  const [a, b, y] = example.match(/\d+/g)!.map(Number) as [number, number, number]
  const [day, month] = order === 'dmy' ? [a, b] : [b, a]
  const year = y > 99 ? y : y + (y < 50 ? 2000 : 1900)
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}
function readNumber(example: string, decimal: '.' | ','): string {
  const digits = example.replace(/[^\d.,]/g, '')
  const mark = digits.includes(',') ? ',' : '.'
  const [whole, rest] = digits.split(mark) as [string, string]
  return mark === decimal ? `${whole} and ${Number(rest)} thousandths` : `${Number(whole + rest).toLocaleString('en')}, a whole number`
}
