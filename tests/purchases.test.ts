import type { PGlite } from '@electric-sql/pglite'
import { createClient } from '@supabase/supabase-js'
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { monthSummary } from '../src/lib/crm'
import { loadData } from '../src/lib/db/data'
import { changes, deletePlan, deletePurchase, mergeInto, purchaseInput, savePlan, savePurchase, saveSettings, updatePurchase, type PurchaseInput } from '../src/lib/db/purchases'
import { isMine, itemCosts, ordersMoney } from '../src/lib/db/views'
import { emptyForm, formFromInput, formFromPlan, readForm, type Form } from '../src/lib/purchase-form'
import { freshDb, migrate, rest } from './test-db'

let db: PGlite
// Настоящий клиент Supabase, но вместо сервера временная база.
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

/** Пример из плана: 12 шт по ¥12,50, доставка ¥6, курс 12,5. */
function sample(edit: (form: Form) => void = () => {}): PurchaseInput {
  const form = emptyForm(12.5, 'mine', '2026-12-28')
  Object.assign(form, { platform: 'pinduoduo', orderNo: '00123', domestic: '6' })
  Object.assign(form.goods[0], { nameRu: 'Ночник-кролик', price: '12,50' })
  form.goods[0].parts[0].qty = '12'
  edit(form)
  const read = readForm(form)
  if (!read.input) throw new Error(JSON.stringify(read.errors))
  return read.input
}
const id = (result: { id: string } | { duplicateId: string }) => {
  if (!('id' in result)) throw new Error('дубль')
  return result.id
}

describe('курс', () => {
  test('первый введённый курс запоминается, следующая покупка берёт его из настроек', async () => {
    await savePurchase(sample())
    const { settings } = await loadData()
    expect(settings.rate).toBe(12.5)
    expect(emptyForm(settings.rate, 'mine', '2026-12-28').rate).toBe('12,5')
  })
  test('смена курса не меняет старую себестоимость', async () => {
    await savePurchase(sample())
    const before = [...itemCosts(await loadData()).values()]
    expect(before[0].goodsTyiyn).toBe(195000)
    await saveSettings({ rate: 14, delay_days: 25 })
    const data = await loadData()
    expect(data.settings).toMatchObject({ rate: 14, delay_days: 25 })
    expect([...itemCosts(data).values()]).toEqual(before)
  })
})

describe('покупка', () => {
  test('читается обратно такой же', async () => {
    const input = sample((f) => {
      f.tracks = 'YT1, YT2'
      Object.assign(f.goods[0], { weight: '150', estCargo: '37,50', variant: 'Белый, USB', url: 'Смотри https://a.cn/1?x=2 тут' })
    })
    expect(input.goods[0].url).toBe('https://a.cn/1?x=2')
    const purchaseId = id(await savePurchase(input))
    const back = purchaseInput(await loadData(), purchaseId)
    expect(changes(input, back)).toEqual([])
    expect(back.tracks).toEqual(['YT1', 'YT2'])
    const again = readForm(formFromInput(back))
    expect(again.input).toEqual(back)
  })
  test('ожидаемое карго даёт примерную себестоимость: 1 950 + 450 = 2 400', async () => {
    await savePurchase(sample((f) => { f.goods[0].estCargo = '37,50' }))
    expect([...itemCosts(await loadData()).values()][0]).toMatchObject({ goodsTyiyn: 195000, cargoTyiyn: 45000, state: 'approx' })
  })
  test('карго посылки делится по весу и становится точным', async () => {
    await savePurchase(sample((f) => { f.goods[0].weight = '150' }))
    await db.exec("insert into parcels (id, cargo_tyiyn, arrived_on) values ('00000000-0000-4000-8000-0000000000aa', 45000, '2027-01-15'); update items set parcel_id = '00000000-0000-4000-8000-0000000000aa'")
    expect([...itemCosts(await loadData()).values()][0]).toMatchObject({ cargoTyiyn: 45000, state: 'exact', days: 18, daysExact: true })
  })
  test('повторный номер даёт duplicateId и ничего не добавляет', async () => {
    const first = id(await savePurchase(sample()))
    expect(await savePurchase(sample((f) => { f.goods[0].nameRu = 'Другое' }))).toEqual({ duplicateId: first })
    const data = await loadData()
    expect([data.purchases.length, data.items.length]).toEqual([1, 1])
  })
  test('повтор после обрыва связи не создаёт вторую покупку', async () => {
    const newId = '00000000-0000-4000-8000-0000000000bb'
    const input = sample((f) => { f.orderNo = '' })
    expect(await savePurchase(input, newId)).toEqual({ id: newId })
    expect(await savePurchase(input, newId)).toEqual({ id: newId })
    expect((await loadData()).items.length).toBe(1)
    await savePlan({ id: newId, name_ru: 'Плед' })
    await savePlan({ id: newId, name_ru: 'Плед' })
    expect((await loadData()).items.length).toBe(2)
  })
  test('дубль: показываются изменения, обновление не плодит записи', async () => {
    const first = id(await savePurchase(sample()))
    const old = purchaseInput(await loadData(), first)
    const merged = mergeInto(old, sample((f) => { f.goods[0].price = '13'; f.tracks = 'YT9' }))
    expect(changes(old, merged)).toEqual([
      { label: 'Трек-номера', from: 'не указано', to: 'YT9' },
      { label: 'Ночник-кролик: цена', from: '¥12,50', to: '¥13' },
    ])
    expect(await updatePurchase(first, merged)).toEqual({ id: first })
    const data = await loadData()
    expect(data.items.map((i) => i.unit_price_fen)).toEqual([1300])
    expect(data.purchases[0].track_numbers).toEqual(['YT9'])
  })
  test('ошибка в одной строке: не сохраняется ничего', async () => {
    const input = sample((f) => { f.goods[0].parts[0].owner = 'client'; f.goods[0].parts[0].client = 'Айгуль'; f.goods[0].parts[0].value = '300' })
    input.goods.push({ ...input.goods[0], nameRu: null, nameZh: null })
    await expect(savePurchase(input)).rejects.toThrow()
    const data = await loadData()
    expect([data.purchases, data.items, data.clients, data.orders].map((rows) => rows.length)).toEqual([0, 0, 0, 0])
  })
  test('удаляется только покупка без товаров клиента', async () => {
    const own = id(await savePurchase(sample()))
    await deletePurchase(own)
    expect((await loadData()).items).toEqual([])
    const client = id(await savePurchase(sample((f) => { Object.assign(f.goods[0].parts[0], { owner: 'client', client: 'Айгуль', value: '300' }) })))
    await expect(deletePurchase(client)).rejects.toThrow(/товар клиента/)
  })
})

