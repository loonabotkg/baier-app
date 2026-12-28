import type { PGlite } from '@electric-sql/pglite'
import { createClient } from '@supabase/supabase-js'
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { monthSummary } from '../src/lib/crm'
import { saveClient } from '../src/lib/db/clients'
import { loadData } from '../src/lib/db/data'
import { addPayment, cancelOrder, clientView, deletePayment, orderView, setStage } from '../src/lib/db/orders'
import { savePlan, savePurchase } from '../src/lib/db/purchases'
import { isMine, monthInput } from '../src/lib/db/views'
import { planForm, readPlan } from '../src/lib/plan-form'
import { emptyForm, formFromPlan, readForm } from '../src/lib/purchase-form'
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

const DAY = '2026-12-28'
const wish = { name_ru: 'Ночник-кролик', qty: 12, client_name: 'Айгуль', pricing_mode: 'per_unit' as const, pricing_value: 30000 }
const pay = (order_id: string, amount_tyiyn: number, kind: 'payment' | 'refund' = 'payment') =>
  addPayment({ id: crypto.randomUUID(), order_id, amount_tyiyn, kind, paid_on: DAY, comment: null })
/** Заказ до выкупа: 12 шт по 300 сом. */
async function planned() {
  await savePlan(wish)
  return (await loadData()).orders[0].id
}
/** Купленный заказ: себестоимость 1 950, клиент платит 3 600. */
async function bought(orderNo = '1') {
  const form = emptyForm(12.5, 'client', DAY)
  Object.assign(form, { orderNo, domestic: '6' })
  Object.assign(form.goods[0], { nameRu: 'Ночник-кролик', price: '12,50' })
  Object.assign(form.goods[0].parts[0], { qty: '12', client: 'Айгуль', value: '300' })
  const before = new Set((await loadData()).orders.map((o) => o.id))
  await savePurchase(readForm(form).input!)
  return (await loadData()).orders.find((o) => !before.has(o.id))!.id
}
const view = async (id: string) => orderView(await loadData(), id)!
const month = async () => {
  const { orders, loose } = monthInput(await loadData())
  return monthSummary(orders, loose, '2026-12')
}

describe('платежи', () => {
  test('заказ 3 600, платёж 2 000: долг 1 600, этап «Аванс»; возврат 500 увеличивает долг', async () => {
    const id = await planned()
    expect(await view(id)).toMatchObject({ debtTyiyn: 0, order: { stage: 'planned' }, profit: null })
    await pay(id, 200000)
    expect(await view(id)).toMatchObject({ debtTyiyn: 160000, order: { stage: 'advance' } })
    await pay(id, 50000, 'refund')
    expect((await view(id)).debtTyiyn).toBe(210000)
  })
  test('повтор после обрыва связи не записывает платёж второй раз', async () => {
    const row = { id: crypto.randomUUID(), order_id: await planned(), amount_tyiyn: 100, kind: 'payment' as const, paid_on: DAY, comment: null }
    await addPayment(row)
    await addPayment(row)
    expect((await loadData()).payments.length).toBe(1)
  })
  test('платёж не двигает этап назад, вернуть больше полученного нельзя, ошибочный платёж удаляется', async () => {
    const id = await bought()
    await pay(id, 100000)
    expect((await view(id)).order.stage).toBe('bought')
    await expect(pay(id, 100001, 'refund')).rejects.toThrow()
    await deletePayment((await loadData()).payments[0].id)
    expect((await view(id)).debtTyiyn).toBe(360000)
  })
  test('аванс до выкупа: «Купил» не спрашивает предоплату снова и берёт цену из записи', async () => {
    const id = await planned()
    await pay(id, 200000)
    const data = await loadData()
    const form = formFromPlan(data.items[0], data, DAY)
    expect(form.goods[0].parts[0]).toMatchObject({ value: '300', bought: true })
    Object.assign(form.goods[0], { price: '12,50' })
    Object.assign(form, { domestic: '6', rate: '12,5' })
    await savePurchase(readForm(form).input!)
    expect(await view(id)).toMatchObject({ debtTyiyn: 160000, order: { stage: 'bought' }, profit: { tyiyn: 165000, state: 'no_cargo' } })
  })
})

