import { orderTotal } from './calc'
import type { Data } from './db/data'
import { CATEGORIES } from './db/expenses'
import { clientViews, orderViews } from './db/orders'
import { pricingText } from './db/purchases'
import { clientOf, isMine, itemCosts, itemName, parcelStatus, PLATFORMS, pricingOf, STAGES, variantOf, type Item } from './db/views'

type Value = string | number | null | undefined
/** text: как есть, нули в начале не теряются. money и yuan: сотые доли превращаются в обычное число. */
type Kind = 'text' | 'number' | 'money' | 'yuan' | 'date'
type Column<Row> = [header: string, kind: Kind, value: (row: Row) => Value, width?: number]

const FORMAT: Partial<Record<Kind, string>> = { text: '@', money: '#,##0.00', yuan: '#,##0.00', date: 'dd.mm.yyyy' }
const WIDTH: Record<Kind, number> = { text: 20, number: 12, money: 15, yuan: 13, date: 13 }
const EXACT = { exact: 'точно', approx: 'примерно', no_cargo: 'без карго' }

function cell(kind: Kind, value: Value): string | number | Date | null {
  if (value === null || value === undefined || value === '') return null
  if (kind === 'date') return new Date(`${String(value).slice(0, 10)}T00:00:00Z`)
  if (kind === 'money' || kind === 'yuan') return Number(value) / 100
  return kind === 'number' ? Number(value) : String(value)
}

