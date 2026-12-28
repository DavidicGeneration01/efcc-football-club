begin;

lock table public.products, public.product_variants, public.store_product_images
  in share row exclusive mode;

do $existing_publish_guard$
declare
  v_violation_count bigint;
  v_sample_ids text;
begin
  select count(*)
  into v_violation_count
  from public.products p
  where p.status = 'published'
    and (
      p.active is distinct from true
      or p.price_ngn is null
      or p.price_ngn <= 0
      or not exists (
        select 1
        from public.product_variants pv
        where pv.product_id = p.id
          and pv.active = true
          and pv.sku is not null
          and btrim(pv.sku) <> ''
      )
      or exists (
        select 1
        from public.product_variants pv
        where pv.product_id = p.id
          and pv.active = true
          and pv.price_kobo is not null
          and (pv.price_kobo <= 0 or pv.price_kobo % 100 <> 0)
      )
      or not exists (
        select 1
        from public.store_product_images spi
        where spi.product_id = p.id
      )
    );

  if v_violation_count > 0 then
    select string_agg(offending.id::text, ', ' order by offending.id)
    into v_sample_ids
    from (
      select p.id
      from public.products p
      where p.status = 'published'
        and (
          p.active is distinct from true
          or p.price_ngn is null
          or p.price_ngn <= 0
          or not exists (
            select 1
            from public.product_variants pv
            where pv.product_id = p.id
              and pv.active = true
              and pv.sku is not null
              and btrim(pv.sku) <> ''
          )
          or exists (
            select 1
            from public.product_variants pv
            where pv.product_id = p.id
              and pv.active = true
              and pv.price_kobo is not null
              and (pv.price_kobo <= 0 or pv.price_kobo % 100 <> 0)
          )
          or not exists (
            select 1
            from public.store_product_images spi
            where spi.product_id = p.id
          )
        )
      order by p.id
      limit 10
    ) offending;

    raise exception using
      errcode = '23514',
      message = format(
        '0032 cannot apply: %s published product(s) violate publish requirements (active, positive price, valid active SKU variants, and image). Sample product IDs: %s',
        v_violation_count,
        coalesce(v_sample_ids, '(none)')
      );
  end if;
end;
$existing_publish_guard$;

insert into public.store_migration_snapshots (
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count
)
select
  '0032',
  'before',
  (select count(*) from public.products),
  (select count(*) from public.order_items),
  (select count(*) from public.order_items where product_id is null);

-- No existing row update: drafts and archived/unpublished products may remain
-- without prices.
alter table public.products
  alter column price_ngn drop not null;

do $guard$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_published_requires_price_check'
  ) then
    alter table public.products
      add constraint products_published_requires_price_check
      check (
        status <> 'published'
        or (
          active = true
          and price_ngn is not null
          and price_ngn > 0
        )
      );
  end if;
end;
$guard$;