describe('этапы', () => {
  test('выдача ставит дату, шаг назад её убирает', async () => {
    const id = await bought()
    await setStage(id, 'given', DAY)
    expect((await view(id)).order).toMatchObject({ stage: 'given', given_on: DAY })
    expect(await month()).toMatchObject({ revenue: 360000, profit: 165000 })
    await setStage(id, 'ready')
    expect((await view(id)).order).toMatchObject({ stage: 'ready', given_on: null })
  })
  test('некупленный товар не выдать, купленный не вернуть в «Планируется»', async () => {
    const id = await planned()
    await expect(setStage(id, 'given', DAY)).rejects.toThrow()
    await setStage(id, 'advance')
    await expect(setStage(await bought(), 'planned')).rejects.toThrow()
  })
})

describe('отмена', () => {
  test('оставить себе: товар в «Моём», расхода нет, платёж в истории', async () => {
    const id = await bought()
    await pay(id, 200000)
    await cancelOrder(id, 'own')
    const data = await loadData()
    expect(data.items.filter(isMine)).toMatchObject([{ name_ru: 'Ночник-кролик', pricing_mode: null }])
    expect(data.expenses).toEqual([])
    expect(await view(id)).toMatchObject({ title: 'Оставлено себе: Ночник-кролик, 12\u00a0шт', debtTyiyn: -200000, order: { stage: 'cancelled' } })
    expect(await month()).toMatchObject({ revenue: 0, goodsAndCargo: 0, expenses: 0 })
    // Деньги вернули: всё по нулям
    await pay(id, 200000, 'refund')
    expect((await view(id)).debtTyiyn).toBe(0)
  })
  test('списать: один расход на себестоимость, второй раз он не считается', async () => {
    const id = await bought()
    await cancelOrder(id, 'write_off')
    await expect(cancelOrder(id, 'write_off')).rejects.toThrow()
    const data = await loadData()
    expect(data.expenses).toMatchObject([{ order_id: id, category: 'defects', amount_tyiyn: 195000 }])
    expect(data.items.filter(isMine)).toEqual([])
    await db.exec(`update expenses set spent_on = '${DAY}'`)
    expect(await month()).toEqual({ revenue: 0, goodsAndCargo: 0, expenses: 195000, profit: -195000, approx: false, refined: false })
    expect((await view(id)).debtTyiyn).toBe(0)
  })
  test('до выкупа отменяется без вопроса о товаре, отменённый заказ не меняется', async () => {
    const id = await planned()
    await cancelOrder(id, null)
    const data = await loadData()
    expect([data.items.filter(isMine).length, data.expenses.length]).toEqual([0, 0])
    await expect(setStage(id, 'advance')).rejects.toThrow()
    await expect(pay(id, 100)).rejects.toThrow()
    await expect(cancelOrder(await bought(), null)).rejects.toThrow()
  })
})

describe('клиент', () => {
  test('долг и заработок по всем заказам, пожелания в долг не входят', async () => {
    const id = await bought()
    await pay(id, 200000)
    await bought('2')
    await savePlan(wish)
    const data = await loadData()
    expect(clientView(data, data.clients[0].id)).toMatchObject({ debtTyiyn: 520000, earned: { tyiyn: 330000, approx: true }, totalTyiyn: 720000 })
    expect(clientView(data, data.clients[0].id)!.orders.length).toBe(2)
    expect(clientView(data, data.clients[0].id)!.planned.length).toBe(1)
  })
  test('клиент заводится и правится', async () => {
    await saveClient({ id: crypto.randomUUID(), name: 'Айгуль', contact: null, note: null }, true)
    const [client] = (await loadData()).clients
    await saveClient({ id: client.id, name: 'Айгуль Ош', contact: '+996 555 010 203', note: null }, false)
    expect((await loadData()).clients).toMatchObject([{ id: client.id, name: 'Айгуль Ош', contact: '+996 555 010 203' }])
  })
})

test('цена клиенту «0» не принимается ни в покупке, ни в пожелании', () => {
  const form = emptyForm(12.5, 'client', DAY)
  Object.assign(form.goods[0], { nameRu: 'Гель', price: '5' })
  Object.assign(form.goods[0].parts[0], { client: 'Айгуль', value: '0' })
  expect(readForm(form).errors).toEqual({ 'goods.0.parts.0.value': 'Цена должна быть больше нуля' })
  form.goods[0].parts[0].mode = 'percent' // продать по себестоимости можно
  expect(readForm(form).input).not.toBeNull()
  expect(readPlan({ ...planForm('client', 'Айгуль'), name: 'Гель', price: '0' }).errors).toEqual({ price: 'Цена должна быть больше нуля' })
})
