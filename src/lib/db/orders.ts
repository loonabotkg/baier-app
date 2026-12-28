import { orderProfit, type Stage } from '../crm'
import { supabase } from '../supabase'
import { loadData, type Data } from './data'
import type { Tables } from './types'
import { itemCosts, itemName, ordersMoney, parcelStatus, STAGES, type Item, type ItemCost, type OrderSums } from './views'

export type Payment = Tables['payments']
export type OrderView = {
  order: Tables['orders']
  client: Tables['clients']
  items: Item[]
  /** Товар и количество, а если товара в заказе не осталось, то пометка об отмене. */
  title: string
  /** Посылки, в которых едут товары заказа. */
  parcels: Tables['parcels'][]
  /** Этап словами: у заказа в пути ещё и день. */
  stageText: string
  payments: Payment[]
  money: OrderSums
  /** Больше нуля: клиент должен. Меньше нуля: деньги клиента у байера. */
  debtTyiyn: number
  /** null: товар ещё не куплен, считать рано. */
  profit: ReturnType<typeof orderProfit> | null
}

export async function addPayment(row: Omit<Payment, 'created_at'>): Promise<void> {
  const { error } = await supabase.rpc('add_payment', { p: row })
  // Повтор после обрыва связи: платёж уже записан.
  if (error && error.code !== '23505') throw error
}
export async function deletePayment(id: string): Promise<void> {
  const { error } = await supabase.from('payments').delete().eq('id', id)
  if (error) throw error
}
/** givenOn нужен только для «Выдан»: по этой дате считается прибыль месяца. */
export async function setStage(orderId: string, stage: Stage, givenOn: string | null = null): Promise<void> {
  const { error } = await supabase.rpc('set_stage', { p_id: orderId, p_stage: stage, p_given_on: stage === 'given' ? givenOn : null })
  if (error) throw error
}

/** Сколько спишется при отмене: товар с доставкой по Китаю. Карго посылки попадает в расходы само, когда известно. */
export function writeOffCost(items: Item[], costs: Map<string, ItemCost>): number {
  return items.reduce((sum, item) => sum + (costs.get(item.id)?.goodsTyiyn ?? 0), 0)
}
/** itemsTo: куда деть купленный товар. null: ничего ещё не куплено. */
export async function cancelOrder(orderId: string, itemsTo: 'own' | 'write_off' | null): Promise<void> {
  let cost = 0
  if (itemsTo === 'write_off') {
    const data = await loadData()
    cost = writeOffCost(data.items.filter((item) => item.order_id === orderId), itemCosts(data))
  }
  const { error } = await supabase.rpc('cancel_order', { p_id: orderId, p_items: itemsTo, p_cost_tyiyn: cost })
  if (error) throw error
}

const newestFirst = (a: { created_at: string }, b: { created_at: string }) => b.created_at.localeCompare(a.created_at)

/** 'Плед, 2 шт и ещё 1'. Если товара в заказе не осталось, то пометка об отмене. */
export const orderTitle = (items: Item[], note: string | null) =>
  (items[0] ? `${itemName(items[0])}, ${items[0].qty}\u00a0шт${items.length > 1 ? ` и ещё ${items.length - 1}` : ''}` : (note ?? 'Без товара'))

/** Все заказы с готовыми суммами, новые сверху. */
export function orderViews(data: Data): OrderView[] {
  const money = ordersMoney(data)
  const clients = new Map(data.clients.map((client) => [client.id, client]))
  return [...data.orders].sort(newestFirst).flatMap((order) => {
    const client = clients.get(order.client_id)
    if (!client) return []
    const items = data.items.filter((item) => item.order_id === order.id).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    const sums = money.get(order.id)!
    const parcels = data.parcels.filter((parcel) => items.some((item) => item.parcel_id === parcel.id))
    // Едет несколько посылок: показываем ту, что в пути дольше.
    const sent = parcels.filter((parcel) => parcel.sent_on && !parcel.arrived_on).sort((a, b) => a.sent_on!.localeCompare(b.sent_on!))[0]
    return [{
      order, client, items, money: sums, parcels,
      stageText: order.stage === 'transit' && sent ? parcelStatus(data, sent) : STAGES[order.stage],
      title: orderTitle(items, order.note),
      payments: data.payments.filter((row) => row.order_id === order.id).sort((a, b) => a.paid_on.localeCompare(b.paid_on) || a.created_at.localeCompare(b.created_at)),
      debtTyiyn: (order.stage === 'planned' ? 0 : sums.totalTyiyn) - sums.paidTyiyn,
      profit: order.stage === 'cancelled' || (items.length > 0 && items.every((item) => item.purchase_id !== null)) ? orderProfit(sums) : null,
    }]
  })
}
export const orderView = (data: Data, id: string) => orderViews(data).find((view) => view.order.id === id)

export type ClientView = {
  client: Tables['clients']
  orders: OrderView[]
  planned: OrderView[]
  payments: Payment[]
  debtTyiyn: number
  totalTyiyn: number
  earned: { tyiyn: number; approx: boolean }
}
/** Клиенты с долгом и заработком. Сначала те, кто больше должен. */
export function clientViews(data: Data): ClientView[] {
  const views = orderViews(data)
  return data.clients.map((client) => {
    const own = views.filter((view) => view.client.id === client.id)
    const orders = own.filter((view) => view.order.stage !== 'planned')
    const profits = own.flatMap((view) => view.profit ?? [])
    return {
      client, orders, planned: own.filter((view) => view.order.stage === 'planned'),
      payments: own.flatMap((view) => view.payments).sort((a, b) => b.paid_on.localeCompare(a.paid_on) || newestFirst(a, b)),
      debtTyiyn: own.reduce((sum, view) => sum + view.debtTyiyn, 0),
      totalTyiyn: orders.reduce((sum, view) => sum + view.money.totalTyiyn, 0),
      earned: { tyiyn: profits.reduce((sum, profit) => sum + profit.tyiyn, 0), approx: profits.some((profit) => profit.state !== 'exact') },
    }
  }).sort((a, b) => b.debtTyiyn - a.debtTyiyn || a.client.name.localeCompare(b.client.name, 'ru'))
}
export const clientView = (data: Data, id: string) => clientViews(data).find((view) => view.client.id === id)
