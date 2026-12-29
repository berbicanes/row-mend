import { expect, test } from 'vitest'
import { detectDateOrder, detectDecimal, parseBoolean, parseDate, parseEnum, parseNumber } from '../src/coerce.js'
import { matchColumns, similarity } from '../src/match.js'

test.each([
  ['1234.5', '.', 1234.5], ['1,234.50', '.', 1234.5], ['1.234,50', ',', 1234.5], ['1 234,5', ',', 1234.5],
  ["1'234.5", '.', 1234.5], ['€ 1.200', ',', 1200], ['100 KM', ',', 100], ['$-5', '.', -5], ['(12.50)', '.', -12.5],
  ['.5', '.', 0.5], ['1e3', '.', 1000], ['1,5', '.', null], ['1.5', ',', null], ['12,34,567', '.', null],
  ['12%', '.', null], ['abc', '.', null], ['', '.', null], ['-', '.', null], ['.', '.', null], ['5.', '.', null],
  ['12345678901234567890', '.', null], ['1 2', '.', null],
] as const)('number %j with decimal %j', (raw, decimal, value) => expect(parseNumber(raw, decimal)).toBe(value))

test('decimal mark is proven by the column or reported as ambiguous', () => {
  expect(detectDecimal(['1.234', '5,5'])).toMatchObject({ decimal: ',', ambiguous: false })
  expect(detectDecimal(['1,234', '5.5'])).toMatchObject({ decimal: '.', ambiguous: false })
  expect(detectDecimal(['1.234.567'])).toMatchObject({ decimal: ',', ambiguous: false })
  expect(detectDecimal(['0,125'])).toMatchObject({ decimal: ',', ambiguous: false })
  expect(detectDecimal(['1.234', '20'])).toMatchObject({ ambiguous: true, example: '1.234' })
  expect(detectDecimal(['1.5', '1,5'])).toMatchObject({ ambiguous: true })
  expect(detectDecimal(['1', '20', 'n/a'])).toMatchObject({ ambiguous: false })
})

test.each([
  ['2025-04-03', 'dmy', '2025-04-03'], ['2025-04-03T10:20:00Z', 'dmy', '2025-04-03'], ['3.4.2025.', 'dmy', '2025-04-03'],
  ['31. 12. 2024', 'dmy', '2024-12-31'], ['03/04/2025', 'mdy', '2025-03-04'], ['3/4/25', 'dmy', '2025-04-03'],
  ['3 Apr 2025', 'mdy', '2025-04-03'], ['April 3, 2025', 'dmy', '2025-04-03'], ['29.02.2024', 'dmy', '2024-02-29'],
  ['29.02.2025', 'dmy', null], ['13/13/2025', 'dmy', null], ['3 Foo 2025', 'dmy', null], ['tomorrow', 'dmy', null], ['45000', 'dmy', null],
] as const)('date %j as %s', (raw, order, value) => expect(parseDate(raw, order)).toBe(value))

test('date order is proven by the column or reported as ambiguous', () => {
  expect(detectDateOrder(['03/04/2025', '25/12/2025'])).toMatchObject({ order: 'dmy', ambiguous: false })
  expect(detectDateOrder(['03/04/2025', '12/25/2025'])).toMatchObject({ order: 'mdy', ambiguous: false })
  expect(detectDateOrder(['03/04/2025'])).toMatchObject({ ambiguous: true, example: '03/04/2025' })
  expect(detectDateOrder(['25/12/2025', '12/25/2025'])).toMatchObject({ ambiguous: true })
  expect(detectDateOrder(['04/04/2025', '2025-01-02'])).toMatchObject({ ambiguous: false })
})

test('booleans and options', () => {
  expect(['Yes', 'DA', '0', 'x', 'maybe'].map(parseBoolean)).toEqual([true, true, false, true, null])
  const options = ['free', { value: 'pro', label: 'Pro plan', aliases: ['premium'] }]
  expect(['FREE', 'pro plan', 'Premium', 'gold', '?'].map((x) => parseEnum(x, options))).toEqual(['free', 'pro', 'pro', null, null])
})

test('header similarity', () => {
  expect(similarity('fullName', 'Full Name')).toBe(1)
  expect(similarity('Datum rođenja', 'datum_rodenja')).toBe(1)
  expect(similarity('e-mail', 'Email')).toBeGreaterThan(0.9)
  expect(similarity('quantity', 'Quantiy')).toBeGreaterThan(0.7)
  expect(similarity('Emial', 'email')).toBeGreaterThan(0.7)
  expect(similarity('Full name', 'Company name')).toBeLessThan(0.7)
  expect(similarity('date', 'rate')).toBe(0)
})
test('each column is used once and the best pair wins', () => {
  const fields = { name: {}, companyName: {}, phone: { aliases: ['mobile'] } }
  expect(matchColumns(fields, ['Company name', 'Name', 'MOBILE']).mapping).toEqual({ name: 1, companyName: 0, phone: 2 })
})
