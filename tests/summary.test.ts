import type { PGlite } from '@electric-sql/pglite'
import { createClient } from '@supabase/supabase-js'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { monthSummary } from '../src/lib/crm'
import { loadData } from '../src/lib/db/data'
import { deleteExpense, saveExpense } from '../src/lib/db/expenses'
import { cancelOrder, setStage } from '../src/lib/db/orders'
import { saveParcel } from '../src/lib/db/parcels'
import { savePurchase } from '../src/lib/db/purchases'
import { monthsOf, monthView } from '../src/lib/db/summary'
import { monthInput } from '../src/lib/db/views'
import { monthTitle } from '../src/lib/text'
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

/** 12 шт: себестоимость 1 950, клиент платит 3 600. Без клиента: своя покупка. */
async function buy(orderNo: string, client?: string) {
  const form = emptyForm(12.5, client ? 'client' : 'mine', '2026-12-01')
  Object.assign(form, { orderNo, domestic: '6' })
  Object.assign(form.goods[0], { nameRu: 'Ночник-кролик', price: '12,50' })
  Object.assign(form.goods[0].parts[0], { qty: '12', client: client ?? '', value: client ? '300' : '' })
  const result = await savePurchase(readForm(form).input!)
  if (!('id' in result)) throw new Error('дубль')
  return (await loadData()).items.find((item) => item.purchase_id === result.id)!
}
const spend = (som: number, spent_on: string, order_id: string | null = null) =>
  saveExpense({ id: crypto.randomUUID(), order_id, category: 'taxi', amount_tyiyn: som * 100, spent_on, comment: null }, true)
const view = async (month = '2026-12') => monthView(await loadData(), month)

test('главная совпадает с monthSummary, своих покупок в ней нет', async () => {
  const item = await buy('1', 'Айгуль')
  await buy('2')
  await setStage(item.order_id!, 'given', '2026-12-20')
  await spend(150, '2026-12-05')
  const { orders, loose } = monthInput(await loadData())
  const month = await view()
  expect(month.summary).toEqual(monthSummary(orders, loose, '2026-12'))
  expect(month.summary).toMatchObject({ revenue: 360000, goodsAndCargo: 195000, expenses: 15000, profit: 150000 })
  expect(month.orders.map((row) => row.order.id)).toEqual([item.order_id])
})
test('месяц без выданных заказов: по нулям, а с расходом убыток', async () => {
  expect(await view()).toMatchObject({ summary: { revenue: 0, expenses: 0, profit: 0 }, orders: [], expenses: [] })
  await spend(500, '2026-12-05')
  expect((await view()).summary.profit).toBe(-50000)
})
test('список расходов складывается в ту же сумму, что на главной', async () => {
  const given = await buy('1', 'Айгуль')
  await setStage(given.order_id!, 'given', '2026-12-20')
  await spend(100, '2026-11-30', given.order_id) // входит в месяц выдачи
  await spend(200, '2026-12-01')
  await spend(400, '2026-11-01') // другой месяц
  const waiting = await buy('2', 'Нурбек')
  await spend(800, '2026-12-02', waiting.order_id) // ждёт выдачи
  const lost = await buy('3', 'Мээрим')
  await saveParcel({ id: crypto.randomUUID(), track_numbers: ['YT1'], weight_g: null, cargo_tyiyn: 5000, sent_on: null, arrived_on: null }, [lost.id], true)
  await cancelOrder(lost.order_id!, 'write_off')
  await db.exec("update expenses set spent_on = '2026-12-10' where category = 'defects'; update parcels set cargo_on = '2026-12-11'")
  const month = await view()
  expect(month.summary.expenses).toBe(10000 + 20000 + 195000 + 5000)
  expect(month.expenses.reduce((sum, row) => sum + row.tyiyn, 0)).toBe(month.summary.expenses)
  expect(month.expenses.map((row) => row.on)).toEqual(['2026-12-11', '2026-12-10', '2026-12-01', '2026-11-30'])
  expect(month.waiting.map((row) => row.tyiyn)).toEqual([80000])
})
test('расход: повтор не записывает второй раз, правка и удаление', async () => {
  const row = { id: crypto.randomUUID(), order_id: null, category: 'packaging' as const, amount_tyiyn: 5000, spent_on: '2026-12-01', comment: null }
  await saveExpense(row, true)
  await saveExpense(row, true)
  await saveExpense({ ...row, amount_tyiyn: 7000 }, false)
  expect((await loadData()).expenses).toMatchObject([{ amount_tyiyn: 7000 }])
  await deleteExpense(row.id)
  expect((await loadData()).expenses).toEqual([])
})
test('месяцы для выбора: от первого с деньгами до текущего, без пропусков', async () => {
  expect(monthsOf(await loadData(), '2026-12-28')).toEqual(['2026-12'])
  await spend(1, '2026-10-05')
  expect(monthsOf(await loadData(), '2027-01-02')).toEqual(['2027-01', '2026-12', '2026-11', '2026-10'])
  const year = new Date().getFullYear()
  expect([monthTitle(`${year}-12`), monthTitle('2020-01')]).toEqual(['Декабрь', 'Январь 2020'])
})
