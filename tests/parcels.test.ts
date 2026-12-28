import type { PGlite } from '@electric-sql/pglite'
import { createClient } from '@supabase/supabase-js'
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { monthSummary } from '../src/lib/crm'
import { loadData } from '../src/lib/db/data'
import { cancelOrder, orderView, setStage } from '../src/lib/db/orders'
import { attachAfterSave, deleteParcel, saveParcel } from '../src/lib/db/parcels'
import { purchaseInput, savePurchase, updatePurchase } from '../src/lib/db/purchases'
import { isMine, itemCosts, monthInput } from '../src/lib/db/views'
import { emptyParcel, readParcel } from '../src/lib/parcel-form'
import { emptyForm, emptyPart, readForm } from '../src/lib/purchase-form'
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
type Part = { client?: string; qty?: string }
/** Покупка по ¥10 за штуку, курс 10: себестоимость штуки 100 сом, клиент платит 300. */
async function buy(orderNo: string, tracks: string, parts: Part[], weight = '') {
  const form = emptyForm(10, 'mine', DAY)
  Object.assign(form, { orderNo, tracks })
  Object.assign(form.goods[0], { nameRu: `Вещь ${orderNo}`, price: '10', weight })
  form.goods[0].parts = parts.map(({ client, qty = '1' }) => ({ ...emptyPart(client ? 'client' : 'mine'), client: client ?? '', qty, value: client ? '300' : '' }))
  const result = await savePurchase(readForm(form).input!)
  if (!('id' in result)) throw new Error('дубль')
  return result.id
}
const parcel = (row: object = {}) => ({ id: crypto.randomUUID(), track_numbers: ['YT1'], weight_g: null, cargo_tyiyn: null, sent_on: null, arrived_on: null, ...row })
const itemsOf = async (purchaseId: string) => (await loadData()).items.filter((item) => item.purchase_id === purchaseId)
const stages = async () => (await loadData()).orders.map((order) => order.stage)

describe('карго', () => {
  test('750 сом на свою и клиентскую вещь равного веса: в заказ попадает 375', async () => {
    const items = await itemsOf(await buy('1', '', [{}, { client: 'Айгуль' }], '500'))
    await saveParcel(parcel({ cargo_tyiyn: 75000 }), items.map((item) => item.id), true)
    const data = await loadData()
    expect(orderView(data, data.orders[0].id)).toMatchObject({ money: { goodsTyiyn: 10000, cargoTyiyn: 37500 }, profit: { tyiyn: -17500, state: 'exact' } })
    expect(itemCosts(data).get(data.items.find(isMine)!.id)).toMatchObject({ cargoTyiyn: 37500, state: 'exact' })
  })
  test('карго узнали после выдачи: прибыль месяца пересчитана с пометкой', async () => {
    const [item] = await itemsOf(await buy('1', '', [{ client: 'Айгуль' }]))
    const row = parcel()
    await saveParcel(row, [item.id], true)
    await setStage(item.order_id!, 'given', '2026-11-30')
    const month = async () => {
      const { orders, loose } = monthInput(await loadData())
      return monthSummary(orders, loose, '2026-11')
    }
    expect(await month()).toMatchObject({ profit: 20000, approx: true, refined: false })
    await saveParcel({ ...row, cargo_tyiyn: 5000 }, [item.id], false)
    expect(await month()).toMatchObject({ profit: 15000, approx: false, refined: true })
  })
  test('карго списанного товара остаётся в расходах и считается один раз', async () => {
    const [item] = await itemsOf(await buy('1', '', [{ client: 'Айгуль' }]))
    const row = parcel({ cargo_tyiyn: 5000 })
    await saveParcel(row, [item.id], true)
    await cancelOrder(item.order_id!, 'write_off')
    const total = async () => monthInput(await loadData()).loose.reduce((sum, expense) => sum + expense.tyiyn, 0)
    expect(await total()).toBe(15000)
    // Карго исправили уже после списания
    await saveParcel({ ...row, cargo_tyiyn: 7000 }, [item.id], false)
    expect(await total()).toBe(17000)
    expect(orderView(await loadData(), item.order_id!)!.profit!.tyiyn).toBe(-17000)
  })
})

