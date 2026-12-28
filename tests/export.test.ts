import type { PGlite } from '@electric-sql/pglite'
import { createClient } from '@supabase/supabase-js'
import Excel from 'exceljs'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { backupDue } from '../src/lib/backup'
import { loadData } from '../src/lib/db/data'
import { saveExpense } from '../src/lib/db/expenses'
import { addPayment, orderViews } from '../src/lib/db/orders'
import { saveParcel } from '../src/lib/db/parcels'
import { savePlan, savePurchase } from '../src/lib/db/purchases'
import { buildWorkbook } from '../src/lib/export'
import { planForm, readPlan } from '../src/lib/plan-form'
import { emptyForm, readForm } from '../src/lib/purchase-form'
import { freshDb, migrate, rest } from './test-db'

let db: PGlite
vi.mock('../src/lib/supabase', () => ({
  supabase: createClient('http://test.localhost', 'test', {
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const reply = await rest(db, init?.method ?? 'GET', new URL(String(input)), init?.body ? JSON.parse(String(init.body)) : null)
        return new Response(reply.status === 204 ? null : JSON.stringify(reply.json), { status: reply.status, headers: { 'Content-Type': 'application/json' } })
      },
    },
  }),
}))
beforeAll(async () => {
  db = await freshDb()
  await migrate(db)
}, 30_000)
beforeEach(async () => {
  await db.exec('truncate clients, orders, purchases, items, parcels, payments, expenses, shots; update settings set rate = null, delay_days = 20')
})


async function buy(orderNo: string, client?: string) {
  const form = emptyForm(12.5, client ? 'client' : 'mine', '2026-12-01')
  Object.assign(form, { orderNo, domestic: '6', tracks: '000777' })
  Object.assign(form.goods[0], { nameRu: '=Ночник', nameZh: '兔子', price: '12,50' })
  Object.assign(form.goods[0].parts[0], { qty: '12', client: client ?? '', value: client ? '300,50' : '' })
  const result = await savePurchase(readForm(form).input!)
  if (!('id' in result)) throw new Error('дубль')
  return (await loadData()).items.find((item) => item.purchase_id === result.id)!
}
async function read() {
  const book = new Excel.Workbook()
  await book.xlsx.load(await (await buildWorkbook(await loadData())).arrayBuffer())
  return book
}
/** Строки листа как объекты по заголовкам. */
function rows(book: Excel.Workbook, name: string) {
  const page = book.getWorksheet(name)!
  const head = (page.getRow(1).values as string[]).slice(1)
  return Array.from({ length: page.rowCount - 1 }, (_, i) => Object.fromEntries(head.map((title, c) => [title, page.getRow(i + 2).getCell(c + 1).value])))
}

test('файл: все листы, суммы числами, даты датами, номера текстом', async () => {
  const item = await buy('000123456789012345678', 'Айгуль')
  await buy('0002')
  await addPayment({ id: crypto.randomUUID(), order_id: item.order_id!, amount_tyiyn: 100050, kind: 'payment', paid_on: '2026-12-02', comment: null })
  await addPayment({ id: crypto.randomUUID(), order_id: item.order_id!, amount_tyiyn: 5000, kind: 'refund', paid_on: '2026-12-03', comment: null })
  await saveExpense({ id: crypto.randomUUID(), order_id: item.order_id, category: 'taxi', amount_tyiyn: 15000, spent_on: '2026-12-31', comment: 'до дома' }, true)
  await saveParcel({ id: crypto.randomUUID(), track_numbers: ['000777'], weight_g: 1250, cargo_tyiyn: 45000, sent_on: '2026-12-05', arrived_on: '2026-12-20' }, [item.id], true)
  await savePlan(readPlan({ ...planForm('client', 'Нурбек'), name: 'Плед', qty: '2', neededBy: '2027-01-20' }).row!)
  const book = await read()
  expect(book.worksheets.map((page) => page.name)).toEqual(['Заказы', 'Товары заказов', 'Моё', 'Планируется', 'Посылки', 'Клиенты', 'Платежи', 'Расходы'])

  const view = orderViews(await loadData()).find((row) => row.client.name === 'Айгуль')!
  const order = rows(book, 'Заказы').find((row) => row['Клиент'] === 'Айгуль')!
  expect(order).toMatchObject({ 'Клиент платит, сом': 3606, 'Оплачено, сом': 950.5, 'Долг, сом': 2655.5, 'Карго, сом': 450, 'Расходы, сом': 150, 'Прибыль, сом': 1056, 'Прибыль точно?': 'точно', 'Номера заказов': '000123456789012345678', 'Треки': '000777' })
  expect(order['Прибыль, сом']).toBe(view.profit!.tyiyn / 100)
  // Название, похожее на формулу, остаётся текстом
  expect(rows(book, 'Товары заказов').find((row) => row['Клиент'] === 'Айгуль')).toMatchObject({ 'Товар': '=Ночник', 'Китайское название': '兔子', 'Количество': 12, 'Цена за штуку, ¥': 12.5, 'Курс': 12.5, 'Дата покупки': new Date('2026-12-01') })
  expect(rows(book, 'Моё')).toMatchObject([{ 'Номер заказа': '0002', 'Товар и доставка по Китаю, сом': 1950, 'Карго точно?': 'без карго' }])
  expect(rows(book, 'Планируется')).toMatchObject([{ 'Клиент': 'Нурбек', 'Товар': 'Плед', 'Количество': 2 }])
  expect(rows(book, 'Посылки')).toMatchObject([{ 'Треки': '000777', 'Вес, кг': 1.25, 'Карго, сом': 450, 'Прибыла': new Date('2026-12-20') }])
  expect(rows(book, 'Клиенты')).toHaveLength(2)
  expect(rows(book, 'Платежи').map((row) => row['Сумма, сом'])).toEqual([-50, 1000.5])
  expect(rows(book, 'Расходы')).toMatchObject([{ 'Дата': new Date('2026-12-31'), 'На что': 'Такси', 'Сумма, сом': 150, 'Клиент': 'Айгуль', 'Комментарий': 'до дома' }])
})
test('без записей файл открывается, листы пустые', async () => {
  const book = await read()
  expect(book.worksheets).toHaveLength(8)
  expect(rows(book, 'Заказы')).toEqual([])
})
test('напоминание: через неделю после копии, а без неё после первой записи', () => {
  const empty = { orders: [], items: [], clients: [] }
  const data = { ...empty, clients: [{ created_at: '2026-12-01T10:00:00Z' }] } as never
  expect(backupDue(empty, null, '2026-12-29')).toBe(false)
  expect(backupDue(data, null, '2026-12-07')).toBe(false)
  expect(backupDue(data, null, '2026-12-08')).toBe(true)
  expect(backupDue(data, '2026-12-25', '2026-12-31')).toBe(false)
  expect(backupDue(data, '2026-12-25', '2027-01-01')).toBe(true)
})
