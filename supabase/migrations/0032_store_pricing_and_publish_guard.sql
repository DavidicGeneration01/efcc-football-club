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
  where id = p_product_id;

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

create or replace function public.store_validate_product_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' and new.status = 'published' then
    perform public.store_assert_product_publishable(new.id);
  elsif tg_op = 'UPDATE'
    and old.status is distinct from new.status
    and new.status = 'published'
  then
    perform public.store_assert_product_publishable(new.id);
  end if;

  return new;
end;
$function$;

alter function public.store_validate_product_publish() owner to postgres;
revoke all on function public.store_validate_product_publish()
  from public, anon, authenticated;

do $guard$
begin
  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'products'
      and t.tgname = 'store_validate_product_publish'
      and not t.tgisinternal
  ) then
    create trigger store_validate_product_publish
    before insert or update of status, active, price_ngn
    on public.products
    for each row
    execute function public.store_validate_product_publish();
  end if;
end;
$guard$;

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
