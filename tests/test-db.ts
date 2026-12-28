import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'

// Временная база Postgres в памяти. Настоящий Supabase здесь не вызывается.
export const OWNER = '00000000-0000-4000-8000-000000000001'
export const STRANGER = '00000000-0000-4000-8000-000000000002'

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
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`
export async function freshDb(users: string[] = [OWNER]) {
  const db = new PGlite()
  await db.exec(supabaseStub)
  for (const id of users) await db.query('insert into auth.users values ($1)', [id])
  return db
}
export async function migrate(db: PGlite) {
  const dir = 'supabase/migrations'
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(`${dir}/${file}`, 'utf8'))
}

type Reply = { status: number; json: unknown }
/** Маленькая замена REST-сервера Supabase: только то, чем пользуется приложение. Все запросы идут от владельца. */
export async function rest(db: PGlite, method: string, url: URL, body: Record<string, unknown> | null): Promise<Reply> {
  const path = url.pathname.replace(/^.*\/rest\/v1\//, '')
  const values: unknown[] = []
  const param = (value: unknown) => `$${values.push(value)}`
  const filters = [...url.searchParams].filter(([, v]) => v.startsWith('eq.')).map(([k, v]) => `${k} = ${param(v.slice(3))}`)
  const where = filters.length ? ` where ${filters.join(' and ')}` : ''
  let sql: string
  if (path.startsWith('rpc/')) {
    sql = `select to_json(public.${path.slice(4)}(${Object.entries(body ?? {}).map(([k, v]) => `${k} => ${param(v)}`).join(', ')})) as r`
  } else if (method === 'GET') {
    const [limit, offset] = [Number(url.searchParams.get('limit') ?? 1000), Number(url.searchParams.get('offset') ?? 0)]
    sql = `select coalesce(json_agg(t), '[]') as r from (select * from public.${path}${where} order by id limit ${limit} offset ${offset}) t`
  } else if (method === 'DELETE') {
    sql = `delete from public.${path}${where}`
  } else {
    const keys = Object.keys(body ?? {}).join(', ')
    const row = `select ${keys} from jsonb_populate_record(null::public.${path}, ${param(body)})`
    sql = method === 'POST' ? `insert into public.${path} (${keys}) ${row}` : `update public.${path} set (${keys}) = (${row})${where}`
  }
  try {
    return await db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated; set local request.jwt.claim.sub = '${OWNER}'`)
      const { rows } = await tx.query<{ r: unknown }>(sql, values)
      return { status: rows.length ? 200 : 204, json: rows[0]?.r ?? null }
    })
  } catch (error) {
    const { code, message } = error as { code: string; message: string }
    return { status: code === '23505' ? 409 : 400, json: { code, message, details: null, hint: null } }
  }
}
