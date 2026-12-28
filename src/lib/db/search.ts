import { normalizeTrack } from '../match'
import { matches } from '../text'
import type { Data } from './data'
import { clientViews, orderTitle, orderViews, type ClientView, type OrderView } from './orders'
import { isMine, variantOf, type Item } from './views'

export const MIN_QUERY = 2
export type Found = { mine: Item[]; orders: OrderView[]; clients: ClientView[] }

/** Ищет по уже загруженным записям: они и так все в памяти, отдельный запрос к серверу не нужен. */
export function searchAll(data: Data, query: string): Found {
  const text = query.trim()
  if (text.length < MIN_QUERY) return { mine: [], orders: [], clients: [] }
  // Номера ищем без пробелов и дефисов, но только если в запросе нет русских слов.
  const code = /^[a-z0-9\s+().#-]+$/i.test(text) ? normalizeTrack(text) : ''
  const has = (codes: (string | null | undefined)[]) => code.length >= 3 && codes.some((value) => value && normalizeTrack(value).includes(code))
  // 0555… и +996 555… это один номер.
  const phone = code.replace(/^0/, '')
  const hasPhone = (contact: string | null) => phone.length >= 3 && contact !== null && normalizeTrack(contact).includes(phone)

  const buys = new Map(data.purchases.map((row) => [row.id, row]))
  const parcels = new Map(data.parcels.map((row) => [row.id, row]))
  const fields = (item: Item) => {
    const buy = buys.get(item.purchase_id ?? '')
    const codes = [buy?.order_no, ...(buy?.track_numbers ?? []), ...(parcels.get(item.parcel_id ?? '')?.track_numbers ?? [])]
    return { codes, words: [item.name_ru, item.name_zh, variantOf(item.params), item.seller, buy?.seller ?? null, item.note, item.wish, ...codes.map((value) => value ?? null)] }
  }
  const hit = (item: Item) => matches(text, fields(item).words) || has(fields(item).codes)

  return {
    mine: data.items.filter((item) => isMine(item) && hit(item)).sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)),
    orders: orderViews(data).flatMap((view) => {
      const { client, order, items } = view
      const all = items.map(fields)
      const ok = matches(text, [client.name, client.contact, order.note, ...all.flatMap((row) => row.words)]) || has(all.flatMap((row) => row.codes)) || hasPhone(client.contact)
      if (!ok) return []
      // Найденный товар первым, чтобы было видно, почему заказ в списке.
      const first = items.find(hit)
      if (!first) return [view]
      const sorted = [first, ...items.filter((item) => item !== first)]
      return [{ ...view, items: sorted, title: orderTitle(sorted, order.note) }]
    }),
    clients: clientViews(data).filter(({ client }) => matches(text, [client.name, client.contact, client.note]) || hasPhone(client.contact)),
  }
}
