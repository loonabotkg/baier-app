import { describe, expect, test, vi } from 'vitest'
import type { Stage } from '../src/lib/crm'
import type { Data } from '../src/lib/db/data'
import { orderViews } from '../src/lib/db/orders'
import { messageFor, messageKinds, reminder, whatsappLink } from '../src/lib/messages'

vi.mock('../src/lib/supabase', () => ({ supabase: {} }))

/** Заказ с приметными числами: себестоимость 7 777, карго 555, расход 333, курс 11,11. */
function view(stage: Stage, over: object = {}, paid = 0) {
  const at = '2026-12-01T00:00:00Z'
  const bought = !['planned', 'advance'].includes(stage)
  return orderViews({
    settings: { rate: 11.11, delay_days: 20 }, shots: [],
    clients: [{ id: 'c', created_at: at, name: 'Айгуль', contact: '0555 010 203', note: 'секретная заметка' }],
    orders: [{ id: 'o', created_at: at, client_id: 'c', stage, given_on: stage === 'given' ? '2026-12-20' : null, note: null }],
    purchases: bought ? [{ id: 'b', created_at: at, platform: 'pinduoduo', seller: 'Лавка', domestic_fen: 0, discount_fen: 0, rate: 11.11, ordered_on: '2026-12-01', track_numbers: ['YT1'] }] : [],
    parcels: bought ? [{ id: 'p', created_at: at, track_numbers: ['YT1'], cargo_tyiyn: 55500, sent_on: '2026-12-05', arrived_on: null, cargo_on: null }] : [],
    payments: paid ? [{ id: 'x', created_at: at, order_id: 'o', amount_tyiyn: paid, kind: 'payment', paid_on: '2026-12-01', comment: null }] : [],
    expenses: [{ id: 'e', created_at: at, order_id: 'o', category: 'taxi', amount_tyiyn: 33300, spent_on: '2026-12-01', comment: null }],
    items: [{
      id: 'i', created_at: at, order_id: 'o', purchase_id: bought ? 'b' : null, parcel_id: bought ? 'p' : null, name_ru: 'Ночник-кролик', name_zh: null, params: { Цвет: 'белый' },
      qty: 10, unit_price_fen: 7000, weight_g: null, est_cargo_tyiyn: 5550, est_days: 18, pricing_mode: 'per_unit', pricing_value: 99900, percent_with_cargo: null, note: 'заметка', wish: null, ...over,
    }],
  } as unknown as Data)[0]
}

describe('сообщения', () => {
  test('цена', () => expect(messageFor('quote', view('planned'))).toBe('Айгуль, здравствуйте!\nНочник-кролик, белый, 10 шт.\nЦена за штуку 999 сом, всего 9 990 сом.\nДоставка займёт примерно 18 дней.\nОформляем?'))
  test('цена без срока', () => expect(messageFor('quote', view('planned', { est_days: null }))).not.toContain('Доставка'))
  test('этап и долг', () => {
    expect(messageFor('status', view('transit', {}, 200000))).toBe('Айгуль, здравствуйте!\nНочник-кролик, белый, 10 шт: заказ в пути, отправлен 5 декабря.\nОсталось доплатить 7 990 сом.')
    expect(messageFor('ready', view('ready', {}, 999000))).toBe('Айгуль, здравствуйте!\nНочник-кролик, белый, 10 шт: заказ пришёл, можно забрать.\nЗаказ полностью оплачен.')
    expect(messageFor('debt', view('given', {}, 200000))).toBe('Айгуль, здравствуйте!\nНочник-кролик, белый, 10 шт.\nОсталось доплатить 7 990 сом из 9 990 сом.')
  })
  test('напоминание по нескольким заказам: один общий долг', () => {
    const one = view('given', {}, 200000)
    expect(reminder('Айгуль', [one, one], 1598000)).toBe('Айгуль, здравствуйте!\nНочник-кролик, белый, 10 шт.\nНочник-кролик, белый, 10 шт.\nОсталось доплатить 15 980 сом.')
  })
  test('что можно отправить на каждом этапе', () => {
    expect(messageKinds(view('planned'))).toEqual(['quote'])
    expect(messageKinds(view('planned', { pricing_mode: null, pricing_value: null }))).toEqual([])
    expect(messageKinds(view('advance', {}, 100))).toEqual(['status', 'debt', 'quote'])
    expect(messageKinds(view('transit'))).toEqual(['status', 'debt'])
    expect(messageKinds(view('ready', {}, 999000))).toEqual(['ready'])
    expect(messageKinds(view('given', {}, 999000))).toEqual([])
    expect(messageKinds(view('cancelled'))).toEqual([])
  })
  test('ни в одном сообщении нет себестоимости, прибыли, курса и заметок', () => {
    const pricings = [{}, { pricing_mode: 'percent', pricing_value: 17, percent_with_cargo: true }, { pricing_mode: 'fee', pricing_value: 123400 }]
    for (const stage of ['planned', 'advance', 'bought', 'transit', 'ready', 'given'] as const) {
      for (const pricing of pricings) {
        const order = view(stage, pricing, 100000)
        for (const kind of messageKinds(order)) {
          const text = messageFor(kind, order)
          expect(text).not.toMatch(/себестоимост|прибыл|карго|курс|расход|вознагражд|процент|%|¥|заметка|Лавка|YT1/i)
          const digits = text.replace(/(\d)\s(?=\d{3})/g, '$1')
          const { money, profit } = order
          for (const secret of [money.goodsTyiyn, 55500, 33300, money.goodsTyiyn + 55500, profit?.tyiyn ?? 0, 1111, 7000, 123400].filter((n) => n > 0)) {
            expect(digits).not.toMatch(new RegExp(`(?<!\\d)${String(secret / 100).replace('.', ',')}(?![\\d,]*\\d)`))
          }
        }
      }
    }
  })
})
describe('ссылка WhatsApp', () => {
  test.each([
    ['+996 555 010 203', '996555010203'], ['0555010203', '996555010203'], ['555-010-203', '996555010203'], ['996555010203', '996555010203'],
    ['+996 0555 010203', '996555010203'], ['00996555010203', '996555010203'], ['WhatsApp: 0555 010 203, Ош', '996555010203'], ['+7 (901) 000-00-01', '79010000001'],
    ['8 901 000 00 01', '79010000001'], ['0555010203, 0777010203', '996555010203'],
  ])('%s', (contact, phone) => expect(whatsappLink(contact, 'а & б\nв')).toBe(`https://wa.me/${phone}?text=${encodeURIComponent('а & б\nв')}`))
  test.each([null, '', '@aigul', '12345', '+996 555', '0555 010 203 0777 010 203'])('не распознан: %s', (contact) => expect(whatsappLink(contact, 'т')).toBeNull())
})
