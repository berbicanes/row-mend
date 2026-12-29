import { readFileSync } from 'node:fs'
import * as v from 'valibot'
import { describe, expect, expectTypeOf, test, vi } from 'vitest'
import { z } from 'zod'
import { createImporter } from '../src/index.js'

const people = {
  fullName: { label: 'Full name', aliases: ['Ime i prezime'], required: true },
  email: { required: true, unique: true, schema: z.email('Not a valid email') },
  born: { type: 'date', label: 'Birth date', aliases: ['Datum rođenja'] },
  salary: { type: 'number', aliases: ['Plata'] },
  plan: { type: 'enum', options: ['free', 'pro'] },
} as const
const fixture = (name: string) => new File([readFileSync(new URL(`fixtures/${name}`, import.meta.url))], name)

test('messy file to typed rows', async () => {
  const onComplete = vi.fn()
  const importer = createImporter({ fields: people, onComplete })
  await importer.loadText(
    'Customer export 2025;;;;\n\nIme i prezime;E-mail;Datum rođenja;Plata;Plan\n' +
      'Ana Kovač;ana@x.ba;25.12.1990;1.250,50;PRO\n;bad;31.02.1990;abc;gold\nIvo;ana@x.ba;;;\n',
  )
  expect(importer.getState()).toMatchObject({
    step: 'mapping', headerRow: 1, missing: [],
    mapping: { fullName: 0, email: 1, born: 2, salary: 3, plan: 4 },
    formats: { born: { order: 'dmy', ambiguous: false }, salary: { decimal: ',', ambiguous: false } },
  })
  await importer.validate()
  const { rows, counts } = importer.getState()
  expect(counts).toEqual({ total: 3, valid: 1, invalid: 2 })
  expect(rows[1]!.issues.map((i) => [i.field, i.code])).toEqual([
    ['fullName', 'required'], ['email', 'schema'], ['born', 'type'], ['salary', 'type'], ['plan', 'type'],
  ])
  expect(rows[2]!.issues).toEqual([{ field: 'email', code: 'duplicate', message: 'email is the same as in row 4' }])
  expect(importer.errorReport().split('\r\n')).toHaveLength(3)

  await expect(importer.submit()).rejects.toThrow('2 rows')
  importer.setCell(2, 'email', 'ivo@x.ba')
  importer.removeRows([1])
  expect(importer.getState().counts).toEqual({ total: 2, valid: 2, invalid: 0 })
  const result = await importer.submit()
  expect(result).toEqual([
    { fullName: 'Ana Kovač', email: 'ana@x.ba', born: '1990-12-25', salary: 1250.5, plan: 'pro' },
    { fullName: 'Ivo', email: 'ivo@x.ba' },
  ])
  expect(onComplete).toHaveBeenCalledWith(result, expect.objectContaining({ skipped: 0 }))
  expect(importer.getState().step).toBe('done')
  expectTypeOf(result[0]!).toEqualTypeOf<{ fullName: string; email: string; born?: string; salary?: number; plan?: 'free' | 'pro' }>()
})

test('ambiguous columns are flagged until settled, and settling changes the values', async () => {
  const importer = createImporter({ fields: { day: { type: 'date' }, price: { type: 'number' } } })
  await importer.loadText('day,price\n03/04/2025,1.234\n')
  expect(importer.getState().formats).toMatchObject({ day: { ambiguous: true }, price: { ambiguous: true } })
  await expect(importer.validate()).rejects.toThrow('day, price')
  importer.setFormat('day', { order: 'mdy' })
  importer.setFormat('price', { decimal: ',' })
  expect(importer.getState().formats).toMatchObject({ day: { ambiguous: false }, price: { ambiguous: false } })
  await importer.validate()
  expect(await importer.submit()).toEqual([{ day: '2025-03-04', price: 1234 }])
})

test('mapping moves a column between fields and guards required ones', async () => {
  const importer = createImporter({ fields: { a: { required: true }, b: {} } })
  await importer.loadText('a,b\n1,2')
  importer.setMapping('b', 0)
  expect(importer.getState()).toMatchObject({ mapping: { a: null, b: 0 }, missing: ['a'] })
  await expect(importer.validate()).rejects.toThrow('a')
  importer.setHeaderRow(0)
  expect(importer.getState().missing).toEqual([])
})

