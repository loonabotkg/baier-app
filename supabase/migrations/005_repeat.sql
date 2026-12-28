-- Запись «Планирую» хранит ещё и данные товара: цену в юанях, вес, карго, срок, площадку и продавца.
-- Таблицы и прежние записи не меняются. Поля, которых нет в запросе, остаются как были.
begin;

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
    pricing_mode = v_new.pricing_mode, pricing_value = v_new.pricing_value, percent_with_cargo = v_new.percent_with_cargo,
    name_zh = case when p ? 'name_zh' then v_new.name_zh else name_zh end,
    platform = case when p ? 'platform' then v_new.platform else platform end,
    seller = case when p ? 'seller' then v_new.seller else seller end,
    unit_price_fen = case when p ? 'unit_price_fen' then v_new.unit_price_fen else unit_price_fen end,
    weight_g = case when p ? 'weight_g' then v_new.weight_g else weight_g end,
    est_cargo_tyiyn = case when p ? 'est_cargo_tyiyn' then v_new.est_cargo_tyiyn else est_cargo_tyiyn end,
    est_days = case when p ? 'est_days' then v_new.est_days else est_days end,
    copied_from = case when p ? 'copied_from' then v_new.copied_from else copied_from end
  where id = v_id;
  if v_old_order is distinct from v_order then perform public.drop_empty_order(v_old_order); end if;
  return v_id;
end $$;

revoke all on function public.save_plan(jsonb, uuid) from public, anon;
grant execute on function public.save_plan(jsonb, uuid) to authenticated;

commit;
