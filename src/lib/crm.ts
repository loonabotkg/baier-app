import { profit } from './calc'

export type Stage = 'planned' | 'advance' | 'bought' | 'transit' | 'ready' | 'given' | 'cancelled'
export type StageEvent = 'payment' | 'purchase' | 'parcel_sent' | 'parcel_arrived'
export type OrderMoney = {
  totalTyiyn: number
  goodsTyiyn: number
  cargoTyiyn: number | null
  /** Ожидаемое карго на весь заказ. */
  estCargoTyiyn: number | null
  expensesTyiyn: number
  /** Карго узнали или исправили уже после выдачи. */
  refined?: boolean
}

/** Прибыль заказа. approx: взято ожидаемое карго. no_cargo: карго ещё не учтено. */
export function orderProfit(m: OrderMoney): { tyiyn: number; state: 'exact' | 'approx' | 'no_cargo' } {
  const cargoTyiyn = m.cargoTyiyn ?? m.estCargoTyiyn
  const { tyiyn } = profit(m.totalTyiyn - m.expensesTyiyn, { goodsTyiyn: m.goodsTyiyn, cargoTyiyn })
  const state = m.cargoTyiyn !== null ? 'exact' : m.estCargoTyiyn !== null ? 'approx' : 'no_cargo'
  return { tyiyn, state }
}

const ORDER: Stage[] = ['planned', 'advance', 'bought', 'transit', 'ready', 'given']
const TARGET: Record<StageEvent, Stage> = {
  payment: 'advance',
  purchase: 'bought',
  parcel_sent: 'transit',
  parcel_arrived: 'ready',
}

/** Событие двигает заказ только вперёд. Отменённый заказ не меняется. */
export function nextStage(current: Stage, event: StageEvent): Stage {
  if (current === 'cancelled') return current
  const target = TARGET[event]
  return ORDER.indexOf(target) > ORDER.indexOf(current) ? target : current
}

export function isActive(o: { stage: Stage; debtTyiyn: number }): boolean {
  if (o.stage === 'given') return o.debtTyiyn > 0
  return o.stage !== 'planned' && o.stage !== 'cancelled'
}

/** Итог месяца ('2026-12') по дате выдачи. Расходы без заказа идут по своей дате. */
export function monthSummary(
  orders: (OrderMoney & { givenOn: string | null })[],
  looseExpenses: { on: string; tyiyn: number }[],
  month: string,
): { revenue: number; goodsAndCargo: number; expenses: number; profit: number; approx: boolean; refined: boolean } {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new RangeError('Месяц нужен в виде 2026-12')
  const inMonth = (date: string | null) => date !== null && date.startsWith(`${month}-`)
  const result = { revenue: 0, goodsAndCargo: 0, expenses: 0, profit: 0, approx: false, refined: false }
  for (const order of orders) {
    if (!inMonth(order.givenOn)) continue
    result.revenue += order.totalTyiyn
    result.goodsAndCargo += order.goodsTyiyn + (order.cargoTyiyn ?? order.estCargoTyiyn ?? 0)
    result.expenses += order.expensesTyiyn
    if (order.cargoTyiyn === null) result.approx = true
    if (order.refined) result.refined = true
  }
  for (const expense of looseExpenses) if (inMonth(expense.on)) result.expenses += expense.tyiyn
  result.profit = result.revenue - result.goodsAndCargo - result.expenses
  return result
}

const PRICE_STEP_TYIYN = 1000 // 10 сом

/** Цена за штуку для желаемой прибыли, вверх до 10 сом. */
export function priceForProfit(
  costTyiyn: number,
  qty: number,
  target: { profitTyiyn: number } | { percent: number },
): number {
  if (!Number.isInteger(qty) || qty <= 0) throw new RangeError('Количество: нужно целое число больше нуля')
  const wanted = 'percent' in target ? Math.round((costTyiyn * target.percent) / 100) : target.profitTyiyn
  return Math.ceil((costTyiyn + wanted) / (qty * PRICE_STEP_TYIYN)) * PRICE_STEP_TYIYN
}
