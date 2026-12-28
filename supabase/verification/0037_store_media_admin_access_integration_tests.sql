begin;

do $setup$
declare
  v_shop_user uuid := '37000000-0000-4000-8000-000000000007';
  v_other_user uuid := '37000000-0000-4000-8000-000000000008';
  v_user_id_attnum smallint;
  v_linked_media_id uuid := '37000000-0000-4000-8000-000000000002';
  v_other_media_id uuid := '37000000-0000-4000-8000-000000000003';
  v_public_media_id uuid := '37000000-0000-4000-8000-000000000004';
  v_product_id uuid := '37000000-0000-4000-8000-000000000005';
  v_store_path text;
  v_linked_path text;
  v_other_path text;
  v_public_path text;
  v_forbidden_path text;
begin
  if (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'media_items'
      and (
        (column_name = 'original_filename' and data_type = 'text' and is_nullable = 'YES')
        or (column_name in ('width', 'height') and data_type = 'integer' and is_nullable = 'YES')
      )
  ) <> 3 then
    raise exception 'original_filename, width and height must exist as nullable columns with the required types.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.media_items'::regclass
      and conname = 'media_items_original_filename_length_check'
  ) or not exists (
    select 1 from pg_constraint
    where conrelid = 'public.media_items'::regclass
      and conname = 'media_items_width_range_check'
  ) or not exists (
    select 1 from pg_constraint
    where conrelid = 'public.media_items'::regclass
      and conname = 'media_items_height_range_check'
  ) then
    raise exception 'One or more Media Library metadata constraints are missing.';
  end if;

  if (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'user_roles'
      and (
        (column_name = 'user_id' and data_type = 'uuid')
        or (column_name = 'role' and data_type = 'text')
      )
  ) <> 2 then
    raise exception 'public.user_roles must have user_id uuid and role text columns.';
  end if;

  select attnum into v_user_id_attnum
  from pg_attribute
  where attrelid = 'public.user_roles'::regclass
    and attname = 'user_id'
    and not attisdropped;
  if not exists (
    select 1
    from pg_constraint c
    where c.conrelid = 'public.user_roles'::regclass
      and c.contype in ('p', 'u')
      and c.conkey = array[v_user_id_attnum]::smallint[]
  ) then
    raise exception 'public.user_roles must have a unique key on user_id.';
  end if;

  if exists (
    select 1
    from auth.users
    where id in (v_shop_user, v_other_user)
  ) then
    raise exception 'A fixed 0037 auth.users fixture UUID is already in use.';
  end if;

  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  values
    (
      v_shop_user, 'authenticated', 'authenticated',
      '0037-shop-' || v_shop_user::text || '@example.invalid', '',
      now(), '{}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      v_other_user, 'authenticated', 'authenticated',
      '0037-other-' || v_other_user::text || '@example.invalid', '',
      now(), '{}'::jsonb, '{}'::jsonb, now(), now()
    );

  insert into public.user_roles (user_id, role)
  values (v_shop_user, 'shop_manager');

  v_store_path := 'store/' || v_shop_user::text ||
    '/37000000-0000-4000-8000-000000000011.png';
  v_linked_path := 'library/' || v_other_user::text ||
    '/37000000-0000-4000-8000-000000000012.png';
  v_other_path := 'news/' || v_other_user::text ||
    '/37000000-0000-4000-8000-000000000013.png';
  v_public_path := 'library/' || v_other_user::text ||
    '/37000000-0000-4000-8000-000000000014.png';
  v_forbidden_path := 'store/' || v_shop_user::text ||
    '/37000000-0000-4000-8000-000000000016.png';

  perform set_config('efcc.store_media_test_user', v_shop_user::text, true);
  perform set_config('efcc.store_media_test_other_user', v_other_user::text, true);
  perform set_config('efcc.store_media_test_store_path', v_store_path, true);
  perform set_config('efcc.store_media_test_linked_path', v_linked_path, true);
  perform set_config('efcc.store_media_test_other_path', v_other_path, true);
  perform set_config('efcc.store_media_test_public_path', v_public_path, true);
  perform set_config('efcc.store_media_test_forbidden_path', v_forbidden_path, true);

  insert into public.products (
    id, name, slug, status, active, price_ngn, image_urls, category
  )
  values (
    v_product_id, '0037 Store Media RLS Fixture',
    '0037-store-media-rls-fixture', 'draft', false, 1000, '{}', 'Verification'
  );

  insert into public.media_items (
    id, title, media_type, published, usage_scope, storage_path,
    uploaded_by, original_filename, width, height
  )
  values
    (
      v_linked_media_id, '0037 linked store fixture', 'image', false,
      'library', v_linked_path, v_other_user, 'linked fixture.png', 120, 90
    ),
    (
      v_other_media_id, '0037 other-user news fixture', 'image', false,
      'news_content', v_other_path, v_other_user, 'news fixture.png', null, null
    ),
    (
      v_public_media_id, '0037 public library fixture', 'image', true,
      'library', v_public_path, v_other_user, 'public fixture.png', null, null
    );

  insert into storage.objects (bucket_id, name, metadata)
  values
    ('efcc-media', v_linked_path, '{"mimetype":"image/png","size":10}'::jsonb),
    ('efcc-media', v_other_path, '{"mimetype":"image/png","size":10}'::jsonb),
    ('efcc-media', v_public_path, '{"mimetype":"image/png","size":10}'::jsonb);

  insert into public.store_product_images (
    product_id, media_id, display_order, is_primary, alt_text
  )
  values (v_product_id, v_linked_media_id, 0, true, 'Linked fixture');