test('editing, replacing, undo and duplicates', async () => {
  const importer = createImporter({ fields: { id: { unique: true }, plan: { type: 'enum', options: ['pro'] } } })
  await importer.loadText('id,plan\n1,gold\n1,gold\n2,pro')
  await importer.validate()
  expect(importer.replaceAll('plan', 'gold', 'pro')).toBe(2)
  expect(importer.getState().counts.invalid).toBe(1)
  importer.setCell(0, 'id', '9')
  expect(importer.getState().counts.invalid).toBe(0)
  importer.undo()
  importer.undo()
  expect(importer.getState()).toMatchObject({ counts: { invalid: 2 }, canUndo: false })
  importer.back()
  expect(importer.getState()).toMatchObject({ step: 'mapping', rows: [] })
})

test('async schemas: the newest edit wins and submit waits for it', async () => {
  const waits: Record<string, number> = { slow: 40, fast: 5 }
  const schema = v.pipeAsync(v.string(), v.checkAsync(async (x) => {
    await new Promise((r) => setTimeout(r, waits[x] ?? 0))
    return x !== 'slow'
  }, 'Too slow'))
  const importer = createImporter({ fields: { x: { schema } } })
  await importer.loadText('x\na\nb')
  await importer.validate()
  importer.setCell(0, 'x', 'slow')
  importer.setCell(0, 'x', 'fast')
  expect(await importer.submit()).toEqual([{ x: 'fast' }, { x: 'b' }])
  await new Promise((r) => setTimeout(r, 60))
  expect(importer.getState().rows[0]!.issues).toEqual([])
})

test('row checks, schema transforms and skipping invalid rows', async () => {
  const importer = createImporter({
    fields: {
      from: { type: 'number', required: true },
      to: { type: 'number', required: true, schema: z.number().transform((n) => ({ n })) },
    },
    validateRow: (row) => (row.from > row.to.n ? [{ field: 'to', message: 'Ends before it starts' }] : undefined),
  })
  await importer.loadText('from,to\n1,2\n5,3')
  await importer.validate()
  expect(importer.getState().rows[1]!.issues).toEqual([{ field: 'to', code: 'row', message: 'Ends before it starts' }])
  expect(await importer.submit({ skipInvalid: true })).toEqual([{ from: 1, to: { n: 2 } }])
})

test('a failing onComplete returns to review and can be retried', async () => {
  let fail = true
  const importer = createImporter({ fields: { a: {} }, onComplete: () => { if (fail) throw new Error('Offline') } })
  await importer.loadText('a\n1')
  await importer.validate()
  await expect(importer.submit()).rejects.toThrow('Offline')
  expect(importer.getState()).toMatchObject({ step: 'review', error: 'Offline' })
  fail = false
  await importer.submit()
  expect(importer.getState().step).toBe('done')
})

test('bad input is reported, not thrown', async () => {
  const importer = createImporter({ fields: { a: {} }, maxRows: 2, maxBytes: 100 })
  await importer.loadFile(undefined)
  expect(importer.getState().step).toBe('idle')
  await importer.loadText('')
  expect(importer.getState()).toMatchObject({ step: 'idle', error: 'The file has no data rows.' })
  await importer.loadText('a\n1\n2\n3')
  expect(importer.getState().error).toMatch('more than 2 rows')
  await importer.loadFile(new File(['x'.repeat(101)], 'big.csv'))
  expect(importer.getState().error).toMatch('larger')
  await importer.loadFile(new File(['PK\u0003\u0004 broken'], 'bad.xlsx'))
  expect(importer.getState().error).toMatch('.xlsx')
  await importer.loadText('a\n"1')
  expect(importer.getState().warnings).toHaveLength(1)
  await importer.loadText('a')
  await importer.validate()
  expect(importer.getState()).toMatchObject({ step: 'mapping', error: 'The file has no data rows.' })
})