create or replace function public.store_assert_product_publishable(
  p_product_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_status text;
  v_active boolean;
  v_price_ngn bigint;
  v_has_variant boolean;
  v_has_image boolean;
begin
  select status, active, price_ngn
  into v_status, v_active, v_price_ngn
  from public.products
  where id = p_product_id
  for update;

  if v_status is null then
    return;
  end if;

  if v_status <> 'published' then
    return;
  end if;

  if v_active <> true then
    raise exception 'Published products must be active';
  end if;

  if v_price_ngn is null or v_price_ngn <= 0 then
    raise exception 'Published products require a positive price';
  end if;

  select exists (
    select 1
    from public.product_variants pv
    where pv.product_id = p_product_id
      and pv.active = true
      and pv.sku is not null
      and btrim(pv.sku) <> ''
  )
  into v_has_variant;

  if not v_has_variant then
    raise exception 'Published products require at least one active variant with a SKU';
  end if;

  if exists (
    select 1
    from public.product_variants pv
    where pv.product_id = p_product_id
      and pv.active = true
      and pv.price_kobo is not null
      and (pv.price_kobo <= 0 or pv.price_kobo % 100 <> 0)
  ) then
    raise exception 'Published variant prices must be positive whole-naira amounts';
  end if;

  select exists (
    select 1
    from public.store_product_images spi
    where spi.product_id = p_product_id
  )
  into v_has_image;

  if not v_has_image then
    raise exception 'Published products require at least one image';
  end if;
end;
$function$;

alter function public.store_assert_product_publishable(uuid) owner to postgres;
revoke all on function public.store_assert_product_publishable(uuid)
  from public, anon, authenticated;

create or replace function public.store_default_product_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status is null then
    new.status := 'draft';
  end if;

  return new;
end;
$function$;

alter function public.store_default_product_status() owner to postgres;
revoke all on function public.store_default_product_status()
  from public, anon, authenticated;

create or replace function public.store_validate_product_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'published' then
    perform public.store_assert_product_publishable(new.id);
  end if;

  return new;
end;
$function$;

alter function public.store_validate_product_publish() owner to postgres;
revoke all on function public.store_validate_product_publish()
  from public, anon, authenticated;

drop trigger if exists store_default_product_status_before_insert
  on public.products;
create trigger store_default_product_status_before_insert
before insert on public.products
for each row
execute function public.store_default_product_status();

drop trigger if exists store_validate_product_publish
  on public.products;
create trigger store_validate_product_publish
after insert or update of status, active, price_ngn
on public.products
for each row
execute function public.store_validate_product_publish();

create or replace function public.store_validate_variant_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
begin
  if tg_op = 'DELETE' then
    perform public.store_assert_product_publishable(old.product_id);
    return old;
  end if;

  perform public.store_assert_product_publishable(new.product_id);

  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    perform public.store_assert_product_publishable(old.product_id);
  end if;

  return new;
end;
$function$;

alter function public.store_validate_variant_publish() owner to postgres;
revoke all on function public.store_validate_variant_publish()
  from public, anon, authenticated;

do $guard$
begin
  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'product_variants'
      and t.tgname = 'store_validate_variant_publish_insert'
      and not t.tgisinternal
  ) then
    create trigger store_validate_variant_publish_insert
    after insert or update or delete
    on public.product_variants
    for each row
    execute function public.store_validate_variant_publish();
  end if;
end;
$guard$;

create or replace function public.store_validate_product_image_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
begin
  if tg_op = 'DELETE' then
    perform public.store_assert_product_publishable(old.product_id);
    return old;
  end if;

  perform public.store_assert_product_publishable(new.product_id);

  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    perform public.store_assert_product_publishable(old.product_id);
  end if;

  return new;
end;
$function$;

alter function public.store_validate_product_image_publish() owner to postgres;
revoke all on function public.store_validate_product_image_publish()
  from public, anon, authenticated;

do $guard$
begin
  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'store_product_images'
      and t.tgname = 'store_validate_product_image_publish_change'
      and not t.tgisinternal
  ) then
    create trigger store_validate_product_image_publish_change
    after insert or update or delete
    on public.store_product_images
    for each row
    execute function public.store_validate_product_image_publish();
  end if;
end;
$guard$;