end;
$setup$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  current_setting('efcc.store_media_test_user'),
  true
);
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', current_setting('efcc.store_media_test_user'),
    'role', 'authenticated'
  )::text,
  true
);

do $shop_manager_verification$
declare
  v_shop_user uuid := current_setting('efcc.store_media_test_user')::uuid;
  v_store_path text := current_setting('efcc.store_media_test_store_path');
  v_linked_path text := current_setting('efcc.store_media_test_linked_path');
  v_other_path text := current_setting('efcc.store_media_test_other_path');
  v_forbidden_path text := current_setting('efcc.store_media_test_forbidden_path');
  v_store_media_id uuid := '37000000-0000-4000-8000-000000000001';
  v_linked_media_id uuid := '37000000-0000-4000-8000-000000000002';
  v_other_media_id uuid := '37000000-0000-4000-8000-000000000003';
  v_rows integer;
begin
  insert into storage.objects (bucket_id, name, metadata)
  values (
    'efcc-media',
    v_store_path,
    '{"mimetype":"image/png","size":10}'::jsonb
  );

  insert into public.media_items (
    id, title, media_type, published, usage_scope, storage_path,
    uploaded_by, original_filename, width, height
  )
  values (
    v_store_media_id, '0037 own store fixture', 'image', false, 'library',
    v_store_path, v_shop_user, 'store fixture.png', 640, 480
  );

  if not exists (
    select 1 from public.media_items where id = v_store_media_id
  ) or not exists (
    select 1 from storage.objects
    where bucket_id = 'efcc-media' and name = v_store_path
  ) then
    raise exception 'shop_manager could not read the new store media row and Storage object.';
  end if;

  if not exists (
    select 1 from public.media_items where id = v_linked_media_id
  ) or not exists (
    select 1 from storage.objects
    where bucket_id = 'efcc-media' and name = v_linked_path
  ) then
    raise exception 'shop_manager could not read a library image linked to a store product.';
  end if;

  if exists (
    select 1 from public.media_items where id = v_other_media_id
  ) or exists (
    select 1 from storage.objects
    where bucket_id = 'efcc-media' and name = v_other_path
  ) then
    raise exception 'shop_manager read another user''s non-store media.';
  end if;

  begin
    insert into public.media_items (
      id, title, media_type, published, usage_scope, storage_path, uploaded_by
    )
    values (
      '37000000-0000-4000-8000-000000000006',
      '0037 forbidden scope fixture', 'image', false, 'news_content',
      v_forbidden_path,
      v_shop_user
    );
    raise exception 'shop_manager unexpectedly inserted non-library media.';
  exception when insufficient_privilege then
    null;
  end;

  v_rows := 0;
  begin
    update public.media_items
    set title = '0037 should not update'
    where id = v_store_media_id;
    get diagnostics v_rows = row_count;
  exception when insufficient_privilege then
    v_rows := 0;
  end;
  if v_rows <> 0 then
    raise exception 'shop_manager unexpectedly updated Media Library metadata.';
  end if;

  v_rows := 0;
  begin
    delete from public.media_items where id = v_store_media_id;
    get diagnostics v_rows = row_count;
  exception when insufficient_privilege then
    v_rows := 0;
  end;
  if v_rows <> 0 then
    raise exception 'shop_manager unexpectedly deleted a Media Library row.';
  end if;

  v_rows := 0;
  begin
    update storage.objects
    set metadata = metadata
    where bucket_id = 'efcc-media' and name = v_store_path;
    get diagnostics v_rows = row_count;
  exception when others then
    v_rows := 0;
  end;
  if v_rows <> 0 then
    raise exception 'shop_manager unexpectedly updated a Storage object.';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'efcc-media' and name = v_store_path
  ) then
    raise exception 'A rejected Storage update removed the fixture object.';
  end if;

  v_rows := 0;
  begin
    delete from storage.objects
    where bucket_id = 'efcc-media' and name = v_store_path;
    get diagnostics v_rows = row_count;
  exception when others then
    v_rows := 0;
  end;
  if v_rows <> 0 then
    raise exception 'shop_manager unexpectedly deleted a Storage object.';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'efcc-media' and name = v_store_path
  ) then
    raise exception 'A rejected Storage delete removed the fixture object.';
  end if;
