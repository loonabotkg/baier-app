import { cargoShares, goodsCosts, orderTotal, type Line, type Pricing } from '../calc'
import type { OrderMoney, Stage } from '../crm'
import { transitText } from '../match'
import { formatDate, today } from '../text'
import type { Data } from './data'
import type { Platform, Tables } from './types'

export type Item = Tables['items']
export type ItemCost = {
  goodsTyiyn: number
  cargoTyiyn: number | null
  /** exact: карго оплачено, approx: ожидаемое, no_cargo: неизвестно. */
  state: 'exact' | 'approx' | 'no_cargo'
  days: number | null
  daysExact: boolean
}

export const PLATFORMS: Record<Platform, string> = { pinduoduo: 'Пиндодо', '1688': '1688', alibaba: 'Alibaba', other: 'Другое' }
export const STAGES: Record<Stage, string> = {
  planned: 'Планируется', advance: 'Аванс', bought: 'Выкуплен', transit: 'В пути', ready: 'Готов к выдаче', given: 'Выдан', cancelled: 'Отменён',
}

export const isMine = (item: Item) => item.order_id === null
/** Клиент, которому принадлежит товар. undefined: «Моё». */
export function clientOf(data: Data, item: Item): Tables['clients'] | undefined {
  const order = data.orders.find((row) => row.id === item.order_id)
  return order && data.clients.find((row) => row.id === order.client_id)
}
export const itemName = (item: Pick<Item, 'name_ru' | 'name_zh'>) => item.name_ru || item.name_zh || ''
export const variantOf = (params: Record<string, string>) => Object.values(params).join(', ')

/** Строка для расчётов себестоимости и карго. */
export const lineOf = (item: Item): Line => ({ id: item.id, qty: item.qty, unitPriceFen: item.unit_price_fen ?? 0, weightG: item.weight_g })

/** Себестоимость каждой купленной строки: по курсу её покупки, доставка и карго делятся между всеми соседями. */
export function itemCosts(data: Data): Map<string, ItemCost> {
  const goods: Record<string, number> = {}
  for (const buy of data.purchases) {
    const lines = data.items.filter((item) => item.purchase_id === buy.id).map(lineOf)
    if (lines.length) Object.assign(goods, goodsCosts(lines, buy.domestic_fen, buy.discount_fen, buy.rate))
  }
  const cargo: Record<string, number> = {}
  for (const parcel of data.parcels) {
    const lines = data.items.filter((item) => item.parcel_id === parcel.id).map(lineOf)
    if (lines.length && parcel.cargo_tyiyn !== null) Object.assign(cargo, cargoShares(parcel.cargo_tyiyn, lines))
  }
  const costs = new Map<string, ItemCost>()
  for (const item of data.items) {
    if (!(item.id in goods)) continue
    const paid = cargo[item.id] ?? null
    const expected = item.est_cargo_tyiyn === null ? null : item.est_cargo_tyiyn * item.qty
    const from = data.purchases.find((buy) => buy.id === item.purchase_id)?.ordered_on
    const to = data.parcels.find((parcel) => parcel.id === item.parcel_id)?.arrived_on
    const daysExact = Boolean(from && to)
    costs.set(item.id, {
      goodsTyiyn: goods[item.id],
      cargoTyiyn: paid ?? expected,
      state: paid !== null ? 'exact' : expected !== null ? 'approx' : 'no_cargo',
      days: daysExact ? Math.max(0, Math.round((Date.parse(to!) - Date.parse(from!)) / 86_400_000)) : item.est_days,
      daysExact,
    })
  }
  return costs
}

