import { expect, test, vi } from 'vitest'
import type { Data } from '../src/lib/db/data'
import { searchAll } from '../src/lib/db/search'

vi.mock('../src/lib/supabase', () => ({ supabase: {} }))

const at = '2026-12-01T00:00:00Z'
const item = (id: string, over: object) => ({
  id, created_at: at, order_id: null, purchase_id: null, parcel_id: null, name_ru: null, name_zh: null, params: {}, qty: 1, unit_price_fen: 100, weight_g: null,
  est_cargo_tyiyn: null, est_days: null, seller: null, note: null, wish: null, pricing_mode: null, pricing_value: null, photo_path: null, ...over,
})
const order = (id: string, client_id: string, stage: string) => ({ id, created_at: at, client_id, stage, given_on: stage === 'given' ? '2026-12-20' : null, note: null })
const buy = (id: string, over: object) => ({ id, created_at: at, platform: 'pinduoduo', order_no: null, ordered_on: '2026-12-01', seller: null, domestic_fen: 0, discount_fen: 0, rate: 12, track_numbers: [], ...over })
const data = {
  settings: { rate: 12, delay_days: 20 }, shots: [], payments: [], expenses: [],
  clients: [{ id: 'a', created_at: at, name: 'Айгуль', contact: '+996 555 010 203', note: null }, { id: 'n', created_at: at, name: 'Нурбек', contact: null, note: 'скидка 50% обещана' }, { id: 'e', created_at: at, name: 'Семён', contact: null, note: null }],
  orders: [order('o1', 'a', 'transit'), order('o2', 'n', 'given'), order('o3', 'n', 'planned'), order('o4', 'a', 'cancelled')],
  purchases: [buy('b1', { order_no: '251218-00123', seller: 'Лавка Ли' }), buy('b2', { track_numbers: ['YT 123-456 789'] }), buy('b3', {})],
  parcels: [{ id: 'p', created_at: at, track_numbers: ['SF900800'], cargo_tyiyn: null, cargo_on: null, sent_on: '2026-12-05', arrived_on: null }],
  items: [
    item('own', { purchase_id: 'b1', name_ru: 'Ночник-кролик', name_zh: '兔子夜灯' }),
    item('wish', { name_ru: 'Чайник', wish: 'зелёный, со свистком' }),
    item('i1', { order_id: 'o1', purchase_id: 'b2', parcel_id: 'p', name_ru: 'Плед' }),
    item('i2', { order_id: 'o1', purchase_id: 'b2', name_ru: 'Ночник-луна', qty: 4 }),
    item('i3', { order_id: 'o2', purchase_id: 'b3', name_ru: 'Кружка', params: { Цвет: 'белый_матовый' } }),
    item('i4', { order_id: 'o3', name_ru: 'Рюкзак', wish: 'с тремя карманами' }),
    item('i5', { order_id: 'o4', name_ru: 'Зонт' }),
  ],
} as unknown as Data
const found = (query: string) => {
  const { mine, orders, clients } = searchAll(data, query)
  return [...mine.map((row) => row.id), ...orders.map((view) => view.order.id), ...clients.map((row) => row.client.id)]
}

test.each([
  ['название в «Моё» и в заказах', 'НОЧ', ['own', 'o1']],
  ['китайское название', '兔子', ['own']],
  ['клиент: его заказы и карточка', 'айгуль', ['o1', 'o4', 'a']],
  ['клиент без заказов, «е» вместо «ё»', 'семен', ['e']],
  ['«ё» вместо «е» в пожелании', 'зелёный', ['wish']],
  ['«е» вместо «ё» в пожелании', 'зеленый', ['wish']],
  ['продавец', 'лавка', ['own']],
  ['номер заказа', '251218-00123', ['own']],
  ['номер заказа без дефиса', '25121800123', ['own']],
  ['трек с пробелами', 'yt123 456', ['o1']],
  ['трек без пробелов', 'YT123456789', ['o1']],
  ['трек посылки', 'sf 900 800', ['o1']],
  ['телефон', '0555010203', ['o1', 'o4', 'a']],
  ['выданный заказ', 'кружка', ['o2']],
  ['пожелание в планах', 'карманами', ['o3']],
  ['отменённый заказ', 'зонт', ['o4']],
  ['слова из разных полей', '  нурбек   кружка ', ['o2']],
  ['процент как обычный знак', '50%', ['n']],
  ['подчёркивание как обычный знак', 'й_м', ['o2']],
  ['только спецзнаки', '%%', []],
  ['ничего', 'самокат', []],
  ['одна буква', 'н', []],
  ['пустой запрос', '   ', []],
])('%s', (_name, query, ids) => expect(found(query)).toEqual(ids))

test('в заказе первым показан найденный товар', () => {
  const [view] = searchAll(data, 'луна').orders
  expect(view.title).toBe('Ночник-луна, 4\u00a0шт и ещё 1')
  expect(view.items.map((row) => row.id)).toEqual(['i2', 'i1'])
  expect(searchAll(data, 'плед').orders[0].title).toBe('Плед, 1\u00a0шт и ещё 1')
})
test('без входа данных нет, и результат пуст', () => {
  const none = { ...data, clients: [], orders: [], purchases: [], parcels: [], items: [] } as Data
  expect(searchAll(none, 'ночник')).toEqual({ mine: [], orders: [], clients: [] })
})