end;
$shop_manager_verification$;
reset role;

do $metadata_constraints$
begin
  begin
    update public.media_items
    set width = 0
    where id = '37000000-0000-4000-8000-000000000001';
    raise exception 'width = 0 unexpectedly passed its constraint.';
  exception when check_violation then
    null;
  end;
  begin
    update public.media_items
    set width = -1
    where id = '37000000-0000-4000-8000-000000000001';
    raise exception 'negative width unexpectedly passed its constraint.';
  exception when check_violation then
    null;
  end;
  begin
    update public.media_items
    set width = 20001
    where id = '37000000-0000-4000-8000-000000000001';
    raise exception 'width = 20001 unexpectedly passed its constraint.';
  exception when check_violation then
    null;
  end;
  begin
    update public.media_items
    set height = 0
    where id = '37000000-0000-4000-8000-000000000001';
    raise exception 'height = 0 unexpectedly passed its constraint.';
  exception when check_violation then
    null;
  end;
  begin
    update public.media_items
    set height = -1
    where id = '37000000-0000-4000-8000-000000000001';
    raise exception 'negative height unexpectedly passed its constraint.';
  exception when check_violation then
    null;
  end;
  begin
    update public.media_items
    set height = 20001
    where id = '37000000-0000-4000-8000-000000000001';
    raise exception 'height = 20001 unexpectedly passed its constraint.';
  exception when check_violation then
    null;
  end;
  begin
    update public.media_items
    set original_filename = ''
    where id = '37000000-0000-4000-8000-000000000001';
    raise exception 'An empty original_filename unexpectedly passed its constraint.';
  exception when check_violation then
    null;
  end;
  begin
    update public.media_items
    set original_filename = repeat('x', 256)
    where id = '37000000-0000-4000-8000-000000000001';
    raise exception 'A 256-character original_filename unexpectedly passed its constraint.';
  exception when check_violation then
    null;
  end;
end;
$metadata_constraints$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $anon_verification$
begin
  if not exists (
    select 1
    from public.media_items
    where id = '37000000-0000-4000-8000-000000000004'
  ) or not exists (
    select 1
    from storage.objects
    where bucket_id = 'efcc-media'
      and name = current_setting('efcc.store_media_test_public_path')
  ) then
    raise exception 'Anon access to an existing published library image changed.';
  end if;

  if exists (
    select 1
    from public.media_items
    where id = '37000000-0000-4000-8000-000000000001'
  ) or exists (
    select 1
    from storage.objects
    where bucket_id = 'efcc-media'
      and name = current_setting('efcc.store_media_test_store_path')
  ) then
    raise exception 'Anon can read an unpublished, unlinked store upload.';
  end if;
end;
$anon_verification$;
reset role;

rollback;