export function pricingOf(item: Pick<Item, 'pricing_mode' | 'pricing_value' | 'percent_with_cargo'>): Pricing | null {
  if (item.pricing_mode === null || item.pricing_value === null) return null
  if (item.pricing_mode === 'percent') return { mode: 'percent', percent: item.pricing_value, withCargo: Boolean(item.percent_with_cargo) }
  return item.pricing_mode === 'fee' ? { mode: 'fee', feeTyiyn: item.pricing_value } : { mode: 'per_unit', unitPriceTyiyn: item.pricing_value }
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

export type OrderSums = OrderMoney & { givenOn: string | null; paidTyiyn: number }
/** Деньги каждого заказа. Своих вещей здесь нет, поэтому на прибыль они не влияют. */
export function ordersMoney(data: Data): Map<string, OrderSums> {
  const costs = itemCosts(data)
  const cargoOn = new Map(data.parcels.map((parcel): [string | null, string | null] => [parcel.id, parcel.cargo_on]))
  return new Map(data.orders.map((order) => {
    const lines = data.items.filter((item) => item.order_id === order.id).map((item) => {
      const cost = costs.get(item.id) ?? { goodsTyiyn: 0, cargoTyiyn: null, state: 'no_cargo' as const }
      const pricing = pricingOf(item)
      return { ...cost, total: pricing ? orderTotal(pricing, item.qty, cost).totalTyiyn : 0 }
    })
    const cargo = sum(lines.map((l) => l.cargoTyiyn ?? 0))
    const expensesTyiyn = sum(data.expenses.filter((e) => e.order_id === order.id).map((e) => e.amount_tyiyn))
    const paidTyiyn = sum(data.payments.filter((p) => p.order_id === order.id).map((p) => (p.kind === 'refund' ? -p.amount_tyiyn : p.amount_tyiyn)))
    const paidCargo = sum(lines.map((l) => (l.state === 'exact' ? (l.cargoTyiyn ?? 0) : 0)))
    // За отменённый заказ клиент не должен. Списанный товар стоит в расходах, а его карго считается по посылке.
    if (order.stage === 'cancelled') return [order.id, { givenOn: null, totalTyiyn: 0, goodsTyiyn: 0, cargoTyiyn: paidCargo, estCargoTyiyn: paidCargo, expensesTyiyn, paidTyiyn, refined: false }]
    return [order.id, {
      givenOn: order.given_on,
      totalTyiyn: sum(lines.map((l) => l.total)),
      goodsTyiyn: sum(lines.map((l) => l.goodsTyiyn)),
      cargoTyiyn: lines.length && lines.every((l) => l.state === 'exact') ? cargo : null,
      estCargoTyiyn: lines.length && lines.every((l) => l.state !== 'no_cargo') ? cargo : null,
      expensesTyiyn, paidTyiyn,
      refined: order.given_on !== null && data.items.some((item) => item.order_id === order.id && (cargoOn.get(item.parcel_id) ?? '') > order.given_on!),
    }]
  }))
}

/** Расход, который идёт по своей дате: запись расхода или карго списанного товара. */
export type LooseExpense = { on: string; tyiyn: number; expenseId?: string; itemId?: string; parcelId?: string }
/** Всё для monthSummary. Расходы отменённых заказов идут по своей дате: выдачи у таких заказов не будет. */
export function monthInput(data: Data): { orders: OrderSums[]; loose: LooseExpense[] } {
  const cancelled = new Set(data.orders.filter((order) => order.stage === 'cancelled').map((order) => order.id))
  const costs = itemCosts(data)
  return {
    orders: [...ordersMoney(data).values()],
    loose: [
      ...data.expenses.filter((row): boolean => row.order_id === null || cancelled.has(row.order_id)).map((row) => ({ on: row.spent_on, tyiyn: row.amount_tyiyn, expenseId: row.id })),
      // Карго списанного товара: в самом списании его нет, поэтому второй раз оно не считается.
      ...data.items.flatMap((item) => {
        const cost = costs.get(item.id)
        const parcel = data.parcels.find((row) => row.id === item.parcel_id)
        if (!parcel || !cancelled.has(item.order_id ?? '') || cost?.state !== 'exact') return []
        return [{ on: parcel.cargo_on ?? parcel.created_at.slice(0, 10), tyiyn: cost.cargoTyiyn ?? 0, itemId: item.id, parcelId: parcel.id }]
      }),
    ],
  }
}

export function parcelStatus(data: Data, parcel: Tables['parcels']): string {
  if (parcel.arrived_on) return `Прибыла ${formatDate(parcel.arrived_on)}`
  return parcel.sent_on ? transitText(parcel.sent_on, data.settings.delay_days, today()) : 'Ещё не отправлена'
}