describe('своё и клиентское', () => {
  const split = () => sample((f) => {
    f.goods[0].estCargo = '37,50'
    const mine = f.goods[0].parts[0]
    mine.qty = '4'
    f.goods[0].parts.push({ ...mine, key: 'b', qty: '8', owner: 'client', client: ' айгуль ', value: '300', prepaid: '2 000' })
  })
  test('партия делится на своё и заказ клиента', async () => {
    await db.exec("insert into clients (name) values ('Айгуль')")
    const purchaseId = id(await savePurchase(split()))
    const data = await loadData()
    expect(data.clients.length).toBe(1)
    expect(data.orders).toMatchObject([{ stage: 'bought', client_id: data.clients[0].id }])
    expect(data.items.filter(isMine).map((i) => i.qty)).toEqual([4])
    expect(ordersMoney(data).get(data.orders[0].id)).toMatchObject({ totalTyiyn: 240000, goodsTyiyn: 130000, cargoTyiyn: null, estCargoTyiyn: 30000, paidTyiyn: 200000 })
    // Правка не создаёт второй заказ и вторую предоплату
    const back = purchaseInput(data, purchaseId)
    expect(back.goods.length).toBe(1)
    await updatePurchase(purchaseId, back)
    const after = await loadData()
    expect([after.orders.length, after.payments.length, after.items.length]).toEqual([1, 1, 2])
  })
  test('два товара одному клиенту в одной покупке: один заказ', async () => {
    await savePurchase(sample((f) => {
      Object.assign(f.goods[0].parts[0], { owner: 'client', client: 'Айгуль', value: '300' })
      f.goods.push({ ...structuredClone(f.goods[0]), key: 'g2', nameRu: 'Плед' })
    }))
    const data = await loadData()
    expect([data.items.length, data.orders.length, data.clients.length]).toEqual([2, 1, 1])
  })
  test('своя покупка не меняет итог месяца', async () => {
    const month = async () => {
      const data = await loadData()
      return monthSummary([...ordersMoney(data).values()], [], '2026-12')
    }
    await savePurchase(sample((f) => { Object.assign(f.goods[0].parts[0], { owner: 'client', client: 'Айгуль', value: '300' }) }))
    await db.exec("update orders set stage = 'given', given_on = '2026-12-28'")
    const before = await month()
    expect(before).toMatchObject({ revenue: 360000, goodsAndCargo: 195000 })
    await savePurchase(sample((f) => { f.orderNo = '00124' }))
    expect(await month()).toEqual(before)
  })
  test('товар клиента нельзя убрать или забрать себе правкой', async () => {
    const purchaseId = id(await savePurchase(split()))
    const input = purchaseInput(await loadData(), purchaseId)
    const part = input.goods[0].parts.find((p) => p.client)!
    await expect(updatePurchase(purchaseId, { ...input, goods: [{ ...input.goods[0], parts: input.goods[0].parts.filter((p) => p !== part) }] })).rejects.toThrow()
    part.client = null
    await expect(updatePurchase(purchaseId, input)).rejects.toThrow()
  })
})

