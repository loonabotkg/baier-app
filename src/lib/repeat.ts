import { cargoPerUnit, NEED_WEIGHT } from './cargo'
import { priceForProfit } from './crm'
import type { Data } from './db/data'
import type { PlanRow } from './db/purchases'
import type { Platform } from './db/types'
import { itemCosts, type Item, type ItemCost } from './db/views'
import { parseMoney } from './money'
import { NUMBER, whole, ZERO_PRICE } from './purchase-form'
import { parseRate } from './text'

export type ItemView = { item: Item; cost: ItemCost; seller: string | null; platform: Platform; rate: number }
/** Данные товара для нового заказа. Клиента, количества, цены, курса, номера заказа и трека здесь нет намеренно. */
export type OrderDraft = {
  copiedFrom: string | null
  nameRu: string | null
  nameZh: string | null
  params: Record<string, string>
  platform: Platform | null
  seller: string | null
  url: string | null
  photoPath: string | null
  unitPriceFen: number
  /** Цена штуки вместе с её долей доставки по Китаю и скидки. Может быть дробной. */
  unitGoodsFen: number
  weightG: number | null
  estCargoTyiyn: number | null
  estDays: number | null
}

export function itemView(data: Data, id: string): ItemView | undefined {
  const item = data.items.find((row) => row.id === id)
  const buy = data.purchases.find((row) => row.id === item?.purchase_id)
  const cost = itemCosts(data).get(id)
  return item && buy && cost && { item, cost, seller: buy.seller, platform: buy.platform, rate: buy.rate }
}
export function draftFromItem({ item, cost, seller, platform, rate }: ItemView): OrderDraft {
  return {
    copiedFrom: item.id, nameRu: item.name_ru, nameZh: item.name_zh, params: { ...item.params }, platform, seller, url: item.url, photoPath: item.photo_path,
    unitPriceFen: item.unit_price_fen ?? 0, unitGoodsFen: cost.goodsTyiyn / rate / item.qty, weightG: item.weight_g,
    estCargoTyiyn: cost.cargoTyiyn === null ? null : Math.round(cost.cargoTyiyn / item.qty), estDays: cost.days,
  }
}

type Unit = Pick<OrderDraft, 'unitGoodsFen' | 'estCargoTyiyn'>
const costOf = (unit: Unit, qty: number, rate: number) => Math.round(unit.unitGoodsFen * qty * rate) + (unit.estCargoTyiyn ?? 0) * qty
/** Сколько заплатит клиент и что останется. Без карго прибыль ещё неполная. */
export function estimate(unit: Unit, qty: number, rate: number, unitPriceTyiyn: number) {
  const costTyiyn = costOf(unit, qty, rate)
  const totalTyiyn = unitPriceTyiyn * qty
  return { costTyiyn, totalTyiyn, profitTyiyn: totalTyiyn - costTyiyn }
}

const readQty = (text: string) => (/^\d{1,6}$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null)
const QTY = 'Целое число от 1'

// Новый заказ
export type RepeatForm = { id: string; draft: OrderDraft; client: string; name: string; qty: string; price: string; /** Пусто: курс из «Настроек». */ rate: string }
export const repeatForm = (draft: OrderDraft): RepeatForm => ({ id: crypto.randomUUID(), draft, client: '', name: draft.nameRu ?? draft.nameZh ?? '', qty: '', price: '', rate: '' })

export function readRepeat(form: RepeatForm) {
  const { draft } = form
  const errors: Partial<Record<'client' | 'name' | 'qty' | 'price', string>> = {}
  const qty = readQty(form.qty)
  const price = parseMoney(form.price)
  if (!form.client.trim()) errors.client = 'Введите имя клиента'
  if (!form.name.trim()) errors.name = 'Введите название'
  if (qty === null) errors.qty = QTY
  if (!price) errors.price = !form.price.trim() ? 'Введите цену' : price === 0 ? ZERO_PRICE : NUMBER
  const row: PlanRow | null = Object.keys(errors).length || qty === null || !price ? null : {
    id: form.id, client_name: form.client.trim(), name_ru: form.name.trim(), name_zh: draft.nameZh, params: draft.params, platform: draft.platform, seller: draft.seller,
    url: draft.url, photo_path: draft.photoPath, unit_price_fen: draft.unitPriceFen, weight_g: draft.weightG, est_cargo_tyiyn: draft.estCargoTyiyn, est_days: draft.estDays,
    copied_from: draft.copiedFrom, qty, pricing_mode: 'per_unit', pricing_value: price, percent_with_cargo: null,
  }
  return { row, errors, qty, price }
}

// Калькулятор
export type QuoteForm = { name: string; qty: string; price: string; domestic: string; rate: string; weight: string; cargoKg: string; mode: 'sum' | 'percent'; target: string }
export const emptyQuote = (rate: string): QuoteForm => ({ name: '', qty: '1', price: '', domestic: '', rate, weight: '', cargoKg: '', mode: 'sum', target: '' })

export function quote(form: QuoteForm) {
  const errors: Partial<Record<'qty' | 'price' | 'domestic' | 'rate' | 'weight' | 'cargoKg' | 'target', string>> = {}
  const qty = readQty(form.qty)
  const price = parseMoney(form.price)
  const domestic = form.domestic.trim() ? parseMoney(form.domestic) : 0
  const rate = parseRate(form.rate)
  const weightG = form.weight.trim() ? whole(form.weight) : null
  const kg = form.cargoKg.trim() ? parseMoney(form.cargoKg) : null
  const target = parseMoney(form.target)
  if (qty === null) errors.qty = QTY
  if (!price) errors.price = !form.price.trim() ? 'Введите цену' : price === 0 ? ZERO_PRICE : NUMBER
  if (domestic === null) errors.domestic = NUMBER
  if (rate === null) errors.rate = form.rate.trim() ? 'Введите число, например 12,5' : 'Введите курс'
  if (form.weight.trim() && weightG === null) errors.weight = 'Целое число граммов'
  if (form.cargoKg.trim() && kg === null) errors.cargoKg = NUMBER
  if (form.cargoKg.trim() && !form.weight.trim()) errors.weight = NEED_WEIGHT
  if (target === null) errors.target = form.target.trim() ? NUMBER : 'Введите прибыль'
  if (Object.keys(errors).length || qty === null || !price || domestic === null || rate === null || target === null) return { errors, result: null }
  const unit = { unitGoodsFen: price + domestic / qty, estCargoTyiyn: kg === null || weightG === null ? null : cargoPerUnit(kg, weightG) }
  const unitPriceTyiyn = priceForProfit(costOf(unit, qty, rate), qty, form.mode === 'percent' ? { percent: target / 100 } : { profitTyiyn: target })
  return { errors, result: { unitPriceTyiyn, ...unit, weightG, qty, rate, ...estimate(unit, qty, rate, unitPriceTyiyn) } }
}
