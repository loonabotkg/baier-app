import type { OrderView } from './db/orders'
import { itemName, variantOf, type Item } from './db/views'
import { formatSom } from './money'
import { days, formatDate } from './text'

// Эти тексты видит клиент: себестоимости, карго, курса, прибыли и заметок здесь быть не должно.
export type MessageKind = 'quote' | 'status' | 'debt' | 'ready'
export const KIND_LABELS: Record<MessageKind, string> = { quote: 'Цена', status: 'Этап', debt: 'Долг', ready: 'Можно забрать' }

const som = (tyiyn: number) => formatSom(tyiyn).replaceAll('\u00a0', ' ')
const hello = (name: string) => `${name}, здравствуйте!`
type Good = Pick<Item, 'name_ru' | 'name_zh' | 'params' | 'qty'>
const good = (item: Good) => [itemName(item), variantOf(item.params), `${item.qty} шт`].filter(Boolean).join(', ')
const goods = (items: Good[]) => items.map(good).join('; ')

/** Цена известна: за штуку, либо процент и сумма сверху уже посчитаны по купленному товару. */
const priced = ({ money, items }: OrderView) => money.totalTyiyn > 0 && items.every((item) => item.pricing_mode === 'per_unit' || (item.pricing_mode !== null && item.purchase_id !== null))
/** Без точного карго сумма с процентом ещё изменится. */
const about = ({ money, items }: OrderView) => (money.cargoTyiyn === null && items.some((item) => item.pricing_mode !== 'per_unit') ? 'примерно ' : '')

export function quoteText(client: string, items: (Good & { unitPriceTyiyn: number })[], estDays: number | null): string {
  const total = items.reduce((sum, item) => sum + item.unitPriceTyiyn * item.qty, 0)
  return [
    hello(client),
    ...items.flatMap((item) => [`${good(item)}.`, items.length === 1 && item.qty > 1 ? `Цена за штуку ${som(item.unitPriceTyiyn)}, всего ${som(total)}.` : `Цена${item.qty > 1 ? ' за штуку' : ''} ${som(item.unitPriceTyiyn)}.`]),
    items.length > 1 && `Всего ${som(total)}.`,
    estDays !== null && estDays > 0 && `Доставка займёт примерно ${days(estDays).replace('\u00a0', ' ')}.`,
    'Оформляем?',
  ].filter(Boolean).join('\n')
}

/** Какие сообщения подходят заказу сейчас. Первое предлагается сразу. */
export function messageKinds(order: OrderView): MessageKind[] {
  const { stage } = order.order
  if (stage === 'cancelled' || order.items.length === 0) return []
  const kinds: MessageKind[] = []
  if (stage === 'ready') kinds.push('ready')
  if (stage === 'advance' || stage === 'bought' || stage === 'transit') kinds.push('status')
  if (order.debtTyiyn > 0 && priced(order)) kinds.push('debt')
  if ((stage === 'planned' || stage === 'advance') && priced(order) && order.items.every((item) => item.pricing_mode === 'per_unit')) kinds.push('quote')
  return kinds
}

function stageLine({ order, parcels }: OrderView): string {
  if (order.stage === 'ready') return 'заказ пришёл, можно забрать'
  if (order.stage === 'transit') {
    const sent = parcels.flatMap((parcel) => (parcel.arrived_on ? [] : parcel.sent_on ?? [])).sort()[0]
    return `заказ в пути${sent ? `, отправлен ${formatDate(sent)}` : ''}`
  }
  return order.stage === 'bought' ? 'заказ выкуплен, ждём отправки' : 'заказ принят, скоро будет выкуплен'
}

export function messageFor(kind: MessageKind, view: OrderView): string {
  const { client, items, debtTyiyn, money } = view
  if (kind === 'quote') {
    const known = items.flatMap((item) => item.est_days ?? [])
    return quoteText(client.name, items.map((item) => ({ ...item, unitPriceTyiyn: item.pricing_value ?? 0 })), known.length ? Math.max(...known) : null)
  }
  if (kind === 'debt') return [hello(client.name), `${goods(items)}.`, `Осталось доплатить ${about(view)}${som(debtTyiyn)} из ${som(money.totalTyiyn)}.`].join('\n')
  const paid = !priced(view) ? '' : debtTyiyn > 0 ? `Осталось доплатить ${about(view)}${som(debtTyiyn)}.` : 'Заказ полностью оплачен.'
  return [hello(client.name), `${goods(items)}: ${stageLine(view)}.`, paid].filter(Boolean).join('\n')
}

/** Напоминание с карточки клиента: общий долг по всем заказам. */
export function reminder(client: string, orders: OrderView[], debtTyiyn: number): string {
  const owing = orders.filter((order) => order.debtTyiyn > 0)
  if (owing.length === 1 && owing[0].debtTyiyn === debtTyiyn) return messageFor('debt', owing[0])
  return [hello(client), ...owing.map((order) => `${goods(order.items)}.`), `Осталось доплатить ${owing.map(about).find(Boolean) ?? ''}${som(debtTyiyn)}.`].join('\n')
}

/** Номер из контакта в виде 996555010203. Без кода страны считаем номер кыргызским. */
function phoneOf(contact: string): string | null {
  const found = /\+?\d[\d\s()-]{6,}\d/.exec(contact)?.[0]
  if (!found) return null
  const digits = found.replace(/\D/g, '').replace(/^00/, '')
  const local = /^(?:9960?|0)?(\d{9})$/.exec(digits)
  if (local && !local[1].startsWith('0') && !(found.startsWith('+') && !digits.startsWith('996'))) return `996${local[1]}`
  if (/^[78]\d{10}$/.test(digits)) return `7${digits.slice(1)}`
  // Другая страна: верим номеру, только если он записан с плюсом.
  return found.startsWith('+') && /^[1-9]\d{9,14}$/.test(digits) && !digits.startsWith('996') ? digits : null
}
export function whatsappLink(contact: string | null, text: string): string | null {
  const phone = contact && phoneOf(contact)
  return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : null
}
