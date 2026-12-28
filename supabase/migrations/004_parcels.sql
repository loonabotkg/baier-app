-- Посылки: сохранение, привязка товаров и смена этапа заказа.
begin;

-- Когда узнали сумму карго. Если позже выдачи, прибыль помечается «уточнено».
alter table public.parcels add column cargo_on date;

-- Двигает заказы посылки только вперёд: отправлена → «В пути», пришло всё из заказа → «Готов к выдаче».
create function public.move_parcel_orders(p_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v public.parcels;
begin
  select * into v from public.parcels where id = p_id;
  if v.arrived_on is not null then
    update public.orders o set stage = 'ready'
    where o.stage in ('advance', 'bought', 'transit')
      and exists (select 1 from public.items i where i.order_id = o.id and i.parcel_id = p_id)
      and not exists (
        select 1 from public.items i left join public.parcels q on q.id = i.parcel_id
        where i.order_id = o.id and q.arrived_on is null
      );
  end if;
  if v.sent_on is not null or v.arrived_on is not null then
    update public.orders o set stage = 'transit'
    where o.stage in ('advance', 'bought') and exists (select 1 from public.items i where i.order_id = o.id and i.parcel_id = p_id);
  end if;
end $$;

-- Добавляет товары в посылку. Некупленные и уже лежащие в другой посылке не принимаются.
create function public.attach_items(p_parcel uuid, p_items uuid[]) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(p_items) as wanted (id) left join public.items i on i.id = wanted.id
    where i.purchase_id is null or i.parcel_id <> p_parcel
  ) then
    raise exception 'Товар не куплен или уже в другой посылке';
  end if;
  update public.items set parcel_id = p_parcel where id = any (p_items);
  perform public.move_parcel_orders(p_parcel);
end $$;

-- p: поля посылки, p_items: полный список её товаров. p_id пуст: новая посылка.
create function public.save_parcel(p jsonb, p_id uuid default null, p_items uuid[] default '{}') returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v public.parcels := jsonb_populate_record(null::public.parcels, p);
  v_id uuid := p_id;
  v_old public.parcels;
  v_today date := (now() at time zone 'Asia/Bishkek')::date;
begin
  if v_id is null then
    insert into public.parcels (id, track_numbers, weight_g, cargo_tyiyn, cargo_on, sent_on, arrived_on)
    values (coalesce(v.id, gen_random_uuid()), coalesce(v.track_numbers, '{}'), v.weight_g, v.cargo_tyiyn,
      case when v.cargo_tyiyn is not null then v_today end, v.sent_on, v.arrived_on)
    returning id into v_id;
  else
    select * into v_old from public.parcels where id = v_id for update;
    if not found then raise exception 'Посылка не найдена'; end if;
    update public.parcels set
      track_numbers = coalesce(v.track_numbers, '{}'), weight_g = v.weight_g, cargo_tyiyn = v.cargo_tyiyn, sent_on = v.sent_on, arrived_on = v.arrived_on,
      cargo_on = case when v.cargo_tyiyn is null then null when v.cargo_tyiyn is distinct from v_old.cargo_tyiyn then v_today else v_old.cargo_on end
    where id = v_id;
    update public.items set parcel_id = null where parcel_id = v_id and id <> all (p_items);
  end if;
  perform public.attach_items(v_id, p_items);
  return v_id;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['move_parcel_orders(uuid)', 'attach_items(uuid, uuid[])', 'save_parcel(jsonb, uuid, uuid[])'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;
