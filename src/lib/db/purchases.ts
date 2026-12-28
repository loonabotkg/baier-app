import type { Pricing } from '../calc'
import { formatSom, formatYuan } from '../money'
import { supabase } from '../supabase'
import { formatDate, formatRate } from '../text'
import type { Data } from './data'
import type { Platform, Tables } from './types'
import { PLATFORMS, pricingOf, variantOf, type Item } from './views'

/** Часть партии: себе или одному клиенту. */
export type PartInput = {
  /** Есть у сохранённой строки и у записи из «Планирую». */
  itemId: string | null
  qty: number
  /** Имя клиента, null: «Моё». */
  client: string | null
  pricing: Pricing | null
  prepaidTyiyn: number
}
export type GoodInput = {
  nameRu: string | null
  nameZh: string | null
  params: Record<string, string>
  unitPriceFen: number
  weightG: number | null
  estCargoTyiyn: number | null
  estDays: number | null
  url: string | null
  note: string | null
  wish: string | null
  photoPath: string | null
  parts: PartInput[]
}
export type PurchaseInput = {
  platform: Platform
  orderNo: string | null
  orderedOn: string | null
  seller: string | null
  domesticFen: number
  discountFen: number
  totalFen: number | null
  rate: number
  tracks: string[]
  /** Пути снимков в хранилище. */
  shots: string[]
  goods: GoodInput[]
}

const pricingRow = (pricing: Pricing | null) => ({
  pricing_mode: pricing?.mode ?? null,
  pricing_value: !pricing ? null : pricing.mode === 'percent' ? pricing.percent : pricing.mode === 'fee' ? pricing.feeTyiyn : pricing.unitPriceTyiyn,
  percent_with_cargo: pricing?.mode === 'percent' ? pricing.withCargo : null,
})

async function send(input: PurchaseInput, id: string | null, newId?: string): Promise<{ id: string } | { duplicateId: string }> {
  const p = {
    ...(newId ? { id: newId } : {}),
    platform: input.platform, order_no: input.orderNo, ordered_on: input.orderedOn, seller: input.seller,
    domestic_fen: input.domesticFen, discount_fen: input.discountFen, total_fen: input.totalFen, rate: input.rate,
    track_numbers: input.tracks, shots: input.shots,
    items: input.goods.flatMap((good) => good.parts.map((part) => ({
      id: part.itemId, qty: part.qty, client_name: part.client, prepaid_tyiyn: part.prepaidTyiyn, ...pricingRow(part.pricing),
      name_ru: good.nameRu, name_zh: good.nameZh, params: good.params, unit_price_fen: good.unitPriceFen, weight_g: good.weightG,
      est_cargo_tyiyn: good.estCargoTyiyn, est_days: good.estDays, url: good.url, note: good.note, wish: good.wish, photo_path: good.photoPath,
    }))),
  }
  const { data, error } = await supabase.rpc('save_purchase', { p, p_id: id })
  if (!error) return { id: data }
  // Повтор после обрыва связи: в прошлый раз покупка всё-таки сохранилась.
  if (newId && error.code === '23505' && error.message.includes('purchases_pkey')) return { id: newId }
  if (error.code === '23505' && input.orderNo) {
    const found = await supabase.from('purchases').select('*').eq('platform', input.platform).eq('order_no', input.orderNo).order('id').range(0, 0)
    if (found.data?.[0]) return { duplicateId: found.data[0].id }
  }
  throw error
}
/** Сохраняет всё одним действием. Если такой номер заказа уже есть, ничего не меняет и возвращает duplicateId. */
export const savePurchase = (input: PurchaseInput, newId?: string) => send(input, null, newId)
export const updatePurchase = (id: string, input: PurchaseInput) => send(input, id)

export async function deletePurchase(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_purchase', { p_id: id })
  if (error) throw error
}

/** Запись «Планирую»: новая или, если указан id, правка прежней. */
export async function savePlan(row: Partial<Item>, id?: string): Promise<void> {
  const { error } = id ? await supabase.from('items').update(row).eq('id', id) : await supabase.from('items').insert(row)
  if (error && !(row.id && error.code === '23505')) throw error
}
export async function deletePlan(id: string): Promise<void> {
  const { error } = await supabase.from('items').delete().eq('id', id)
  if (error) throw error
}
export async function saveSettings(row: Pick<Tables['settings'], 'rate' | 'delay_days'>): Promise<void> {
  const { error } = await supabase.from('settings').update(row).eq('id', true)
  if (error) throw error
}

