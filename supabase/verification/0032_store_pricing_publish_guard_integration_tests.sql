-- Rollback-only integration test with temporary product/media fixtures.
-- This performs DML and is not a read-only verification script.
begin;

do $fixture_guard$
begin
  if exists (
    select 1
    from public.products
    where id = '20000000-0000-4000-8000-000000000032'
       or slug = '0032-publish-guard-fixture'
  ) or exists (
    select 1
    from public.product_variants
    where id = '30000000-0000-4000-8000-000000000032'
       or sku = '0032-PUBLISH-GUARD'
  ) or exists (
    select 1
    from public.media_items
    where id = '10000000-0000-4000-8000-000000000032'
       or storage_path = 'verification/0032/publish-guard.png'
  ) then
    raise exception 'A 0032 integration-test fixture is already in use.';
  end if;
end;
$fixture_guard$;

insert into public.products (
  id, name, slug, status, active, price_ngn, image_urls, category
)
values (
  '20000000-0000-4000-8000-000000000032',
  '0032 Publish Guard Fixture',
  '0032-publish-guard-fixture',
  null,
  true,
  1000,
  '{}',
  'Verification'
);

do $draft_default_test$
begin
  if not exists (
    select 1
    from public.products
    where id = '20000000-0000-4000-8000-000000000032'
      and status = 'draft'
  ) then
    raise exception 'A new product with NULL status was not kept unpublished as draft';
  end if;

  begin
    update public.products
    set status = 'published'
    where id = '20000000-0000-4000-8000-000000000032';
    raise exception 'Publishing without an active SKU variant unexpectedly succeeded';
  exception
    when raise_exception then
      if sqlerrm <> 'Published products require at least one active variant with a SKU' then
        raise;
      end if;
  end;
end;
$draft_default_test$;

insert into public.product_variants (
  id, product_id, size, colour, sku, stock_quantity, active, display_order
)
values (
  '30000000-0000-4000-8000-000000000032',
  '20000000-0000-4000-8000-000000000032',
  'M',
  'Red',
  '0032-PUBLISH-GUARD',
  1,
  true,
  0
);

do $variant_prerequisite_test$
begin
  begin
    update public.products
    set status = 'published'
    where id = '20000000-0000-4000-8000-000000000032';
    raise exception 'Publishing without a store image unexpectedly succeeded';
  exception
    when raise_exception then
      if sqlerrm <> 'Published products require at least one image' then
        raise;
      end if;
  end;
end;
$variant_prerequisite_test$;

insert into public.media_items (
  id, title, media_type, category, published, usage_scope, storage_path
)
values (
  '10000000-0000-4000-8000-000000000032',
  '0032 Publish Guard Fixture',
  'image',
  'Verification',
  false,
  'library',
  'verification/0032/publish-guard.png'
);

insert into storage.objects (bucket_id, name, metadata)
values (
  'efcc-media',
  'verification/0032/publish-guard.png',
  '{"mimetype":"image/png","size":10}'::jsonb
);

insert into public.store_product_images (
  product_id, media_id, display_order, is_primary, alt_text
)
values (
  '20000000-0000-4000-8000-000000000032',
  '10000000-0000-4000-8000-000000000032',
  0,
  true,
  '0032 publish guard fixture'
);

update public.products
set status = 'published'
where id = '20000000-0000-4000-8000-000000000032';

do $published_guard_test$
begin
  if not exists (
    select 1
    from public.products
    where id = '20000000-0000-4000-8000-000000000032'
      and status = 'published'
      and active = true
      and price_ngn > 0
  ) then
    raise exception 'A complete product failed to publish';
  end if;

  begin
    update public.product_variants
    set price_kobo = 1
    where id = '30000000-0000-4000-8000-000000000032';
    raise exception 'An invalid published variant price unexpectedly succeeded';
  exception
    when raise_exception then
      if sqlerrm <> 'Published variant prices must be positive whole-naira amounts' then
        raise;
      end if;
  end;

  if not exists (
    select 1
    from public.product_variants
    where id = '30000000-0000-4000-8000-000000000032'
      and price_kobo is null
  ) then
    raise exception 'Failed variant price update was not rolled back.';
  end if;

  begin
    delete from public.store_product_images
    where product_id = '20000000-0000-4000-8000-000000000032';
    raise exception 'Removing the last image from a published product unexpectedly succeeded';
  exception
    when raise_exception then
      if sqlerrm <> 'Published products require at least one image' then
        raise;
      end if;
  end;

  if not exists (
    select 1
    from public.store_product_images
    where product_id = '20000000-0000-4000-8000-000000000032'
  ) then
    raise exception 'Failed image deletion was not rolled back';
  end if;
end;
$published_guard_test$;

do $product_staff_fixture$
declare
  v_staff_id uuid := '37000000-0000-4000-8000-000000000032';