/** Все записи в одном файле Excel. Фото и снимки в него не входят. */
export async function buildWorkbook(data: Data): Promise<Blob> {
  // Библиотека большая, поэтому загружается только при выгрузке.
  const { default: Excel } = await import('exceljs')
  const book = new Excel.Workbook()
  function sheet<Row>(name: string, rows: Row[], columns: Column<Row>[]) {
    const page = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
    page.columns = columns.map(([header, kind, , width]) => ({ header, width: width ?? Math.max(WIDTH[kind], header.length + 2), style: { numFmt: FORMAT[kind] ?? 'General' } }))
    for (const row of rows) page.addRow(columns.map(([, kind, value]) => cell(kind, value(row))))
    page.getRow(1).font = { bold: true }
    page.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } }
  }

  const views = orderViews(data)
  const costs = itemCosts(data)
  const orders = new Map(views.map((view) => [view.order.id, view]))
  const buys = new Map(data.purchases.map((buy) => [buy.id, buy]))
  const parcels = new Map(data.parcels.map((parcel) => [parcel.id, parcel]))
  const newest = [...data.items].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
  const buyOf = (item: Item) => buys.get(item.purchase_id ?? '')
  const trackOf = (item: Item) => (parcels.get(item.parcel_id ?? '') ?? buyOf(item))?.track_numbers.join(', ')
  const platformOf = (item: Item) => { const platform = buyOf(item)?.platform ?? item.platform; return platform && PLATFORMS[platform] }
  function pays(item: Item) {
    const pricing = pricingOf(item)
    if (!pricing || orders.get(item.order_id ?? '')?.order.stage === 'cancelled') return null
    // Пока товар не куплен, известна только цена за штуку.
    const cost = costs.get(item.id)
    return cost || pricing.mode === 'per_unit' ? orderTotal(pricing, item.qty, cost ?? { goodsTyiyn: 0, cargoTyiyn: null }).totalTyiyn : null
  }

  const what: Column<Item>[] = [
    ['Товар', 'text', itemName, 32], ['Китайское название', 'text', (item) => item.name_zh], ['Параметры', 'text', (item) => variantOf(item.params)],
    ['Количество', 'number', (item) => item.qty],
  ]
  const details: Column<Item>[] = [
    ['Вес штуки, г', 'number', (item) => item.weight_g], ['Ссылка', 'text', (item) => item.url, 32], ['Пожелание', 'text', (item) => item.wish, 32], ['Заметка', 'text', (item) => item.note, 32],
  ]
  const bought: Column<Item>[] = [
    ['Цена за штуку, ¥', 'yuan', (item) => item.unit_price_fen], ['Курс', 'number', (item) => buyOf(item)?.rate],
    ['Товар и доставка по Китаю, сом', 'money', (item) => costs.get(item.id)?.goodsTyiyn], ['Карго, сом', 'money', (item) => costs.get(item.id)?.cargoTyiyn],
    ['Карго точно?', 'text', (item) => { const cost = costs.get(item.id); return cost && EXACT[cost.state] }, 14],
    ['Площадка', 'text', platformOf, 13], ['Номер заказа', 'text', (item) => buyOf(item)?.order_no, 26], ['Дата покупки', 'date', (item) => buyOf(item)?.ordered_on],
    ['Продавец', 'text', (item) => buyOf(item)?.seller ?? item.seller], ['Трек', 'text', trackOf, 24],
    ['Доставка всей покупки, ¥', 'yuan', (item) => buyOf(item)?.domestic_fen], ['Скидка всей покупки, ¥', 'yuan', (item) => buyOf(item)?.discount_fen],
  ]
  const priceNote = (item: Item) => { const pricing = pricingOf(item); return pricing && pricingText(pricing) }
  const clientName = (item: Item) => clientOf(data, item)?.name
  const stageOf = (item: Item) => { const view = orders.get(item.order_id ?? ''); return view && STAGES[view.order.stage] }

  sheet('Заказы', views, [
    ['Клиент', 'text', (v) => v.client.name], ['Этап', 'text', (v) => STAGES[v.order.stage]],
    ['Товары', 'text', (v) => v.items.map((item) => `${itemName(item)}, ${item.qty} шт`).join('; '), 40],
    ['Создан', 'date', (v) => v.order.created_on], ['Выдан', 'date', (v) => v.order.given_on],
    ['Клиент платит, сом', 'money', (v) => v.money.totalTyiyn], ['Оплачено, сом', 'money', (v) => v.money.paidTyiyn], ['Долг, сом', 'money', (v) => v.debtTyiyn],
    ['Товар и доставка по Китаю, сом', 'money', (v) => v.profit && v.money.goodsTyiyn], ['Карго, сом', 'money', (v) => v.money.cargoTyiyn ?? v.money.estCargoTyiyn],
    ['Расходы, сом', 'money', (v) => v.money.expensesTyiyn], ['Прибыль, сом', 'money', (v) => v.profit?.tyiyn], ['Прибыль точно?', 'text', (v) => v.profit && EXACT[v.profit.state], 16],
    ['Номера заказов', 'text', (v) => [...new Set(v.items.flatMap((item) => buyOf(item)?.order_no ?? []))].join(', '), 26],
    ['Треки', 'text', (v) => [...new Set(v.items.flatMap((item) => trackOf(item) || []))].join(', '), 26], ['Заметка', 'text', (v) => v.order.note, 32],
  ])
  sheet('Товары заказов', newest.filter((item) => !isMine(item)), [
    ['Клиент', 'text', clientName], ['Этап', 'text', stageOf], ...what, ['Клиент платит, сом', 'money', pays], ['Как посчитана цена', 'text', priceNote, 28], ...bought, ...details,
  ])
  sheet('Моё', newest.filter((item) => isMine(item) && item.purchase_id !== null), [...what, ...bought, ...details])
  sheet('Планируется', newest.filter((item) => item.purchase_id === null), [
    ['Клиент', 'text', (item) => clientName(item) ?? 'моё'], ['Этап', 'text', stageOf], ...what, ['Клиент платит, сом', 'money', pays], ['Как посчитана цена', 'text', priceNote, 28], ['Бюджет, сом', 'money', (item) => item.budget_tyiyn],
    ['Нужно к', 'date', (item) => item.needed_by], ['Цена за штуку, ¥', 'yuan', (item) => item.unit_price_fen], ['Карго за штуку, сом', 'money', (item) => item.est_cargo_tyiyn],
    ['Площадка', 'text', platformOf, 13], ['Продавец', 'text', (item) => item.seller], ...details,
  ])
  sheet('Посылки', data.parcels, [
    ['Треки', 'text', (row) => row.track_numbers.join(', '), 28], ['Состояние', 'text', (row) => parcelStatus(data, row), 30],
    ['Что внутри', 'text', (row) => data.items.filter((item) => item.parcel_id === row.id).map((item) => `${itemName(item)}, ${item.qty} шт (${clientName(item) ?? 'моё'})`).join('; '), 44],
    ['Вес, кг', 'number', (row) => row.weight_g && row.weight_g / 1000], ['Карго, сом', 'money', (row) => row.cargo_tyiyn], ['Карго внесено', 'date', (row) => row.cargo_on],
    ['Отправлена', 'date', (row) => row.sent_on], ['Прибыла', 'date', (row) => row.arrived_on],
  ])
  sheet('Клиенты', clientViews(data), [
    ['Имя', 'text', (v) => v.client.name], ['Контакт', 'text', (v) => v.client.contact, 24], ['Заказов', 'number', (v) => v.orders.length], ['Пожеланий', 'number', (v) => v.planned.length],
    ['Долг, сом', 'money', (v) => v.debtTyiyn], ['Заметка', 'text', (v) => v.client.note, 32],
  ])
  sheet('Платежи', [...data.payments].sort((a, b) => b.paid_on.localeCompare(a.paid_on)), [
    ['Дата', 'date', (row) => row.paid_on], ['Клиент', 'text', (row) => orders.get(row.order_id)?.client.name], ['Заказ', 'text', (row) => orders.get(row.order_id)?.title, 32],
    ['Вид', 'text', (row) => (row.kind === 'refund' ? 'Возврат' : 'Оплата'), 12], ['Сумма, сом', 'money', (row) => (row.kind === 'refund' ? -row.amount_tyiyn : row.amount_tyiyn)],
    ['Комментарий', 'text', (row) => row.comment, 32],
  ])
  sheet('Расходы', [...data.expenses].sort((a, b) => b.spent_on.localeCompare(a.spent_on)), [
    ['Дата', 'date', (row) => row.spent_on], ['На что', 'text', (row) => CATEGORIES[row.category]], ['Сумма, сом', 'money', (row) => row.amount_tyiyn],
    ['Клиент', 'text', (row) => orders.get(row.order_id ?? '')?.client.name], ['Заказ', 'text', (row) => orders.get(row.order_id ?? '')?.title, 32], ['Комментарий', 'text', (row) => row.comment, 32],
  ])
  return new Blob([await book.xlsx.writeBuffer() as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
