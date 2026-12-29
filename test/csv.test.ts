import { expect, test } from 'vitest'
import { detectDelimiter, parseCsv, toCsv } from '../src/csv.js'
import { decode } from '../src/encoding.js'

const rows = (text: string, d = ',') => parseCsv(text, d).rows

test('quotes, escaped quotes, newlines and delimiters inside cells', () => {
  expect(rows('a,"b ""x"", c"\r\n"line 1\nline 2",d')).toEqual([['a', 'b "x", c'], ['line 1\nline 2', 'd']])
})
test('empty cells, trailing delimiter and trailing newline', () => {
  expect(rows('a,,c,\n1,2,3,4\n')).toEqual([['a', '', 'c', ''], ['1', '2', '3', '4']])
})
test('space before a quote, text after one, and quotes mid-cell', () => {
  expect(rows('a, "b, c"\n"x"y,5" pipe')).toEqual([['a', 'b, c'], ['xy', '5" pipe']])
})
test('old Mac line endings', () => expect(rows('a,b\rc,d')).toEqual([['a', 'b'], ['c', 'd']]))
test('reports a quote that never closes', () => {
  expect(parseCsv('a,b\n"c,d\ne,f', ',')).toEqual({ rows: [['a', 'b'], ['c,d\ne,f']], unclosedQuote: true })
})
test.each([
  ['a,b\n1,2', ','],
  ['a;b\n1,5;2,5\n3,5;4,5', ';'],
  ['a\tb, c\n1\t2', '\t'],
  ['a|b\n1|2', '|'],
  ['Report, 2025\n\na;b;c\n1;2;3\n4;5;6', ';'],
  ['just one column\nx', ','],
])('detects the delimiter of %j', (text, d) => expect(detectDelimiter(text)).toBe(d))

test('written CSV round-trips and cannot run formulas', () => {
  expect(rows(toCsv([['a,b', 'say "hi"', 'x\ny']]))).toEqual([['a,b', 'say "hi"', 'x\ny']])
  expect(toCsv([['=1+1', '@x', '-5', '+1.5', '-cmd']])).toBe("'=1+1,'@x,-5,+1.5,'-cmd")
})

test('encodings', () => {
  const utf16 = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...'Čaj'].map((c) => c.charCodeAt(0))).buffer)])
  expect(decode(utf16).text).toBe('Čaj')
  // "Đorđe Kovačević" in Windows-1250
  expect(decode(new Uint8Array([0xd0, 111, 114, 0xf0, 101, 32, 75, 111, 118, 97, 0xe8, 101, 118, 105, 0xe6])).text).toBe('Đorđe Kovačević')
  // "José Muñoz" and "Hélène" in Windows-1252
  expect(decode(new Uint8Array([74, 111, 115, 0xe9, 32, 77, 117, 0xf1, 111, 122])).text).toBe('José Muñoz')
  expect(decode(new Uint8Array([72, 0xe9, 108, 0xe8, 110, 101])).text).toBe('Hélène')
})