/** Собирает сохранённую покупку обратно. Части одного товара снова становятся одной партией. */
export function purchaseInput(data: Data, id: string): PurchaseInput {
  const buy = data.purchases.find((row) => row.id === id)
  if (!buy) throw new Error('Покупка не найдена')
  const goods = new Map<string, GoodInput>()
  const items = data.items.filter((item) => item.purchase_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  for (const item of items) {
    const good: Omit<GoodInput, 'parts'> = {
      nameRu: item.name_ru, nameZh: item.name_zh, params: item.params, unitPriceFen: item.unit_price_fen ?? 0, weightG: item.weight_g,
      estCargoTyiyn: item.est_cargo_tyiyn, estDays: item.est_days, url: item.url, note: item.note, wish: item.wish, photoPath: item.photo_path,
    }
    const key = JSON.stringify(good)
    if (!goods.has(key)) goods.set(key, { ...good, parts: [] })
    const order = data.orders.find((row) => row.id === item.order_id)
    goods.get(key)!.parts.push({
      itemId: item.id, qty: item.qty, pricing: pricingOf(item), prepaidTyiyn: 0,
      client: order ? (data.clients.find((row) => row.id === order.client_id)?.name ?? null) : null,
    })
  }
  return {
    platform: buy.platform, orderNo: buy.order_no, orderedOn: buy.ordered_on, seller: buy.seller, domesticFen: buy.domestic_fen,
    discountFen: buy.discount_fen, totalFen: buy.total_fen, rate: buy.rate, tracks: buy.track_numbers, goods: [...goods.values()],
    shots: data.shots.filter((shot) => shot.purchase_id === id).map((shot) => shot.path),
  }
}

const goodName = (good: GoodInput) => (good.nameRu || good.nameZh || '').trim()

/** Накладывает новую форму на сохранённую покупку. Пустые поля и отсутствующие товары не стирают прежние. */
export function mergeInto(old: PurchaseInput, next: PurchaseInput): PurchaseInput {
  const left = [...old.goods]
  const added: GoodInput[] = []
  const updated = new Map<GoodInput, GoodInput>()
  for (const good of next.goods) {
    const single = old.goods.length === 1 && next.goods.length === 1
    const index = single ? 0 : left.findIndex((row) => goodName(row).toLowerCase() === goodName(good).toLowerCase())
    if (index < 0) { added.push(good); continue }
    const [match] = left.splice(index, 1)
    updated.set(match, {
      ...keep(match, good),
      params: Object.keys(good.params).length ? good.params : match.params,
      parts: [
        ...match.parts.map((part, i) => {
          const from = good.parts[i]
          // Товар клиента остаётся у него, предоплата второй раз не записывается.
          return from ? { itemId: part.itemId, qty: from.qty, client: part.client ?? from.client, pricing: from.pricing ?? part.pricing, prepaidTyiyn: part.client ? 0 : from.prepaidTyiyn } : part
        }),
        ...good.parts.slice(match.parts.length),
      ],
    })
  }
  return {
    ...keep(old, next),
    // Ноль в форме значит «не указано»
    domesticFen: next.domesticFen || old.domesticFen,
    discountFen: next.discountFen || old.discountFen,
    tracks: next.tracks.length ? next.tracks : old.tracks,
    shots: [...new Set([...old.shots, ...next.shots])],
    goods: [...old.goods.map((good) => updated.get(good) ?? good), ...added],
  }
}
/** Берёт из next всё, что указано, остальное из old. */
function keep<T extends object>(old: T, next: T): T {
  return { ...old, ...Object.fromEntries(Object.entries(next).filter(([, value]) => value !== null)) }
}

const NONE = 'не указано'
export function pricingText(pricing: Pricing): string {
  if (pricing.mode === 'per_unit') return `${formatSom(pricing.unitPriceTyiyn)} за шт`
  if (pricing.mode === 'fee') return `вознаграждение ${formatSom(pricing.feeTyiyn)}`
  return `себестоимость + ${formatRate(pricing.percent)}%${pricing.withCargo ? ' с карго' : ' без карго'}`
}
function describe(input: PurchaseInput): Map<string, string> {
  const rows: [string, string | null | false][] = [
    ['Площадка', PLATFORMS[input.platform]], ['Номер заказа', input.orderNo], ['Дата', input.orderedOn && formatDate(input.orderedOn)], ['Продавец', input.seller],
    ['Доставка по Китаю', formatYuan(input.domesticFen)], ['Скидка', formatYuan(input.discountFen)], ['Итого', input.totalFen !== null && formatYuan(input.totalFen)],
    ['Курс', formatRate(input.rate)], ['Трек-номера', input.tracks.join(', ')], ['Снимков', String(input.shots.length)],
  ]
  input.goods.forEach((good, index) => {
    // Название в подписи берётся одинаковое до и после правки, поэтому сам номер товара тоже участвует
    const add = (label: string, value: string | null | false) => rows.push([`${index}|${label}`, value])
    add('название', good.nameRu)
    add('китайское название', good.nameZh)
    add('цвет, размер', variantOf(good.params))
    add('цена', formatYuan(good.unitPriceFen))
    add('вес', good.weightG !== null && `${good.weightG} г`)
    add('карго за штуку', good.estCargoTyiyn !== null && formatSom(good.estCargoTyiyn))
    add('срок', good.estDays !== null && `${good.estDays} дн.`)
    add('ссылка', good.url)
    add('заметка', good.note)
    add('фото', good.photoPath && `фото ${good.photoPath.slice(0, 4)}`)
    add('кому', good.parts.map((part) => `${part.client ?? 'Моё'}, ${part.qty} шт${part.pricing ? `, ${pricingText(part.pricing)}` : ''}`).join('; '))
  })
  return new Map(rows.map(([label, value]) => [label, value || NONE]))
}
/** Что изменится: подпись, было, станет. */
export function changes(old: PurchaseInput, next: PurchaseInput): { label: string; from: string; to: string }[] {
  const [before, after] = [describe(old), describe(next)]
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((label) => {
    const [from, to] = [before.get(label) ?? NONE, after.get(label) ?? NONE]
    if (from === to) return []
    const [index, field] = label.split('|')
    return [{ label: field ? `${goodName(old.goods[Number(index)] ?? next.goods[Number(index)])}: ${field}` : label, from, to }]
  })
}
