import { describe, expect, test } from 'vitest'
import { isActive, monthSummary, nextStage, orderProfit, priceForProfit, type OrderMoney, type Stage } from '../src/lib/crm'

const som = (value: number) => value * 100
const money = (total: number, goods: number, cargo: number | null, expenses = 0, est: number | null = null): OrderMoney => ({
  totalTyiyn: som(total), goodsTyiyn: som(goods), cargoTyiyn: cargo === null ? null : som(cargo),
  estCargoTyiyn: est === null ? null : som(est), expensesTyiyn: som(expenses),
})

describe('прибыль заказа', () => {
  test('карго известно: точно, расходы вычтены', () => {
    expect(orderProfit(money(3600, 1950, 450, 100, 999))).toEqual({ tyiyn: som(1100), state: 'exact' })
  })
  test('карго ноль: это точная сумма', () => expect(orderProfit(money(3600, 1950, 0, 0, 450)).state).toBe('exact'))
  test('только ожидаемое карго: примерно', () => {
    expect(orderProfit(money(3600, 1950, null, 0, 450))).toEqual({ tyiyn: som(1200), state: 'approx' })
  })
  test('карго нет совсем', () => {
    expect(orderProfit(money(3600, 1950, null))).toEqual({ tyiyn: som(1650), state: 'no_cargo' })
  })
  test('убыток', () => expect(orderProfit(money(2000, 1950, 450)).tyiyn).toBe(som(-400)))
})

describe('этапы', () => {
  test('события двигают вперёд', () => {
    expect(nextStage('planned', 'payment')).toBe('advance')
    expect(nextStage('planned', 'purchase')).toBe('bought')
    expect(nextStage('bought', 'parcel_sent')).toBe('transit')
    expect(nextStage('transit', 'parcel_arrived')).toBe('ready')
  })
  test('назад не возвращают', () => {
    expect(nextStage('given', 'payment')).toBe('given')
    expect(nextStage('ready', 'purchase')).toBe('ready')
    expect(nextStage('transit', 'parcel_sent')).toBe('transit')
  })
  test('отменённый не меняется', () => {
    for (const event of ['payment', 'purchase', 'parcel_sent', 'parcel_arrived'] as const) {
      expect(nextStage('cancelled', event)).toBe('cancelled')
    }
  })
  test('активные заказы', () => {
    const active = (stage: Stage, debt = 0) => isActive({ stage, debtTyiyn: som(debt) })
    for (const stage of ['advance', 'bought', 'transit', 'ready'] as const) expect(active(stage)).toBe(true)
    expect(active('given', 500)).toBe(true)
    expect(active('given')).toBe(false)
    expect(active('given', -500)).toBe(false)
    expect(active('cancelled', 500)).toBe(false)
    expect(active('planned', 500)).toBe(false)
  })
})

describe('месяц', () => {
  const given = [
    { ...money(50000, 30000, 6000, 1000), givenOn: '2026-12-01' },
    { ...money(34000, 22000, 4000, 500), givenOn: '2026-12-31' },
  ]
  const loose = [{ on: '2026-12-10', tyiyn: som(2000) }]
  const december = { revenue: som(84000), goodsAndCargo: som(62000), expenses: som(3500), profit: som(18500), approx: false, refined: false }

  test('84 000 − 62 000 − 3 500 = 18 500', () => expect(monthSummary(given, loose, '2026-12')).toEqual(december))
  test('другой месяц, невыданные и планируемые не входят', () => {
    const extra = [
      { ...money(9000, 5000, 500, 300), givenOn: '2026-11-30' },
      { ...money(9000, 5000, 500, 300), givenOn: '2025-12-15' },
      { ...money(9000, 5000, null, 300), givenOn: null },
    ]
    const extraLoose = [...loose, { on: '2027-01-01', tyiyn: som(700) }]
    expect(monthSummary([...given, ...extra], extraLoose, '2026-12')).toEqual(december)
  })
  test('пустой месяц: нули', () => {
    expect(monthSummary([], [], '2026-12')).toEqual({ revenue: 0, goodsAndCargo: 0, expenses: 0, profit: 0, approx: false, refined: false })
  })
  test('только расходы: убыток', () => expect(monthSummary([], loose, '2026-12').profit).toBe(som(-2000)))
  test('ожидаемое карго входит, месяц помечен «примерно»', () => {
    const result = monthSummary([{ ...money(3600, 1950, null, 0, 450), givenOn: '2026-12-05' }], [], '2026-12')
    expect(result).toMatchObject({ goodsAndCargo: som(2400), profit: som(1200), approx: true })
  })
  test('карго неизвестно: месяц тоже «примерно»', () => {
    expect(monthSummary([{ ...money(3600, 1950, null), givenOn: '2026-12-05' }], [], '2026-12').approx).toBe(true)
  })
  test('неверный месяц отклоняется', () => expect(() => monthSummary([], [], '2026')).toThrow())
})

describe('цена под желаемую прибыль', () => {
  test('сумма прибыли', () => expect(priceForProfit(som(2000), 10, { profitTyiyn: som(1200) })).toBe(som(320)))
  test('процент, вверх до 10 сом', () => expect(priceForProfit(som(2000), 3, { percent: 10 })).toBe(som(740)))
  test('ровная цена не увеличивается', () => expect(priceForProfit(som(1000), 1, { percent: 10 })).toBe(som(1100)))
  test('количество должно быть целым и больше нуля', () => {
    expect(() => priceForProfit(som(1000), 0, { percent: 10 })).toThrow()
    expect(() => priceForProfit(som(1000), 1.5, { percent: 10 })).toThrow()
  })
})
