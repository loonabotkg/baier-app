// Все суммы целые: юани в фэнях, сомы в тыйынах. Курс: сомов за 1 ¥, поэтому фэни × курс = тыйыны.

export type Line = {
  id: string
  qty: number
  unitPriceFen: number
  /** Вес одной штуки. */
  weightG: number | null
}
export type Pricing =
  | { mode: 'per_unit'; unitPriceTyiyn: number }
  | { mode: 'percent'; percent: number; withCargo: boolean }
  | { mode: 'fee'; feeTyiyn: number }
export type Cost = { goodsTyiyn: number; cargoTyiyn: number | null }

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

function requireWhole(value: number, name: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name}: нужно целое число от нуля`)
}

/** Делит сумму по весам так, что доли в точности складываются обратно (метод наибольшего остатка). */
export function allocate(total: number, weights: number[]): number[] {
  requireWhole(total, 'Сумма')
  weights.forEach((w) => requireWhole(w, 'Вес'))
  if (weights.length === 0) {
    if (total > 0) throw new RangeError('Сумму не на что делить')
    return []
  }
  const parts = (weights.some((w) => w > 0) ? weights : weights.map(() => 1)).map(BigInt)
  const whole = parts.reduce((a, b) => a + b, 0n)
  const shares = parts.map((part, index) => {
    const product = BigInt(total) * part
    return { index, value: Number(product / whole), rest: product % whole }
  })
  let left = total - sum(shares.map((s) => s.value))
  const byRest = [...shares].sort((a, b) => (a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1))
  for (const share of byRest) {
    if (left === 0) break
    share.value += 1
    left -= 1
  }
  return shares.map((s) => s.value)
}

const byId = (lines: Line[], values: number[]) => Object.fromEntries(lines.map((line, i) => [line.id, values[i]]))

/** Товар с доставкой по Китаю и скидкой, в тыйынах, по строкам. */
export function goodsCosts(lines: Line[], domesticFen: number, discountFen: number, rate: number): Record<string, number> {
  if (!(rate > 0) || !Number.isFinite(rate)) throw new RangeError('Курс должен быть больше нуля')
  const values = lines.map((line) => line.qty * line.unitPriceFen)
  const domestic = allocate(domesticFen, values)
  const discount = allocate(discountFen, values)
  const fen = values.map((value, i) => value + domestic[i] - discount[i])
  if (fen.some((value) => value < 0)) throw new RangeError('Скидка больше стоимости товара')
  return byId(lines, allocate(Math.round(sum(fen) * rate), fen))
}

/** Карго по весу строк (вес штуки × количество). Если хотя бы один вес неизвестен, то по количеству. */
export function cargoShares(cargoTyiyn: number, lines: Line[]): Record<string, number> {
  const weights = lines.map((line) => (line.weightG === null ? null : line.weightG * line.qty))
  const known = weights.every((weight) => weight !== null)
  return byId(lines, allocate(cargoTyiyn, known ? (weights as number[]) : lines.map((line) => line.qty)))
}

/** Делит себестоимость партии по количеству штук. */
export function splitCost(cost: Cost, qtys: number[]): Cost[] {
  const goods = allocate(cost.goodsTyiyn, qtys)
  const cargo = cost.cargoTyiyn === null ? null : allocate(cost.cargoTyiyn, qtys)
  return goods.map((goodsTyiyn, i) => ({ goodsTyiyn, cargoTyiyn: cargo ? cargo[i] : null }))
}

/** Сколько платит клиент. preliminary: сумма изменится, когда станет известно карго. */
export function orderTotal(pricing: Pricing, qty: number, cost: Cost): { totalTyiyn: number; preliminary: boolean } {
  if (pricing.mode === 'per_unit') return { totalTyiyn: pricing.unitPriceTyiyn * qty, preliminary: false }
  const full = cost.goodsTyiyn + (cost.cargoTyiyn ?? 0)
  const preliminary = cost.cargoTyiyn === null
  if (pricing.mode === 'fee') return { totalTyiyn: full + pricing.feeTyiyn, preliminary }
  const base = pricing.withCargo ? full : cost.goodsTyiyn
  return { totalTyiyn: full + Math.round((base * pricing.percent) / 100), preliminary }
}

export function profit(totalTyiyn: number, cost: Cost): { tyiyn: number; preliminary: boolean } {
  return { tyiyn: totalTyiyn - cost.goodsTyiyn - (cost.cargoTyiyn ?? 0), preliminary: cost.cargoTyiyn === null }
}

/** Больше нуля: долг клиента. Меньше нуля: аванс. */
export function balance(orderTotals: number[], payments: number[]): number {
  return sum(orderTotals) - sum(payments)
}
