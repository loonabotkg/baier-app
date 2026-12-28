-- Сохранение и удаление покупок и пожеланий одним действием: либо всё, либо ничего.
-- Функции работают с правами вошедшего пользователя, поэтому правила доступа (RLS) действуют и здесь.
begin;

-- Находит клиента по имени без учёта регистра или заводит нового.
create function public.client_by_name(p_name text) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.clients where lower(btrim(name)) = lower(btrim(p_name)) order by created_at, id limit 1;
  if v_id is null then insert into public.clients (name) values (btrim(p_name)) returning id into v_id; end if;
  return v_id;
end $$;

-- p: поля покупки, items (строки товаров, client_name пуст: «Моё», prepaid_tyiyn: предоплата) и shots (пути снимков).
-- p.id: номер новой записи от приложения. Если связь оборвалась и сохранение повторили, второй покупки не будет.
-- p_id пуст: новая покупка, иначе правка существующей.
create function public.save_purchase(p jsonb, p_id uuid default null) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_buy public.purchases := jsonb_populate_record(null::public.purchases, p);
  v_id uuid := p_id;
  v_line jsonb;
  v_item public.items;
  v_old public.items;
  v_client_name text;
  v_order uuid;
  v_new_orders jsonb := '{}';
  v_prepaid bigint;
  v_kept uuid[] := '{}';
  v_shots text[] := array(select jsonb_array_elements_text(coalesce(p -> 'shots', '[]')));
begin
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then
    raise exception 'В покупке нет товаров';
  end if;

  if v_id is null then
    insert into public.purchases (id, platform, order_no, ordered_on, seller, url, domestic_fen, discount_fen, total_fen, rate, track_numbers)
    values (coalesce(v_buy.id, gen_random_uuid()), v_buy.platform, v_buy.order_no, v_buy.ordered_on, v_buy.seller, v_buy.url, coalesce(v_buy.domestic_fen, 0),
      coalesce(v_buy.discount_fen, 0), v_buy.total_fen, v_buy.rate, coalesce(v_buy.track_numbers, '{}'))
    returning id into v_id;
  else
    update public.purchases set
      platform = v_buy.platform, order_no = v_buy.order_no, ordered_on = v_buy.ordered_on, seller = v_buy.seller, url = v_buy.url,
      domestic_fen = coalesce(v_buy.domestic_fen, 0), discount_fen = coalesce(v_buy.discount_fen, 0), total_fen = v_buy.total_fen,
      rate = v_buy.rate, track_numbers = coalesce(v_buy.track_numbers, '{}')
    where id = v_id;
    if not found then raise exception 'Покупка не найдена'; end if;
  end if;

  for v_line in select value from jsonb_array_elements(p -> 'items') loop
    v_item := jsonb_populate_record(null::public.items, v_line);
    v_client_name := nullif(btrim(v_line ->> 'client_name'), '');
    v_order := null;
    v_old := null;

    if v_item.id is not null then
      select * into v_old from public.items where id = v_item.id for update;
      if not found then raise exception 'Товар не найден'; end if;
      if v_old.purchase_id is not null and v_old.purchase_id <> v_id then
        raise exception 'Товар уже относится к другой покупке';
      end if;
      v_order := v_old.order_id;
      if v_order is not null then
        if v_client_name is null then raise exception 'Товар клиента нельзя забрать себе без отмены заказа'; end if;
        update public.orders set stage = 'bought', quote_rate = coalesce(quote_rate, v_buy.rate) where id = v_order and stage in ('planned', 'advance');
      end if;
    end if;

    -- Новый заказ. Несколько товаров одному клиенту в одной покупке попадают в один заказ.
    if v_order is null and v_client_name is not null then
      v_order := (v_new_orders ->> lower(v_client_name))::uuid;
      if v_order is null then
        insert into public.orders (client_id, stage, quote_rate) values (public.client_by_name(v_client_name), 'bought', v_buy.rate) returning id into v_order;
        v_new_orders := v_new_orders || jsonb_build_object(lower(v_client_name), v_order);
      end if;
    end if;

    -- Предоплата записывается один раз: когда товар клиента впервые попадает в покупку.
    v_prepaid := (v_line ->> 'prepaid_tyiyn')::bigint;
    if v_prepaid > 0 and v_order is not null and (v_old.purchase_id is null or v_old.order_id is null) then
      insert into public.payments (order_id, amount_tyiyn, paid_on, comment)
      values (v_order, v_prepaid, (now() at time zone 'Asia/Bishkek')::date, 'Предоплата');
    end if;

    if v_item.id is null then
      insert into public.items (name_ru) values ('Новый товар') returning id into v_item.id;
    end if;
    update public.items set
      purchase_id = v_id, order_id = v_order, name_ru = v_item.name_ru, name_zh = v_item.name_zh, params = coalesce(v_item.params, '{}'),
      platform = v_buy.platform, seller = v_buy.seller, url = v_item.url, qty = v_item.qty, unit_price_fen = v_item.unit_price_fen,
      weight_g = v_item.weight_g, est_cargo_tyiyn = v_item.est_cargo_tyiyn, est_days = v_item.est_days, wish = v_item.wish,
      pricing_mode = v_item.pricing_mode, pricing_value = v_item.pricing_value, percent_with_cargo = v_item.percent_with_cargo,
      photo_path = v_item.photo_path, note = v_item.note
    where id = v_item.id;
    v_kept := v_kept || v_item.id;
  end loop;

  -- Убранные при правке строки. Товар клиента так убрать нельзя.
  if exists (select 1 from public.items where purchase_id = v_id and id <> all (v_kept) and order_id is not null) then
    raise exception 'Товар клиента нельзя убрать без отмены заказа';
  end if;
  delete from public.items where purchase_id = v_id and id <> all (v_kept);

  delete from public.shots where purchase_id = v_id and path <> all (v_shots);
  insert into public.shots (path, purchase_id) select distinct unnest(v_shots), v_id
  on conflict (path) do update set purchase_id = excluded.purchase_id;

  -- Первый введённый курс запоминается для следующих покупок.
  update public.settings set rate = v_buy.rate where id and rate is null;
  return v_id;