describe('планирую', () => {
  const plan = {
    name_ru: 'Органайзер', wish: 'С перегородками', params: { Вариант: 'Белый' }, qty: 2, url: 'https://a.cn/2', photo_path: 'p.jpg',
    budget_tyiyn: 80000, needed_by: '2027-01-20', note: 'Для кухни',
  }
  test('«Купил» переносит все поля, после сохранения запись одна', async () => {
    await savePlan(plan)
    const [item] = (await loadData()).items
    const form = formFromPlan(item, await loadData(), '2026-12-28')
    expect(form.goods[0]).toMatchObject({ nameRu: 'Органайзер', variant: 'Белый', url: 'https://a.cn/2', photoPath: 'p.jpg', note: 'Для кухни', wish: 'С перегородками' })
    expect(form.goods[0].parts[0]).toMatchObject({ itemId: item.id, qty: '2', owner: 'mine' })
    // Форму закрыли без сохранения: запись осталась
    expect((await loadData()).items).toEqual([item])

    form.goods[0].price = '20'
    form.rate = '12,5'
    await savePurchase(readForm(form).input!)
    const data = await loadData()
    expect(data.items.length).toBe(1)
    expect(data.items[0]).toMatchObject({ id: item.id, ...plan, unit_price_fen: 2000, purchase_id: data.purchases[0].id })
  })
  const counts = async () => {
    const data = await loadData()
    return { items: data.items.length, orders: data.orders.length, clients: data.clients.length }
  }
  test('пожелание клиента: заказ «Планируется», в «Моё» и в деньгах его нет', async () => {
    await savePlan({ ...plan, client_name: ' Айгуль ' })
    const data = await loadData()
    expect(data.clients).toMatchObject([{ name: 'Айгуль' }])
    expect(data.orders).toMatchObject([{ stage: 'planned', given_on: null }])
    expect(data.items.filter(isMine)).toEqual([])
    expect(ordersMoney(data).get(data.orders[0].id)).toMatchObject({ totalTyiyn: 0, goodsTyiyn: 0 })
    // Второе пожелание того же клиента: клиент один, заказа два
    await savePlan({ name_ru: 'Плед', client_name: 'айгуль' })
    expect(await counts()).toEqual({ items: 2, orders: 2, clients: 1 })
  })
  test('«Купил» для клиента: тот же заказ становится «Выкуплен», предоплата записана один раз', async () => {
    await savePlan({ ...plan, client_name: 'Айгуль' })
    const before = await loadData()
    const form = formFromPlan(before.items[0], before, '2026-12-28')
    expect(form.goods[0].parts[0]).toMatchObject({ owner: 'client', client: 'Айгуль', locked: true })
    form.goods[0].price = '20'
    form.rate = '12,5'
    Object.assign(form.goods[0].parts[0], { value: '400', prepaid: '500' })
    const purchaseId = id(await savePurchase(readForm(form).input!))
    await updatePurchase(purchaseId, purchaseInput(await loadData(), purchaseId))
    const after = await loadData()
    expect(after.orders).toMatchObject([{ id: before.orders[0].id, stage: 'bought' }])
    expect(after.payments.map((p) => p.amount_tyiyn)).toEqual([50000])
    expect(after.items).toMatchObject([{ id: before.items[0].id, wish: 'С перегородками' }])
  })
  test('запись передаётся от себя клиенту, другому клиенту и обратно, пустых заказов не остаётся', async () => {
    await savePlan(plan)
    const itemId = (await loadData()).items[0].id
    await savePlan({ ...plan, client_name: 'Айгуль' }, itemId)
    const orderId = (await loadData()).orders[0].id
    await savePlan({ ...plan, wish: 'Другое', client_name: 'Айгуль' }, itemId)
    expect((await loadData()).orders[0].id).toBe(orderId)
    await savePlan({ ...plan, client_name: 'Нурбек' }, itemId)
    expect(await counts()).toEqual({ items: 1, orders: 1, clients: 2 })
    await savePlan(plan, itemId)
    expect(await counts()).toEqual({ items: 1, orders: 0, clients: 2 })
  })
  test('удаление пожелания убирает и его пустой заказ, но не трогает оплаченный и купленное', async () => {
    await savePlan({ ...plan, client_name: 'Айгуль' })
    await deletePlan((await loadData()).items[0].id)
    expect(await counts()).toEqual({ items: 0, orders: 0, clients: 1 })
    await savePlan({ ...plan, client_name: 'Айгуль' })
    const { items, orders } = await loadData()
    await db.query("insert into payments (order_id, amount_tyiyn, paid_on) values ($1, 100, '2026-12-28')", [orders[0].id])
    await expect(deletePlan(items[0].id)).rejects.toThrow(/оплата/)
    await expect(savePlan(plan, items[0].id)).rejects.toThrow(/оплата/)
    await savePurchase(sample())
    const bought = (await loadData()).items.find((i) => i.purchase_id)!
    await expect(deletePlan(bought.id)).rejects.toThrow()
    await expect(savePlan(plan, bought.id)).rejects.toThrow()
  })
  test('правка записи не создаёт новую', async () => {
    await savePlan(plan)
    const [item] = (await loadData()).items
    await savePlan({ ...plan, wish: 'Другое' }, item.id)
    expect((await loadData()).items).toMatchObject([{ id: item.id, wish: 'Другое' }])
  })
})

test('читаются все записи, даже если их больше тысячи', async () => {
  await db.exec("insert into items (name_ru) select 'Вещь ' || n from generate_series(1, 1005) n")
  expect(new Set((await loadData()).items.map((i) => i.id)).size).toBe(1005)
})
