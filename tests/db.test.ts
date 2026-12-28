import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, afterEach, describe, expect, test } from 'vitest'

// Временная база Postgres в памяти. Настоящий Supabase здесь не вызывается.
const OWNER = '00000000-0000-4000-8000-000000000001'
const STRANGER = '00000000-0000-4000-8000-000000000002'
const TABLES = ['clients', 'orders', 'purchases', 'items', 'parcels', 'payments', 'expenses', 'shots', 'settings']
const migration = readFileSync('supabase/migrations/001_init.sql', 'utf8')

// То, что в Supabase уже есть. Права по умолчанию нарочно широкие: миграция должна закрыть доступ сама.
const supabaseStub = `
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant all on storage.objects to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`
async function freshDb(users: string[]) {
  const db = new PGlite()
  await db.exec(supabaseStub)
  for (const id of users) await db.query('insert into auth.users values ($1)', [id])
  return db
}

let db: PGlite
beforeAll(async () => {
  db = await freshDb([OWNER])
  await db.exec(migration)
}, 30_000)
beforeEach(async () => { await db.exec('begin') })
afterEach(async () => { await db.exec('rollback') })

const as = async (role: 'anon' | 'authenticated', uid = '') => {
  await db.exec(`set local role ${role}; set local request.jwt.claim.sub = '${uid}'`)
}
const asOwner = () => as('authenticated', OWNER)
/** Добавляет строку и возвращает id. */
async function add(table: string, row: Record<string, unknown>): Promise<string> {
  const keys = Object.keys(row)
  const result = await db.query<{ id: string }>(
    `insert into ${table} (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(row),
  )
  return result.rows[0].id
}
/** Запрос должен быть отклонён. Точка возврата не даёт ошибке испортить остальной тест. */
async function rejects(action: () => Promise<unknown>, message: RegExp) {
  await db.exec('savepoint attempt')
  await expect(action()).rejects.toThrow(message)
  await db.exec('rollback to savepoint attempt')
}
const purchase = { platform: 'pinduoduo', order_no: '00123', rate: 12.5 }

describe('доступ', () => {
  test('все таблицы на месте и защищены', async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'")
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort())
    expect(rows.every((r) => r.relrowsecurity)).toBe(true)
  })
  test.each(TABLES)('%s: без входа не прочитать и не изменить', async (table) => {
    await as('anon')
    for (const sql of [`select * from ${table}`, `insert into ${table} default values`, `delete from ${table}`]) {
      await rejects(() => db.query(sql), /permission denied/)
    }
  })
  test('запись о владельце закрыта от всех', async () => {
    expect((await db.query("select relrowsecurity from pg_class where oid = 'private.owner'::regclass")).rows).toEqual([{ relrowsecurity: true }])
    await asOwner()
    await rejects(() => db.query('select * from private.owner'), /permission denied/)
  })
  test('чужой вошедший пользователь ничего не видит и не пишет', async () => {
    await add('clients', { name: 'Айгуль' })
    await as('authenticated', STRANGER)
    for (const table of TABLES) expect((await db.query(`select * from ${table}`)).rows, table).toEqual([])
    await rejects(() => add('clients', { name: 'Чужой' }), /row-level security/)
    expect((await db.query('update settings set rate = 1')).affectedRows).toBe(0)
  })
  test('хранилище снимков закрытое и доступно только владельцу', async () => {
    const { rows } = await db.query("select public, file_size_limit::int as size, allowed_mime_types from storage.buckets where id = 'shots'")
    expect(rows).toEqual([{ public: false, size: 10485760, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] }])
    await db.query("insert into storage.objects (bucket_id, name) values ('shots', 'a.jpg'), ('other', 'b.jpg')")
    const names = async () => (await db.query<{ name: string }>('select name from storage.objects')).rows.map((r) => r.name)
    await asOwner()
    expect(await names()).toEqual(['a.jpg'])
    await as('authenticated', STRANGER)
    expect(await names()).toEqual([])
    await as('anon')
    expect(await names()).toEqual([])
  })
  test('миграция не ставится, если пользователей не ровно один', async () => {
    const other = await freshDb([OWNER, STRANGER])
    await expect(other.exec(migration)).rejects.toThrow(/ровно один пользователь/)
    await other.exec('rollback')
    expect((await other.query("select 1 from pg_tables where schemaname = 'public'")).rows).toEqual([])
    await other.close()
  }, 30_000)
})

describe('правила данных (под владельцем)', () => {
  beforeEach(asOwner)

  test('полный путь заказа сохраняется', async () => {
    const client_id = await add('clients', { name: 'Айгуль' })
    const order_id = await add('orders', { client_id, stage: 'bought' })
    const purchase_id = await add('purchases', { ...purchase, track_numbers: ['YT1'] })
    const parcel_id = await add('parcels', { track_numbers: ['YT1'], weight_g: 1800, cargo_tyiyn: 45000 })
    await add('items', { name_ru: 'Ночник', order_id, purchase_id, parcel_id, qty: 12, unit_price_fen: 1250, weight_g: 150, pricing_mode: 'per_unit', pricing_value: 30000 })
    await add('payments', { order_id, amount_tyiyn: 200000, paid_on: '2026-12-18' })
    await add('expenses', { order_id, category: 'taxi', amount_tyiyn: 10000, spent_on: '2026-12-20' })
    await add('shots', { path: 'a.jpg', purchase_id })
    expect((await db.query('select order_no, rate::float8 as rate from purchases')).rows).toEqual([{ order_no: '00123', rate: 12.5 }])
  })
  test('своя планируемая вещь с одним названием сохраняется', async () => {
    await add('items', { name_ru: 'Органайзер' })
    expect((await db.query('select qty, order_id, purchase_id, unit_price_fen from items')).rows)
      .toEqual([{ qty: 1, order_id: null, purchase_id: null, unit_price_fen: null }])
    await rejects(() => add('items', { name_ru: '  ' }), /items_name/)
  })
  test('купленная вещь без цены отклоняется', async () => {
    const purchase_id = await add('purchases', purchase)
    await rejects(() => add('items', { name_ru: 'Ночник', purchase_id }), /items_bought_has_price/)
  })
  test('дубль номера заказа отклоняется, без номера можно', async () => {
    await add('purchases', purchase)
    await rejects(() => add('purchases', purchase), /purchases_platform_order_no/)
    await add('purchases', { ...purchase, platform: '1688' })
    await add('purchases', { platform: 'other', rate: 12 })
    await add('purchases', { platform: 'other', rate: 12 })
  })
  test('неверные числа отклоняются', async () => {
    const client_id = await add('clients', { name: 'Айгуль' })
    const order_id = await add('orders', { client_id })
    await rejects(() => add('items', { name_ru: 'А', qty: 0 }), /check/)
    await rejects(() => add('purchases', { platform: 'other', rate: 0 }), /check/)
    await rejects(() => add('payments', { order_id, amount_tyiyn: 0, paid_on: '2026-12-18' }), /check/)
    await rejects(() => add('expenses', { category: 'taxi', amount_tyiyn: -5, spent_on: '2026-12-18' }), /check/)
    await rejects(() => add('parcels', { sent_on: '2026-12-10', arrived_on: '2026-12-01' }), /check/)
  })
  test('цена клиенту: способ и число только вместе', async () => {
    await rejects(() => add('items', { name_ru: 'А', pricing_mode: 'fee' }), /items_pricing/)
    await rejects(() => add('items', { name_ru: 'А', pricing_value: 5 }), /items_pricing/)
    await rejects(() => add('items', { name_ru: 'А', pricing_mode: 'percent', pricing_value: 20 }), /items_pricing/)
    await add('items', { name_ru: 'А', pricing_mode: 'percent', pricing_value: 12.5, percent_with_cargo: true })
  })
  test('дата выдачи есть только у выданного заказа', async () => {
    const client_id = await add('clients', { name: 'Айгуль' })
    await rejects(() => add('orders', { client_id, stage: 'given' }), /orders_given_on/)
    await rejects(() => add('orders', { client_id, stage: 'ready', given_on: '2026-12-18' }), /orders_given_on/)
    await add('orders', { client_id, stage: 'given', given_on: '2026-12-18' })
  })
  test('клиента с заказами удалить нельзя, без заказов можно', async () => {
    const busy = await add('clients', { name: 'Айгуль' })
    const free = await add('clients', { name: 'Нурбек' })
    await add('orders', { client_id: busy })
    await rejects(() => db.query('delete from clients where id = $1', [busy]), /foreign key/)
    expect((await db.query('delete from clients where id = $1', [free])).affectedRows).toBe(1)
  })
  test('настройки: ровно одна строка', async () => {
    expect((await db.query('select rate, delay_days from settings')).rows).toEqual([{ rate: null, delay_days: 20 }])
    await rejects(() => db.query('insert into settings (id) values (true)'), /duplicate key/)
    await rejects(() => db.query('insert into settings (id) values (false)'), /check/)
  })
})

test('types.ts совпадает с таблицами', async () => {
  const source = readFileSync('src/lib/db/types.ts', 'utf8')
  const { rows } = await db.query<{ table_name: string; column_name: string; is_nullable: string }>(
    "select table_name, column_name, is_nullable from information_schema.columns where table_schema = 'public'")
  for (const table of TABLES) {
    const body = new RegExp(`\\n  ${table}: \\{\\n([\\s\\S]*?)\\n  \\}`).exec(source)?.[1] ?? ''
    const inTypes = [...body.matchAll(/^ {4}(\w+): (.+)$/gm)].map((m) => `${m[1]}${m[2].endsWith('| null') ? '?' : ''}`)
    const inDb = rows.filter((r) => r.table_name === table).map((r) => `${r.column_name}${r.is_nullable === 'YES' ? '?' : ''}`)
    expect(inTypes.sort(), table).toEqual(inDb.sort())
  }
})
