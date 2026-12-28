import { describe, expect, test } from 'vitest'
import { allocate, balance, cargoShares, goodsCosts, orderTotal, profit, splitCost, type Line } from '../src/lib/calc'

const line = (id: string, qty: number, unitPriceFen: number, weightG: number | null = null): Line => ({ id, qty, unitPriceFen, weightG })
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

test('пример из плана: 12 ночников', () => {
  const lines = [line('a', 12, 1250)]
  const goodsTyiyn = goodsCosts(lines, 600, 0, 12.5).a
  const cargoTyiyn = cargoShares(45000, lines).a
  const cost = { goodsTyiyn, cargoTyiyn }
  expect(cost).toEqual({ goodsTyiyn: 195000, cargoTyiyn: 45000 })
  expect((goodsTyiyn + cargoTyiyn) / 12).toBe(20000)
  const total = orderTotal({ mode: 'per_unit', unitPriceTyiyn: 30000 }, 12, cost)
  expect(total).toEqual({ totalTyiyn: 360000, preliminary: false })
  expect(profit(total.totalTyiyn, cost)).toEqual({ tyiyn: 120000, preliminary: false })
  expect(balance([total.totalTyiyn], [200000])).toBe(160000)
})

test('партия делится между клиентом и собой', () => {
  expect(splitCost({ goodsTyiyn: 325000, cargoTyiyn: 75000 }, [12, 8])).toEqual([
    { goodsTyiyn: 195000, cargoTyiyn: 45000 },
    { goodsTyiyn: 130000, cargoTyiyn: 30000 },
  ])
  expect(splitCost({ goodsTyiyn: 100, cargoTyiyn: null }, [1, 1, 1])).toEqual([
    { goodsTyiyn: 34, cargoTyiyn: null }, { goodsTyiyn: 33, cargoTyiyn: null }, { goodsTyiyn: 33, cargoTyiyn: null },
  ])
})

describe('allocate', () => {
  test('сумма долей равна целому', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(allocate(10, [1, 2, 4]).reduce((a, b) => a + b)).toBe(10)
  })
  test('лишняя единица достаётся наибольшему остатку', () => expect(allocate(10, [1, 2, 4])).toEqual([1, 3, 6]))
  test('нулевые веса: поровну', () => expect(allocate(5, [0, 0])).toEqual([3, 2]))
  test('пустой список и ноль', () => {
    expect(allocate(0, [])).toEqual([])
    expect(allocate(0, [2, 3])).toEqual([0, 0])
  })
  test('большие суммы без потери точности', () => {
    expect(allocate(9_000_000_000_001, [3_000_000_000, 3_000_000_000])).toEqual([4_500_000_000_001, 4_500_000_000_000])
  })
  test('неверные данные отклоняются', () => {
    expect(() => allocate(100, [])).toThrow()
    expect(() => allocate(100, [1, -1])).toThrow()
    expect(() => allocate(1.5, [1])).toThrow()
  })
})

describe('товар и карго', () => {
  test('доставка и скидка делятся по стоимости', () => {
    // ¥300 и ¥100, доставка ¥40, скидка ¥20: 300+30−15 = 315 и 100+10−5 = 105
    expect(goodsCosts([line('a', 3, 10000), line('b', 1, 10000)], 4000, 2000, 10)).toEqual({ a: 315000, b: 105000 })
  })
  test('неровный курс: доли сходятся с общей суммой', () => {
    const costs = goodsCosts([line('a', 1, 333), line('b', 1, 333), line('c', 1, 334)], 100, 0, 12.3457)
    expect(sum(costs)).toBe(Math.round(1100 * 12.3457))
  })
  test('скидка больше стоимости и неверный курс отклоняются', () => {
    expect(() => goodsCosts([line('a', 1, 100)], 0, 200, 12.5)).toThrow()
    expect(() => goodsCosts([line('a', 1, 100)], 0, 0, 0)).toThrow()
  })
  test('карго по весу: вес одной штуки умножается на количество', () => {
    // 3 шт по 1 кг и 1 шт весом 1 кг: 3 кг и 1 кг
    expect(cargoShares(40000, [line('a', 3, 1, 1000), line('b', 1, 1, 1000)])).toEqual({ a: 30000, b: 10000 })
    expect(cargoShares(40000, [line('a', 1, 1, 3000), line('b', 10, 1, 100)])).toEqual({ a: 30000, b: 10000 })
  })
  test('у одной строки нет веса: по количеству', () => {
    expect(cargoShares(40000, [line('a', 1, 1, 3000), line('b', 3, 1, null)])).toEqual({ a: 10000, b: 30000 })
  })
})

describe('цена клиенту, прибыль, долг', () => {
  const cost = { goodsTyiyn: 195000, cargoTyiyn: 45000 }
  const noCargo = { goodsTyiyn: 195000, cargoTyiyn: null }
  test('процент с карго, без карго и вознаграждение', () => {
    expect(orderTotal({ mode: 'percent', percent: 20, withCargo: true }, 12, cost).totalTyiyn).toBe(288000)
    expect(orderTotal({ mode: 'percent', percent: 20, withCargo: false }, 12, cost).totalTyiyn).toBe(279000)
    expect(orderTotal({ mode: 'fee', feeTyiyn: 50000 }, 12, cost).totalTyiyn).toBe(290000)
  })
  test('карго неизвестно: сумма и прибыль предварительные', () => {
    expect(orderTotal({ mode: 'percent', percent: 20, withCargo: true }, 12, noCargo)).toEqual({ totalTyiyn: 234000, preliminary: true })
    expect(orderTotal({ mode: 'fee', feeTyiyn: 50000 }, 12, noCargo)).toEqual({ totalTyiyn: 245000, preliminary: true })
    expect(orderTotal({ mode: 'per_unit', unitPriceTyiyn: 30000 }, 12, noCargo)).toEqual({ totalTyiyn: 360000, preliminary: false })
    expect(profit(360000, noCargo)).toEqual({ tyiyn: 165000, preliminary: true })
  })
  test('убыток и переплата отрицательные', () => {
    expect(profit(200000, cost).tyiyn).toBe(-40000)
    expect(balance([360000], [200000, 200000])).toBe(-40000)
    expect(balance([], [])).toBe(0)
  })
})