describe('этапы', () => {
  test('отправка и прибытие двигают заказ только вперёд', async () => {
    const [item] = await itemsOf(await buy('1', '', [{ client: 'Айгуль' }]))
    const row = parcel()
    await saveParcel(row, [item.id], true)
    expect(await stages()).toEqual(['bought'])
    await saveParcel({ ...row, sent_on: '2026-12-01' }, [item.id], false)
    expect(await stages()).toEqual(['transit'])
    await saveParcel({ ...row, sent_on: '2026-12-01', arrived_on: '2026-12-20' }, [item.id], false)
    expect(await stages()).toEqual(['ready'])
    await setStage(item.order_id!, 'given', DAY)
    await saveParcel({ ...row, sent_on: '2026-12-02', arrived_on: '2026-12-20' }, [item.id], false)
    expect(await stages()).toEqual(['given'])
  })
  test('заказ из двух посылок готов, только когда пришли обе', async () => {
    const [a, b] = await itemsOf(await buy('1', '', [{ client: 'Айгуль' }, { client: 'Айгуль' }]))
    expect(a.order_id).toBe(b.order_id)
    await saveParcel(parcel({ arrived_on: DAY }), [a.id], true)
    expect(await stages()).toEqual(['transit'])
    await saveParcel(parcel({ arrived_on: DAY, track_numbers: ['YT2'] }), [b.id], true)
    expect(await stages()).toEqual(['ready'])
  })
})

describe('привязка', () => {
  test('трек у покупки появился позже посылки: товар привязывается и заказ двигается', async () => {
    const row = parcel({ sent_on: '2026-12-01' })
    await saveParcel(row, [], true)
    const id = await buy('1', 'yt-1', [{ client: 'Айгуль' }])
    await attachAfterSave(id, [])
    expect((await itemsOf(id)).map((item) => item.parcel_id)).toEqual([row.id])
    expect(await stages()).toEqual(['transit'])
  })
  test('несколько треков у покупки: сама не привязывается', async () => {
    await saveParcel(parcel(), [], true)
    const id = await buy('1', 'YT1, YT2', [{}])
    await attachAfterSave(id, [])
    expect((await itemsOf(id))[0].parcel_id).toBeNull()
  })
  test('партию разделили после прибытия: новая часть остаётся в той же посылке', async () => {
    const id = await buy('1', '', [{ qty: '12' }])
    const [item] = await itemsOf(id)
    await saveParcel(parcel({ cargo_tyiyn: 12000 }), [item.id], true)
    const input = purchaseInput(await loadData(), id)
    const [part] = input.goods[0].parts
    input.goods[0].parts = [{ ...part, qty: 4 }, { ...part, itemId: null, qty: 8, client: 'Айгуль', pricing: { mode: 'per_unit', unitPriceTyiyn: 30000 } }]
    await updatePurchase(id, input)
    await attachAfterSave(id, [item.id])
    const data = await loadData()
    expect(orderView(data, data.orders[0].id)!.money.cargoTyiyn).toBe(8000)
  })
  test('список товаров меняется, чужую посылку и некупленное не занять, удаление отвязывает', async () => {
    const [item] = await itemsOf(await buy('1', '', [{}]))
    const row = parcel()
    await saveParcel(row, [item.id], true)
    await saveParcel(row, [item.id], true) // повтор после обрыва связи
    expect((await loadData()).parcels.length).toBe(1)
    await expect(saveParcel(parcel({ track_numbers: ['YT9'] }), [item.id], true)).rejects.toThrow()
    expect((await loadData()).parcels.length).toBe(1)
    await saveParcel(row, [], false)
    expect((await loadData()).items[0].parcel_id).toBeNull()
    await saveParcel(row, [item.id], false)
    await deleteParcel(row.id)
    const data = await loadData()
    expect([data.parcels.length, data.items.length, data.items[0].parcel_id]).toEqual([0, 1, null])
    await db.exec("insert into items (name_ru) values ('Пожелание')")
    const wish = (await loadData()).items.find((row) => row.purchase_id === null)!
    await expect(saveParcel(parcel(), [wish.id], true)).rejects.toThrow()
  })
})

test('форма посылки: вес в килограммах, даты по порядку, карго не ноль', () => {
  const form = { ...emptyParcel(), tracks: 'YT1, yt-1  SF2', weight: '1,25', cargo: '750', sentOn: '2026-12-01', arrivedOn: '2026-12-20' }
  expect(readParcel(form).row).toMatchObject({ track_numbers: ['YT1', 'SF2'], weight_g: 1250, cargo_tyiyn: 75000, sent_on: '2026-12-01' })
  expect(readParcel({ ...form, tracks: ' ', weight: 'x', cargo: '0', arrivedOn: '2026-11-30' }).errors).toEqual({
    tracks: 'Введите трек-номер', weight: 'Введите число, например 1,25', cargo: 'Сумма должна быть больше нуля', arrivedOn: 'Раньше даты отправки',
  })
})