test('a newer file replaces one still loading', async () => {
  const importer = createImporter({ fields: { a: {} } })
  const first = importer.loadText('a\nold')
  await Promise.all([first, importer.loadText('a\nnew', 'new.csv')])
  expect(importer.getState().source?.name).toBe('new.csv')
})

test('encoding can be corrected', async () => {
  const importer = createImporter({ fields: { a: {} } })
  await importer.loadFile(new File([new Uint8Array([97, 10, 0xe8])], 'x.csv'))
  importer.setEncoding('windows-1252')
  expect(importer.getState()).toMatchObject({ source: { encoding: 'windows-1252' }, columns: [{ samples: ['è'] }] })
})

describe('xlsx written by openpyxl', () => {
  test('dates, numbers, gaps, sheets and header offset', async () => {
    const importer = createImporter({ fields: people })
    await importer.loadFile(fixture('people.xlsx'))
    expect(importer.getState()).toMatchObject({
      error: null, step: 'mapping', headerRow: 1, source: { kind: 'xlsx', sheets: ['People', 'Other'], sheet: 'People' },
      formats: { born: { ambiguous: false } },
    })
    await importer.validate()
    const { rows } = importer.getState()
    expect(rows.map((r) => r.number)).toEqual([4, 5, 7])
    expect(rows.map((r) => r.values)).toEqual([
      { fullName: 'Ana <Kovač> & co', email: 'ana@x.ba', born: '1990-12-25', salary: 1.234, plan: 'pro' },
      { fullName: 'Ivo', email: 'ivo@x.ba', born: '2024-02-29', salary: 1250.5 },
      { fullName: 'Mia', email: 'mia@x.ba', salary: 0.3 },
    ])
    importer.back()
    await importer.selectSheet('Other')
    expect(importer.getState()).toMatchObject({ source: { sheet: 'Other' }, columns: [{ name: 'email' }] })
  })
})

test('100,000 rows', async () => {
  const importer = createImporter({ fields: people })
  const lines = Array.from({ length: 100_000 }, (_, i) => `Person ${i},p${i}@example.com,2001-02-03,${i}.5,pro`)
  let updates = 0
  importer.subscribe(() => updates++)
  const start = performance.now()
  await importer.loadText(`Full name,Email,Birth date,Salary,Plan\n${lines.join('\n')}`)
  await importer.validate()
  const total = performance.now() - start
  const edit = performance.now()
  importer.setCell(5, 'email', 'new@example.com')
  console.log(`100k rows: ${total.toFixed(0)} ms, one edit: ${(performance.now() - edit).toFixed(0)} ms, ${updates} updates`)
  expect(importer.getState().counts).toEqual({ total: 100_000, valid: 100_000, invalid: 0 })
  expect(updates).toBeGreaterThan(5)
}, 30_000)

test('cells beyond the header are never dropped quietly', async () => {
  const importer = createImporter({ fields: { n: { type: 'number' } } })
  await importer.loadText('n\n1,5\n20')
  expect(importer.getState().warnings[0]).toMatch('1 row has more cells than the header, starting at row 2')
  importer.setDelimiter('')
  expect(importer.getState().warnings).toEqual([])
  await importer.validate()
  expect(await importer.submit()).toEqual([{ n: 1.5 }, { n: 20 }])
})

test('files that are not spreadsheets say so', async () => {
  const importer = createImporter({ fields: { a: {} } })
  await importer.loadFile(new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])], 'old.xls'))
  expect(importer.getState().error).toMatch('.xls')
  await importer.loadFile(new File([new Uint8Array(500).map((_, i) => i * 7)], 'x.pdf'))
  expect(importer.getState()).toMatchObject({ step: 'idle', error: 'This does not look like a CSV or Excel file.' })
  await importer.loadFile(new File([new Uint8Array(new Uint16Array([...'a\nČ'].map((c) => c.charCodeAt(0))).buffer)], 'x.csv'))
  expect(importer.getState().columns[0]).toMatchObject({ name: 'a', samples: ['Č'] })
})

test('refuses to import when nothing is mapped', async () => {
  const importer = createImporter({ fields: { a: {} } })
  await importer.loadText('zzz\n1')
  await expect(importer.validate()).rejects.toThrow('at least one column')
})
