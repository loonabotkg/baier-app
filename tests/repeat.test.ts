import type { PGlite } from '@electric-sql/pglite'
import { createClient } from '@supabase/supabase-js'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { loadData } from '../src/lib/db/data'
import { orderViews } from '../src/lib/db/orders'
import { saveParcel } from '../src/lib/db/parcels'
import { savePlan, savePurchase } from '../src/lib/db/purchases'
import { planForm, readPlan } from '../src/lib/plan-form'
import { emptyForm, formFromPlan, readForm } from '../src/lib/purchase-form'
import { draftFromItem, estimate, itemView, quote, readRepeat, repeatForm } from '../src/lib/repeat'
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

/** 12 шт по ¥12,50, доставка ¥6, курс 12,5: товар 162,50 за штуку. */
async function buy(client: string | null, extra: object = {}) {
  const form = emptyForm(12.5, client ? 'client' : 'mine', '2026-12-01')
  Object.assign(form, { orderNo: 'N-1', domestic: '6', tracks: 'YT1', seller: 'Лавка' })
  Object.assign(form.goods[0], { nameRu: 'Ночник-кролик', nameZh: '兔子', variant: 'Белый', price: '12,50', url: 'https://example.com/1', note: 'личная заметка', wish: 'пожелание', photoPath: 'p.jpg', ...extra })
  Object.assign(form.goods[0].parts[0], { qty: '12', client: client ?? '', value: client ? '300' : '', prepaid: client ? '1000' : '' })
  const result = await savePurchase(readForm(form).input!)
  if (!('id' in result)) throw new Error('дубль')
  return (await loadData()).items.find((item) => item.purchase_id === result.id)!.id
}
const draftOf = async (id: string) => draftFromItem(itemView(await loadData(), id)!)

test('черновик: только поля из списка «Копируется», карго и срок по факту', async () => {
  const id = await buy('Айгуль', { weight: '100', estCargo: '99', estDays: '30' })
  await saveParcel({ id: crypto.randomUUID(), track_numbers: ['YT1'], weight_g: null, cargo_tyiyn: 45000, sent_on: null, arrived_on: '2026-12-19' }, [id], true)
  const before = await loadData()
  expect(draftFromItem(itemView(before, id)!)).toEqual({
    copiedFrom: id, nameRu: 'Ночник-кролик', nameZh: '兔子', params: { Вариант: 'Белый' }, platform: 'pinduoduo', seller: 'Лавка', url: 'https://example.com/1',
    photoPath: 'p.jpg', unitPriceFen: 1250, unitGoodsFen: 1300, weightG: 100, estCargoTyiyn: 3750, estDays: 18,
  })
  expect(await loadData()).toEqual(before)
})
test('без веса и карго поля пустые, ожидаемое карго берётся, если факта нет', async () => {
  expect(await draftOf(await buy(null))).toMatchObject({ weightG: null, estCargoTyiyn: null, estDays: null })
  await db.exec('truncate purchases, items cascade')
  expect(await draftOf(await buy(null, { estCargo: '40', estDays: '20' }))).toMatchObject({ estCargoTyiyn: 4000, estDays: 20 })
})
test('себестоимость 200, 10 штук по 320: клиент платит 3 200, прибыль 1 200', () => {
  expect(estimate({ unitGoodsFen: 1300, estCargoTyiyn: 3750 }, 10, 12.5, 32000)).toEqual({ costTyiyn: 200000, totalTyiyn: 320000, profitTyiyn: 120000 })
  expect(estimate({ unitGoodsFen: 1300, estCargoTyiyn: null }, 10, 12.5, 32000).profitTyiyn).toBe(157500)
})
test('калькулятор: цена за штуку для желаемой прибыли', () => {
  const base = { name: '', qty: '10', price: '12,50', domestic: '5', rate: '12,5', weight: '100', cargoKg: '375', mode: 'sum' as const, target: '1200' }
  expect(quote(base).result).toEqual({ unitPriceTyiyn: 32000, unitGoodsFen: 1300, estCargoTyiyn: 3750, weightG: 100, qty: 10, rate: 12.5, costTyiyn: 200000, totalTyiyn: 320000, profitTyiyn: 120000 })
  // Вверх до 10 сом: прибыль не меньше желаемой.
  expect(quote({ ...base, mode: 'percent', target: '33' }).result).toMatchObject({ unitPriceTyiyn: 27000, profitTyiyn: 70000 })
  expect(quote({ ...base, cargoKg: '' }).result).toMatchObject({ estCargoTyiyn: null, costTyiyn: 162500 })
  expect(quote({ ...base, qty: '0', price: '', rate: 'x', target: '' })).toMatchObject({ result: null, errors: { qty: expect.any(String), price: expect.any(String), rate: expect.any(String), target: expect.any(String) } })
})
test('новый заказ сохраняется со всеми данными, «Купил» и правка их не теряют', async () => {
  const source = await buy('Айгуль', { weight: '100', estCargo: '37,50', estDays: '18' })
  const before = (await loadData()).items.find((item) => item.id === source)
  const form = { ...repeatForm(await draftOf(source)), client: 'Нурбек', qty: '10', price: '320' }
  expect(readRepeat({ ...form, client: '', price: '0' }).row).toBeNull()
  const row = readRepeat(form).row!
  await savePlan(row)
  await savePlan(row) // повтор после обрыва связи
  let data = await loadData()
  expect(data.items.find((item) => item.id === source)).toEqual(before)
  const views = orderViews(data).filter((view) => view.client.name === 'Нурбек')
  expect(views).toHaveLength(1)
  expect(views[0]).toMatchObject({ order: { stage: 'planned' }, payments: [], money: { totalTyiyn: 320000 }, debtTyiyn: 0 })
  const kept = { name_zh: '兔子', platform: 'pinduoduo', seller: 'Лавка', unit_price_fen: 1250, weight_g: 100, est_cargo_tyiyn: 3750, est_days: 18, copied_from: source, photo_path: 'p.jpg' }
  expect(views[0].items[0]).toMatchObject({ ...kept, qty: 10, purchase_id: null, parcel_id: null, note: null, wish: null })
  // Правка в «Планирую» не присылает эти поля, но и не стирает их.
  await savePlan(readPlan({ ...planForm('client', 'Нурбек', views[0].items[0]), qty: '11' }).row!, form.id)
  data = await loadData()
  const item = data.items.find((one) => one.id === form.id)!
  expect(item).toMatchObject({ ...kept, qty: 11 })
  expect(formFromPlan(item, data, '2026-12-28')).toMatchObject({ seller: 'Лавка', orderNo: '', tracks: '', goods: [{ price: '12,50', weight: '100', cargoKg: '375', estCargo: '', parts: [{ client: 'Нурбек', value: '320' }] }] })
})
