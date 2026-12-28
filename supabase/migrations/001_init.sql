-- Мини-CRM байера: таблицы и правила доступа.
-- Деньги: целые числа, юани в фэнях (_fen), сомы в тыйынах (_tyiyn). Курс: сомов за 1 ¥.
-- Всё выполняется целиком или не выполняется совсем.
begin;

-- ───── Владелец ─────
-- Схема private не видна через API. Владелец: единственный пользователь проекта.
create schema private;

create table private.owner (
  only_row boolean primary key default true check (only_row),
  user_id uuid not null references auth.users (id)
);
-- Без правил: напрямую не читает никто, только функция is_owner().
alter table private.owner enable row level security;

do $$
begin
  if (select count(*) from auth.users) <> 1 then
    raise exception 'Нужен ровно один пользователь, сейчас: %', (select count(*) from auth.users);
  end if;
  insert into private.owner (user_id) select id from auth.users;
end $$;

create function private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.owner where user_id = auth.uid()) $$;

revoke all on schema private from public;
revoke all on private.owner from public;
revoke all on function private.is_owner() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_owner() to authenticated;

-- ───── Таблицы ─────
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (btrim(name) <> ''),
  contact text,
  note text
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  client_id uuid not null references public.clients (id) on delete restrict,
  stage text not null default 'planned'
    check (stage in ('planned', 'advance', 'bought', 'transit', 'ready', 'given', 'cancelled')),
  created_on date not null default (now() at time zone 'Asia/Bishkek')::date,
  given_on date,
  quote_rate numeric(10, 4) check (quote_rate > 0),
  note text,
  -- По дате выдачи считается прибыль месяца, поэтому она есть только у выданных.
  constraint orders_given_on check ((stage = 'given') = (given_on is not null))
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  platform text not null check (platform in ('1688', 'alibaba', 'pinduoduo', 'other')),
  order_no text check (btrim(order_no) <> ''),
  ordered_on date,
  seller text,
  url text,
  domestic_fen bigint not null default 0 check (domestic_fen >= 0),
  discount_fen bigint not null default 0 check (discount_fen >= 0),
  total_fen bigint check (total_fen >= 0),
  rate numeric(10, 4) not null check (rate > 0),
  track_numbers text[] not null default '{}'
);
create unique index purchases_platform_order_no on public.purchases (platform, order_no) where order_no is not null;

-- Одна запись: одна оплата карго.
create table public.parcels (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  track_numbers text[] not null default '{}',
  weight_g integer check (weight_g > 0),
  cargo_tyiyn bigint check (cargo_tyiyn >= 0),
  sent_on date,
  arrived_on date,
  constraint parcels_dates check (arrived_on >= sent_on)
);

-- order_id пуст: «Моё». purchase_id пуст: ещё не куплено.
create table public.items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  purchase_id uuid references public.purchases (id) on delete restrict,
  order_id uuid references public.orders (id) on delete restrict,
  parcel_id uuid references public.parcels (id) on delete set null,
  copied_from uuid references public.items (id) on delete set null,
  name_ru text,
  name_zh text,
  params jsonb not null default '{}',
  platform text check (platform in ('1688', 'alibaba', 'pinduoduo', 'other')),
  seller text,
  url text,
  qty integer not null default 1 check (qty > 0),
  unit_price_fen bigint check (unit_price_fen >= 0),
  weight_g integer check (weight_g > 0),
  est_cargo_tyiyn bigint check (est_cargo_tyiyn >= 0),
  est_days integer check (est_days >= 0),
  wish text,
  budget_tyiyn bigint check (budget_tyiyn >= 0),
  needed_by date,
  pricing_mode text check (pricing_mode in ('per_unit', 'percent', 'fee')),
  pricing_value numeric(14, 2) check (pricing_value >= 0),
  percent_with_cargo boolean,
  photo_path text,
  note text,
  constraint items_name check (btrim(coalesce(name_ru, '')) <> '' or btrim(coalesce(name_zh, '')) <> ''),
  constraint items_bought_has_price check (purchase_id is null or unit_price_fen is not null),
  constraint items_pricing check (
    (pricing_mode is null) = (pricing_value is null)
    and (pricing_mode is not distinct from 'percent') = (percent_with_cargo is not null)
  )
);
comment on column public.items.weight_g is 'Вес одной штуки, граммы';
comment on column public.items.est_cargo_tyiyn is 'Ожидаемое карго за одну штуку';
comment on column public.items.pricing_value is 'per_unit и fee: тыйыны, percent: проценты';

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  order_id uuid not null references public.orders (id) on delete restrict,
  amount_tyiyn bigint not null check (amount_tyiyn > 0),
  kind text not null default 'payment' check (kind in ('payment', 'refund')),
  paid_on date not null,
  comment text
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  order_id uuid references public.orders (id) on delete restrict,
  -- упаковка, такси, комиссия за перевод, брак и отказы, другое
  category text not null check (category in ('packaging', 'taxi', 'transfer_fee', 'defects', 'other')),
  amount_tyiyn bigint not null check (amount_tyiyn > 0),
  spent_on date not null,
  comment text
);

create table public.shots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  path text not null unique check (btrim(path) <> ''),
  purchase_id uuid references public.purchases (id) on delete set null,
  parcel_id uuid references public.parcels (id) on delete set null
);

create table public.settings (
  id boolean primary key default true check (id),
  rate numeric(10, 4) check (rate > 0),
  delay_days integer not null default 20 check (delay_days > 0)
);
insert into public.settings (id) values (true);

create index on public.orders (client_id);
create index on public.items (purchase_id);
create index on public.items (order_id);
create index on public.items (parcel_id);
create index on public.items (copied_from);
create index on public.payments (order_id);
create index on public.expenses (order_id);
create index on public.shots (purchase_id);
create index on public.shots (parcel_id);

-- ───── Доступ: только владелец ─────
do $$
declare
  t text;
begin
  foreach t in array array['clients', 'orders', 'purchases', 'items', 'parcels', 'payments', 'expenses', 'shots', 'settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy owner_only on public.%I for all to authenticated using ((select private.is_owner())) with check ((select private.is_owner()))', t);
  end loop;
end $$;

-- ───── Закрытое хранилище снимков: до 10 МБ, JPEG, PNG, WebP ─────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shots', 'shots', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']);

create policy shots_owner_only on storage.objects for all to authenticated
  using (bucket_id = 'shots' and (select private.is_owner()))
  with check (bucket_id = 'shots' and (select private.is_owner()));

commit;
