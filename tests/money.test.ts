import { expect, test } from 'vitest'
import { formatAmount, formatSom, formatYuan, parseMoney } from '../src/lib/money'

test.each([
  ['12,50', 1250], ['12.5', 1250], ['3 600', 360000], ['3\u00a0600,05', 360005], [' 7 ', 700], ['0', 0], ['1,15', 115],
])('parseMoney(%j) = %i', (text, value) => expect(parseMoney(text)).toBe(value))

test.each(['', ' ', 'abc', '-5', '1,234', '1.234,56', '12,', ',5', '1e3', '99999999999999999'])(
  'parseMoney(%j) = null', (text) => expect(parseMoney(text)).toBeNull(),
)

// Пробелы неразрывные, минус настоящий: так требует DESIGN.md.
test.each([
  [360000, '3\u00a0600\u00a0сом'], [3750, '37,50\u00a0сом'], [123456789, '1\u00a0234\u00a0567,89\u00a0сом'],
  [0, '0\u00a0сом'], [-40005, '\u2212400,05\u00a0сом'], [5, '0,05\u00a0сом'],
])('formatSom(%i)', (value, text) => expect(formatSom(value)).toBe(text))

test('суммы без слова «сом» и юани', () => {
  expect(formatAmount(-195000)).toBe('\u22121\u00a0950')
  expect(formatYuan(1250)).toBe('¥12,50')
  expect(formatYuan(600)).toBe('¥6')
})
