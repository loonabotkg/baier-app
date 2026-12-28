-- Оплаты, этапы и отмена заказа. Таблицы не меняются.
begin;

-- Запись «Планирую»: как в 002, но ещё сохраняется цена клиенту.
create or replace function public.save_plan(p jsonb, p_id uuid default null) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_new public.items := jsonb_populate_record(null::public.items, p);
  v_id uuid := p_id;
  v_old_order uuid;
  v_order uuid;
  v_client_name text := nullif(btrim(p ->> 'client_name'), '');
  v_client uuid;
begin
  if v_id is null then
    insert into public.items (id, name_ru) values (coalesce(v_new.id, gen_random_uuid()), 'Новая запись') returning id into v_id;
  else
    select order_id into v_old_order from public.items where id = v_id and purchase_id is null for update;
    if not found then raise exception 'Записи нет или товар уже куплен'; end if;
  end if;

  if v_client_name is not null then
    v_client := public.client_by_name(v_client_name);
    select id into v_order from public.orders where id = v_old_order and client_id = v_client;
    if v_order is null then
      insert into public.orders (client_id) values (v_client) returning id into v_order;
    end if;
  end if;

  update public.items set
    order_id = v_order, name_ru = v_new.name_ru, wish = v_new.wish, url = v_new.url, qty = coalesce(v_new.qty, 1), budget_tyiyn = v_new.budget_tyiyn,
    params = coalesce(v_new.params, '{}'), needed_by = v_new.needed_by, note = v_new.note, photo_path = v_new.photo_path,
    pricing_mode = v_new.pricing_mode, pricing_value = v_new.pricing_value, percent_with_cargo = v_new.percent_with_cargo
  where id = v_id;
  if v_old_order is distinct from v_order then perform public.drop_empty_order(v_old_order); end if;
  return v_id;
end $$;

-- Платёж или возврат. Первый платёж переводит заказ в «Аванс».
create function public.add_payment(p jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v public.payments := jsonb_populate_record(null::public.payments, p);
  v_stage text;
  v_paid bigint;
begin
  select stage into v_stage from public.orders where id = v.order_id for update;
  if not found then raise exception 'Заказ не найден'; end if;
  if v.kind = 'refund' then
    select coalesce(sum(case kind when 'refund' then -amount_tyiyn else amount_tyiyn end), 0) into v_paid
    from public.payments where order_id = v.order_id and id is distinct from v.id;
    if v.amount_tyiyn > v_paid then raise exception 'Возврат больше полученных денег'; end if;
  elsif v_stage = 'cancelled' then
    raise exception 'Заказ отменён';
  end if;
  insert into public.payments (id, order_id, amount_tyiyn, kind, paid_on, comment)
  values (coalesce(v.id, gen_random_uuid()), v.order_id, v.amount_tyiyn, v.kind, v.paid_on, v.comment)
  returning id into v.id;
  if v.kind = 'payment' then
    update public.orders set stage = 'advance' where id = v.order_id and stage = 'planned';
  end if;
  return v.id;
end $$;

-- Этап вручную. «Выкуплен» и дальше только для купленного товара, иначе прибыль считалась бы без себестоимости.
create function public.set_stage(p_id uuid, p_stage text, p_given_on date default null) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_stage text;
begin
  select stage into v_stage from public.orders where id = p_id for update;
  if not found then raise exception 'Заказ не найден'; end if;
  if v_stage = 'cancelled' then raise exception 'Заказ отменён'; end if;
  if p_stage = 'cancelled' then raise exception 'Для отмены есть отдельное действие'; end if;
  if p_stage = 'planned' and exists (select 1 from public.items where order_id = p_id and purchase_id is not null) then
    raise exception 'Товар уже куплен';
  end if;
  if p_stage not in ('planned', 'advance') and exists (select 1 from public.items where order_id = p_id and purchase_id is null) then
    raise exception 'Товар ещё не куплен';
  end if;
  update public.orders set
    stage = p_stage,
    given_on = case when p_stage = 'given' then coalesce(p_given_on, (now() at time zone 'Asia/Bishkek')::date) end
  where id = p_id;
end $$;

-- Отмена. p_items: 'own' купленное переходит в «Моё», 'write_off' списывается одним расходом, пусто: ничего не куплено.
create function public.cancel_order(p_id uuid, p_items text default null, p_cost_tyiyn bigint default 0) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_stage text;
  v_names text;
begin
  select stage into v_stage from public.orders where id = p_id for update;
  if not found then raise exception 'Заказ не найден'; end if;
  if v_stage = 'cancelled' then raise exception 'Заказ уже отменён'; end if;
  select string_agg(coalesce(nullif(name_ru, ''), name_zh) || ', ' || qty || chr(160) || 'шт', '; ' order by created_at, id) into v_names
  from public.items where order_id = p_id and purchase_id is not null;

  if v_names is not null then
    if p_items = 'own' then
      update public.items set order_id = null, pricing_mode = null, pricing_value = null, percent_with_cargo = null
      where order_id = p_id and purchase_id is not null;
      update public.orders set note = concat_ws(chr(10), note, 'Оставлено себе: ' || v_names) where id = p_id;
    elsif p_items = 'write_off' then
      if p_cost_tyiyn > 0 then
        insert into public.expenses (order_id, category, amount_tyiyn, spent_on, comment)
        values (p_id, 'defects', p_cost_tyiyn, (now() at time zone 'Asia/Bishkek')::date, 'Заказ отменён: ' || v_names);
      end if;
    else
      raise exception 'Нужно выбрать, куда деть купленный товар';
    end if;
  end if;
  update public.orders set stage = 'cancelled', given_on = null where id = p_id;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['add_payment(jsonb)', 'set_stage(uuid, text, date)', 'cancel_order(uuid, text, bigint)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;
