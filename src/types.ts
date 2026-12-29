/** The parts of the Standard Schema v1 interface used here (https://standardschema.dev). */
export interface StandardSchema<Output = unknown> {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    readonly validate: (value: unknown) => SchemaResult<Output> | Promise<SchemaResult<Output>>
    readonly types?: { readonly input: unknown; readonly output: Output } | undefined
  }
}
export type SchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<{ readonly message: string }> }

export type EnumOption = string | { value: string; label?: string; aliases?: readonly string[] }

interface FieldBase {
  /** Name shown to people and used for column matching. Defaults to the key. */
  label?: string
  /** Other headers this field is known by, in any language. */
  aliases?: readonly string[]
  /** The column must be mapped and the cell must not be empty. */
  required?: boolean
  /** Report every repeat of an earlier value. */
  unique?: boolean
  /** Any Standard Schema validator. Runs after type conversion, on non-empty cells. */
  schema?: StandardSchema<any>
}
export type Field =
  | (FieldBase & { type?: 'string' })
  | (FieldBase & { type: 'number'; decimal?: Decimal })
  | (FieldBase & { type: 'date'; order?: DateOrder })
  | (FieldBase & { type: 'boolean' })
  | (FieldBase & { type: 'enum'; options: readonly EnumOption[] })
export type Fields = Record<string, Field>

export type Decimal = '.' | ','
export type DateOrder = 'dmy' | 'mdy'

type OptionValue<O> = O extends string ? O : O extends { value: infer V } ? V : never
type CellValue<F> = F extends { schema: { readonly '~standard': { readonly types?: infer T } } }
  ? NonNullable<T> extends { readonly output: infer O } ? O : unknown
  : F extends { type: 'number' } ? number
  : F extends { type: 'boolean' } ? boolean
  : F extends { type: 'enum'; options: readonly (infer O)[] } ? OptionValue<O>
  : string
type Simplify<T> = { [K in keyof T]: T[K] } & {}

/** The typed row produced by a set of fields. */
export type RowOf<F extends Fields> = Simplify<
  { -readonly [K in keyof F as F[K] extends { required: true } ? K : never]: CellValue<F[K]> } & {
    -readonly [K in keyof F as F[K] extends { required: true } ? never : K]?: CellValue<F[K]>
  }
>

export type IssueCode = 'required' | 'type' | 'schema' | 'duplicate' | 'row'
export interface Issue<K = string> {
  /** null when the problem belongs to the whole row. */
  field: K | null
  code: IssueCode
  message: string
}
export interface ImportRow<K extends string = string> {
  id: number
  /** Row number as a spreadsheet shows it. */
  number: number
  /** Cell text, as read from the file or edited. */
  raw: Readonly<Record<K, string>>
  values: Readonly<Partial<Record<K, unknown>>>
  issues: readonly Issue<K>[]
}
export interface Column { index: number; name: string; samples: string[] }

export type Format =
  | { kind: 'number'; decimal: Decimal; ambiguous: boolean; example?: string }
  | { kind: 'date'; order: DateOrder; ambiguous: boolean; example?: string }

export interface SourceInfo {
  name: string
  kind: 'csv' | 'xlsx'
  encoding?: string
  delimiter?: string
  sheets?: string[]
  sheet?: string
}
export type Step = 'idle' | 'parsing' | 'mapping' | 'validating' | 'review' | 'submitting' | 'done'

export interface ImporterState<K extends string = string> {
  step: Step
  source: SourceInfo | null
  /** First rows of the file, for picking the header row. */
  head: string[][]
  headerRow: number
  columns: Column[]
  mapping: Record<K, number | null>
  /** Required fields that have no column yet. */
  missing: K[]
  /** How number and date columns are read. Ask the user when `ambiguous` is true. */
  formats: Partial<Record<K, Format>>
  rows: readonly ImportRow<K>[]
  counts: { total: number; valid: number; invalid: number }
  /** 0 to 1 while validating. */
  progress: number
  canUndo: boolean
  warnings: string[]
  error: string | null
}

export interface Messages {
  required: (label: string) => string
  number: (label: string) => string
  date: (label: string) => string
  boolean: (label: string) => string
  enum: (label: string, options: string[]) => string
  duplicate: (label: string, firstRow: number) => string
  empty: () => string
  tooLarge: (maxBytes: number) => string
  tooManyRows: (maxRows: number) => string
  unclosedQuote: () => string
  /** Some rows have more cells than the header, so data may have shifted. */
  extraCells: (count: number, firstRow: number) => string
  legacyExcel: () => string
  notReadable: () => string
}

export interface CompleteMeta { source: SourceInfo; skipped: number }

export interface ImporterConfig<F extends Fields> {
  fields: F
  /** Cross-field checks. Runs only when every cell in the row is fine. */
  validateRow?: (
    row: RowOf<F>,
  ) => RowIssue<F>[] | null | undefined | void | Promise<RowIssue<F>[] | null | undefined | void>
  /** Receives the clean rows. If it throws, the importer returns to review with the error. */
  onComplete?: (rows: RowOf<F>[], meta: CompleteMeta) => unknown
  messages?: Partial<Messages>
  /** Default 50 MB. */
  maxBytes?: number
  /** Default 200,000. */
  maxRows?: number
}
export interface RowIssue<F extends Fields> { field?: keyof F & string; message: string }