create or replace function public.store_admin_save_product(
  p_product_id uuid,
  p_product jsonb,
  p_variants jsonb,
  p_primary_media_id uuid,
  p_image_alt text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_product_id uuid;
  v_name text;
  v_slug text;
  v_status text;
  v_active boolean;
  v_price_ngn integer;
  v_promo_price_ngn integer;
  v_category_id uuid;
  v_description text;
  v_short_description text;
  v_featured boolean;
  v_new_arrival boolean;
  v_variant jsonb;
  v_variant_id uuid;
  v_variant_price_kobo bigint;
  v_rows integer;
begin
  if not public.has_store_role() then
    raise exception using errcode = '42501', message = 'Store role required';
  end if;
  if jsonb_typeof(p_product) is distinct from 'object'
    or jsonb_typeof(p_variants) is distinct from 'array'
    or case
      when jsonb_typeof(p_variants) = 'array' then jsonb_array_length(p_variants) > 50
      else false
    end
  then
    raise exception using errcode = '22023', message = 'Invalid product data';
  end if;

  v_name := nullif(btrim(p_product ->> 'name'), '');
  v_slug := lower(nullif(btrim(p_product ->> 'slug'), ''));
  v_status := p_product ->> 'status';
  v_description := nullif(btrim(p_product ->> 'description'), '');
  v_short_description := nullif(btrim(p_product ->> 'short_description'), '');

  if v_name is null or char_length(v_name) > 120
    or v_slug is null
    or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or char_length(v_slug) > 160
    or v_status is null
    or v_status not in ('draft', 'published', 'unpublished', 'archived')
    or jsonb_typeof(p_product -> 'active') is distinct from 'boolean'
    or jsonb_typeof(p_product -> 'featured') is distinct from 'boolean'
    or jsonb_typeof(p_product -> 'new_arrival') is distinct from 'boolean'
    or (v_description is not null and char_length(v_description) > 5000)
    or (v_short_description is not null and char_length(v_short_description) > 320)
  then
    raise exception using errcode = '22023', message = 'Invalid product details';
  end if;

  v_active := (p_product ->> 'active')::boolean;
  v_featured := (p_product ->> 'featured')::boolean;
  v_new_arrival := (p_product ->> 'new_arrival')::boolean;

  if nullif(p_product ->> 'price_ngn', '') is not null then
    if (p_product ->> 'price_ngn') !~ '^[0-9]{1,10}$' then
      raise exception using errcode = '22023', message = 'Invalid product price';
    end if;
    if (p_product ->> 'price_ngn')::numeric > 2147483647 then
      raise exception using errcode = '22023', message = 'Invalid product price';
    end if;
    v_price_ngn := (p_product ->> 'price_ngn')::integer;
  end if;
  if nullif(p_product ->> 'promo_price_ngn', '') is not null then
    if (p_product ->> 'promo_price_ngn') !~ '^[0-9]{1,10}$' then
      raise exception using errcode = '22023', message = 'Invalid promotional price';
    end if;
    if (p_product ->> 'promo_price_ngn')::numeric > 2147483647 then
      raise exception using errcode = '22023', message = 'Invalid promotional price';
    end if;
    v_promo_price_ngn := (p_product ->> 'promo_price_ngn')::integer;
  end if;
  if v_promo_price_ngn is not null
    and (v_price_ngn is null or v_promo_price_ngn >= v_price_ngn)
  then
    raise exception using errcode = '22023', message = 'Promotion must be below the regular price';
  end if;

  if nullif(p_product ->> 'category_id', '') is not null then
    v_category_id := (p_product ->> 'category_id')::uuid;
  end if;

  if p_product_id is null then
    insert into public.products (
      name, slug, description, short_description, price_ngn,
      promo_price_ngn, category_id, featured, new_arrival, active, status
    )
    values (
      v_name, v_slug, v_description, v_short_description, v_price_ngn,
      v_promo_price_ngn, v_category_id, v_featured, v_new_arrival, v_active, 'draft'
    )
    returning id into v_product_id;
  else
    select id
    into v_product_id
    from public.products
    where id = p_product_id
    for update;

    if not found then
      raise exception using errcode = 'P0002', message = 'Product not found';
    end if;

    update public.products
    set
      status = 'draft',
      name = v_name,
      slug = v_slug,
      description = v_description,
      short_description = v_short_description,
      price_ngn = v_price_ngn,
      promo_price_ngn = v_promo_price_ngn,
      category_id = v_category_id,
      featured = v_featured,
      new_arrival = v_new_arrival,
      active = v_active
    where id = v_product_id;
  end if;

  for v_variant in
    select value from jsonb_array_elements(p_variants)
  loop
    if jsonb_typeof(v_variant) is distinct from 'object'
      or jsonb_typeof(v_variant -> 'active') is distinct from 'boolean'
      or char_length(coalesce(v_variant ->> 'sku', '')) > 100
      or char_length(coalesce(v_variant ->> 'size', '')) > 80
      or char_length(coalesce(v_variant ->> 'colour', '')) > 80
      or coalesce(v_variant ->> 'display_order', '') !~ '^[0-9]{1,5}$'
    then
      raise exception using errcode = '22023', message = 'Invalid product variant';
    end if;

    v_variant_id := null;
    if nullif(v_variant ->> 'id', '') is not null then
      v_variant_id := (v_variant ->> 'id')::uuid;
    end if;

    v_variant_price_kobo := null;
    if nullif(v_variant ->> 'price_kobo', '') is not null then
      if (v_variant ->> 'price_kobo') !~ '^[0-9]{1,16}$' then
        raise exception using errcode = '22023', message = 'Invalid variant price';
      end if;
      if (v_variant ->> 'price_kobo')::numeric > 9007199254740991
        or (v_variant ->> 'price_kobo')::numeric <= 0
      then
        raise exception using errcode = '22023', message = 'Invalid variant price';
      end if;
      v_variant_price_kobo := (v_variant ->> 'price_kobo')::bigint;
    end if;

    insert into public.product_variants (
      id, product_id, size, colour, sku, price_kobo, active, display_order
    )
    values (
      coalesce(v_variant_id, gen_random_uuid()),
      v_product_id,
      nullif(btrim(v_variant ->> 'size'), ''),
      nullif(btrim(v_variant ->> 'colour'), ''),
      nullif(btrim(v_variant ->> 'sku'), ''),
      v_variant_price_kobo,
      (v_variant ->> 'active')::boolean,
      (v_variant ->> 'display_order')::integer
    )
    on conflict (id) do update
    set
      size = excluded.size,
      colour = excluded.colour,
      sku = excluded.sku,
      price_kobo = excluded.price_kobo,
      active = excluded.active,
      display_order = excluded.display_order,
      updated_at = now()
    where public.product_variants.product_id = v_product_id;

    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception using errcode = '22023', message = 'Variant does not belong to this product';
    end if;
  end loop;

  if p_primary_media_id is not null then
    update public.store_product_images
    set is_primary = false
    where product_id = v_product_id
      and is_primary;

    insert into public.store_product_images (
      product_id, media_id, display_order, is_primary, alt_text
    )
    values (
      v_product_id,
      p_primary_media_id,
      0,
      true,
      coalesce(nullif(btrim(p_image_alt), ''), v_name)
    )
    on conflict (product_id, media_id) do update
    set
      is_primary = true,
      alt_text = excluded.alt_text;
  end if;

  if v_status = 'published' and exists (
      select 1
      from public.product_variants pv
      where pv.product_id = v_product_id
        and pv.active = true
        and pv.price_kobo is not null
        and (pv.price_kobo <= 0 or pv.price_kobo % 100 <> 0)
  ) then
      raise exception using
        errcode = '22023',
        message = 'Published variant prices must be positive whole-naira amounts';
  end if;

  update public.products
  set status = v_status
  where id = v_product_id;

  return v_product_id;
end;
$function$;

alter function public.store_admin_save_product(uuid, jsonb, jsonb, uuid, text)
  owner to postgres;
revoke all on function public.store_admin_save_product(uuid, jsonb, jsonb, uuid, text)
  from public, anon;
grant execute on function public.store_admin_save_product(uuid, jsonb, jsonb, uuid, text)
  to authenticated;

insert into public.store_migration_snapshots (
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count
)
select
  '0032',
  'after',
  (select count(*) from public.products),
  (select count(*) from public.order_items),
  (select count(*) from public.order_items where product_id is null);

commit;