begin
  if exists (
    select 1 from auth.users where id = v_staff_id
  ) or exists (
    select 1 from public.products where slug = '0032-admin-draft'
  ) then
    raise exception 'A 0032 product-admin fixture is already in use.';
  end if;

  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  values (
    v_staff_id, 'authenticated', 'authenticated',
    '0032-store-admin-' || v_staff_id::text || '@example.invalid', '',
    now(), '{}'::jsonb, '{}'::jsonb, now(), now()
  );

  insert into public.user_roles (user_id, role)
  values (v_staff_id, 'shop_manager');

  update public.product_variants
  set stock_quantity = 4, reserved_quantity = 2
  where id = '30000000-0000-4000-8000-000000000032';
end;
$product_staff_fixture$;

select set_config(
  'request.jwt.claim.sub',
  '37000000-0000-4000-8000-000000000032',
  true
);
set local role authenticated;

do $product_admin_save_test$
declare
  v_new_product_id uuid;
  v_saved_product_id uuid;
begin
  v_new_product_id := public.store_admin_save_product(
    null,
    jsonb_build_object(
      'name', '0032 Admin Draft',
      'slug', '0032-admin-draft',
      'description', null,
      'short_description', null,
      'price_ngn', null,
      'promo_price_ngn', null,
      'category_id', null,
      'status', 'draft',
      'active', false,
      'featured', false,
      'new_arrival', false
    ),
    '[]'::jsonb,
    null,
    null
  );

  if not exists (
    select 1
    from public.products
    where id = v_new_product_id
      and status = 'draft'
      and active = false
      and price_ngn is null
  ) then
    raise exception 'New products must be created as unpublished drafts.';
  end if;

  v_saved_product_id := public.store_admin_save_product(
    '20000000-0000-4000-8000-000000000032',
    jsonb_build_object(
      'name', '0032 Admin Edited',
      'slug', '0032-admin-edited',
      'description', 'Edited by the Store admin test.',
      'short_description', 'Updated draft details.',
      'price_ngn', 1000,
      'promo_price_ngn', null,
      'category_id', null,
      'status', 'draft',
      'active', true,
      'featured', false,
      'new_arrival', false
    ),
    jsonb_build_array(jsonb_build_object(
      'id', '30000000-0000-4000-8000-000000000032',
      'size', 'M',
      'colour', 'Red',
      'sku', '0032-PUBLISH-GUARD',
      'price_kobo', null,
      'active', true,
      'display_order', 0
    )),
    '10000000-0000-4000-8000-000000000032',
    '0032 admin image'
  );

  if v_saved_product_id <> '20000000-0000-4000-8000-000000000032'
    or not exists (
      select 1
      from public.products
      where id = v_saved_product_id
        and status = 'draft'
        and name = '0032 Admin Edited'
    )
    or not exists (
      select 1
      from public.product_variants
      where id = '30000000-0000-4000-8000-000000000032'
        and stock_quantity = 4
        and reserved_quantity = 2
    )
  then
    raise exception 'Atomic product editing changed status or inventory unexpectedly.';
  end if;

  perform public.store_admin_save_product(
    v_saved_product_id,
    jsonb_build_object(
      'name', '0032 Admin Edited',
      'slug', '0032-admin-edited',
      'description', 'Edited by the Store admin test.',
      'short_description', 'Updated draft details.',
      'price_ngn', 1000,
      'promo_price_ngn', null,
      'category_id', null,
      'status', 'published',
      'active', true,
      'featured', false,
      'new_arrival', false
    ),
    jsonb_build_array(jsonb_build_object(
      'id', '30000000-0000-4000-8000-000000000032',
      'size', 'M',
      'colour', 'Red',
      'sku', '0032-PUBLISH-GUARD',
      'price_kobo', null,
      'active', true,
      'display_order', 0
    )),
    '10000000-0000-4000-8000-000000000032',
    '0032 admin image'
  );

  if not exists (
    select 1
    from public.products
    where id = v_saved_product_id
      and status = 'published'
  ) then
    raise exception 'A complete product could not be explicitly published.';
  end if;
end;
$product_admin_save_test$;

select set_config('request.jwt.claim.sub', '37000000-0000-4000-8000-000000000099', true);
do $product_admin_authorization_test$
begin
  begin
    perform public.store_admin_save_product(
      '20000000-0000-4000-8000-000000000032',
      jsonb_build_object(
        'name', 'Unauthorized edit',
        'slug', 'unauthorized-edit',
        'status', 'draft',
        'active', false,
        'featured', false,
        'new_arrival', false
      ),
      '[]'::jsonb,
      null,
      null
    );
    raise exception 'A non-staff product update unexpectedly succeeded.';
  exception
    when insufficient_privilege then
      null;
  end;
end;
$product_admin_authorization_test$;

reset role;
rollback;
