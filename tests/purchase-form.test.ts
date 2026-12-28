import { expect, test } from 'vitest'
import { emptyForm, readForm, type Form } from '../src/lib/purchase-form'
import { findLink, formatRate, matches, parseRate, plural } from '../src/lib/text'

const filled = (edit: (form: Form) => void) => {
  const form = emptyForm(12.5, 'mine', '2026-12-28')
  Object.assign(form.goods[0], { nameRu: 'Ночник', price: '12,50' })
  edit(form)
  return form
}
test('незаполненная форма объясняет, чего не хватает', () => {
  const { input, errors } = readForm(emptyForm(null, 'client', '2026-12-28'))
  expect(input).toBeNull()
  expect(Object.keys(errors).sort()).toEqual(['goods.0.nameRu', 'goods.0.parts.0.client', 'goods.0.parts.0.value', 'goods.0.price', 'rate'])
  expect(errors.rate).toBe('Введите курс')
})
test('неверные числа и ссылка', () => {
  const { errors } = readForm(filled((f) => {
    Object.assign(f, { domestic: 'abc', discount: '500', rate: '0' })
    Object.assign(f.goods[0], { weight: '1,5', url: 'javascript:alert(1)' })
    f.goods[0].parts[0].qty = '0'
  }))
  expect(Object.keys(errors).sort()).toEqual(['domestic', 'goods.0.parts.0.qty', 'goods.0.url', 'goods.0.weight', 'rate'])
  expect(readForm(filled((f) => { f.discount = '500' })).errors).toEqual({ discount: 'Скидка больше стоимости' })
})
test('итог сверяется с введённым', () => {
  const read = (total: string) => readForm(filled((f) => { f.goods[0].parts[0].qty = '12'; f.domestic = '6'; f.total = total }))
  expect(read('156')).toMatchObject({ computedFen: 15600, mismatchFen: 0 })
  expect(read('160')).toMatchObject({ computedFen: 15600, mismatchFen: 400 })
  expect(read('')).toMatchObject({ mismatchFen: 0 })
  expect(read('160').input?.totalFen).toBe(16000)
})
test('курс, ссылка из текста, поиск, склонение', () => {
  expect([parseRate('12,5'), parseRate('12.3456'), parseRate('0'), parseRate('12,34567'), parseRate('')]).toEqual([12.5, 12.3456, null, null, null])
  expect(formatRate(12.5)).toBe('12,5')
  expect(findLink('【拼多多】https://mobile.yangkeduo.com/goods.html?id=1 点击')).toBe('https://mobile.yangkeduo.com/goods.html?id=1')
  expect(matches('  НОЧ  зелен ', ['Ночник-кролик', 'Зелёный'])).toBe(true)
  expect(matches('100%', ['Хлопок 100%'])).toBe(true)
  expect(matches('_', ['Ночник'])).toBe(false)
  expect([1, 3, 5, 11, 21, 112].map((n) => plural(n, 'день', 'дня', 'дней'))).toEqual(['день', 'дня', 'дней', 'дней', 'день', 'дней'])
})