end $$;

-- Удаляет покупку, в которой все товары свои.
create function public.delete_purchase(p_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if exists (select 1 from public.items where purchase_id = p_id and order_id is not null) then
    raise exception 'В покупке есть товар клиента';
  end if;
  delete from public.items where purchase_id = p_id;
  delete from public.shots where purchase_id = p_id;
  delete from public.purchases where id = p_id;
end $$;

-- Убирает заказ, в котором не осталось товаров. Заказ с деньгами так убрать нельзя.
create function public.drop_empty_order(p_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_id is null or exists (select 1 from public.items where order_id = p_id) then return; end if;
  if exists (select 1 from public.payments where order_id = p_id) or exists (select 1 from public.expenses where order_id = p_id) then
    raise exception 'По этому заказу уже есть оплата или расход';
  end if;
  delete from public.orders where id = p_id;
end $$;

-- Запись «Планирую». client_name пуст: своя, иначе заказ клиента на этапе «Планируется».
-- p_id пуст: новая запись, иначе правка. Пока товар не куплен, запись можно передать другому.
create function public.save_plan(p jsonb, p_id uuid default null) returns uuid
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
    params = coalesce(v_new.params, '{}'), needed_by = v_new.needed_by, note = v_new.note, photo_path = v_new.photo_path
  where id = v_id;
  if v_old_order is distinct from v_order then perform public.drop_empty_order(v_old_order); end if;
  return v_id;
end $$;

create function public.delete_plan(p_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_order uuid;
begin
  delete from public.items where id = p_id and purchase_id is null returning order_id into v_order;
  if not found then raise exception 'Записи нет или товар уже куплен'; end if;
  perform public.drop_empty_order(v_order);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['client_by_name(text)', 'save_purchase(jsonb, uuid)', 'delete_purchase(uuid)', 'drop_empty_order(uuid)', 'save_plan(jsonb, uuid)', 'delete_plan(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;
