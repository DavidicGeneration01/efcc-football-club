-- Rollback-only integration test. This script writes temporary fixture rows;
-- it is not read-only and must never be committed or run without rollback.
begin;

do $fixture_guard$
begin
  if exists (
    select 1
    from auth.users
    where id = '40000000-0000-4000-8000-000000000034'
       or email = '0034-media-cleanup@example.invalid'
  ) or exists (
    select 1
    from public.media_items
    where id in (
      '10000000-0000-4000-8000-000000000034',
      '10000000-0000-4000-8000-000000000035',
      '10000000-0000-4000-8000-000000000036',
      '10000000-0000-4000-8000-000000000037',
      '10000000-0000-4000-8000-000000000038'
    ) or storage_path like 'verification/0034/%'
  ) or exists (
    select 1
    from public.products
    where id in (
      '20000000-0000-4000-8000-000000000034',
      '20000000-0000-4000-8000-000000000035'
    )
       or slug in (
         '0034-store-media-cleanup',
         '0034-product-url-media-cleanup'
       )
  ) or exists (
    select 1
    from public.news
    where id = '30000000-0000-4000-8000-000000000034'
       or slug = '0034-media-cleanup-news'
  ) or exists (
    select 1
    from public.site_settings
    where key = 'verification_0034_media_cleanup'
  ) or exists (
    select 1
    from storage.objects
    where bucket_id = 'efcc-media'
      and name like 'verification/0034/%'
  ) then
    raise exception 'A 0034 integration-test fixture is already in use.';
  end if;
end;
$fixture_guard$;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  '40000000-0000-4000-8000-000000000034',
  'authenticated',
  'authenticated',
  '0034-media-cleanup@example.invalid',
  '',
  now(),
  '{}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
);

insert into public.user_roles (user_id, role)
values ('40000000-0000-4000-8000-000000000034', 'media_manager');

insert into public.products (
  id, name, slug, status, active, price_ngn, image_urls, category
)
values
  (
    '20000000-0000-4000-8000-000000000034',
    '0034 Store Media Reference',
    '0034-store-media-cleanup',
    'draft',
    false,
    1000,
    '{}',
    'Verification'
  ),
  (
    '20000000-0000-4000-8000-000000000035',
    '0034 Product URL Media Reference',
    '0034-product-url-media-cleanup',
    'draft',
    false,
    1000,
    array['/api/media/10000000-0000-4000-8000-000000000036'],
    'Verification'
  );

insert into public.news (id, title, slug, body)
values (
  '30000000-0000-4000-8000-000000000034',
  '0034 Media Cleanup Reference',
  '0034-media-cleanup-news',
  'Temporary media reference 10000000-0000-4000-8000-000000000035'
);

insert into public.site_settings (key, value)
values (
  'verification_0034_media_cleanup',
  '{"image":"/api/media/10000000-0000-4000-8000-000000000037"}'::jsonb
);

insert into public.media_items (
  id,
  title,
  media_type,
  category,
  published,
  usage_scope,
  storage_path,
  uploaded_by
)
values
  (
    '10000000-0000-4000-8000-000000000034',
    '0034 Store-linked Media',
    'image',
    'Verification',
    false,
    'library',
    'verification/0034/store-linked.png',
    '40000000-0000-4000-8000-000000000034'
  ),
  (
    '10000000-0000-4000-8000-000000000035',
    '0034 News-linked Media',
    'image',
    'Verification',
    false,
    'library',
    'verification/0034/news-linked.png',
    '40000000-0000-4000-8000-000000000034'
  ),
  (
    '10000000-0000-4000-8000-000000000036',
    '0034 Product URL Media',
    'image',
    'Verification',
    false,
    'library',
    'verification/0034/product-url.png',
    '40000000-0000-4000-8000-000000000034'
  ),
  (
    '10000000-0000-4000-8000-000000000037',
    '0034 Site Setting Media',
    'image',
    'Verification',
    false,
    'library',
    'verification/0034/site-setting.png',
    '40000000-0000-4000-8000-000000000034'
  ),
  (
    '10000000-0000-4000-8000-000000000038',
    '0034 Unreferenced Media',
    'image',
    'Verification',
    false,
    'library',
    'verification/0034/unreferenced.png',
    '40000000-0000-4000-8000-000000000034'
  );

insert into storage.objects (bucket_id, name, metadata)
values
  (
    'efcc-media',
    'verification/0034/store-linked.png',
    '{"mimetype":"image/png","size":10}'::jsonb
  ),
  (
    'efcc-media',
    'verification/0034/unreferenced.png',
    '{"mimetype":"image/png","size":10}'::jsonb
  );

insert into public.store_product_images (
  product_id, media_id, display_order, is_primary, alt_text
)
values (
  '20000000-0000-4000-8000-000000000034',
  '10000000-0000-4000-8000-000000000034',
  0,
  true,
  'Temporary store media'
);

insert into public.news_media_attachments (news_id, media_id)
values (
  '30000000-0000-4000-8000-000000000034',
  '10000000-0000-4000-8000-000000000035'
);

do $missing_store_object$
begin
  begin
    insert into public.store_product_images (
      product_id, media_id, display_order, is_primary, alt_text
    )
    values (
      '20000000-0000-4000-8000-000000000034',
      '10000000-0000-4000-8000-000000000038',
      1,
      false,
      'Missing Storage object fixture'
    );
    raise exception 'TEST_EXPECTED_MISSING_STORAGE_OBJECT';
  exception when others then
    if sqlerrm = 'TEST_EXPECTED_MISSING_STORAGE_OBJECT' then
      raise;
    end if;
  end;

  if exists (
    select 1
    from public.store_product_images
    where media_id = '10000000-0000-4000-8000-000000000038'
  ) then
    raise exception 'A product image without a Storage object was inserted.';
  end if;
end;
$missing_store_object$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '40000000-0000-4000-8000-000000000034',
  true
);
select set_config(
  'request.jwt.claims',
  '{"sub":"40000000-0000-4000-8000-000000000034","role":"authenticated"}',
  true
);

do $delete_safeguard_test$
declare
  v_deleted integer;
begin
  if public.can_delete_library_media('10000000-0000-4000-8000-000000000034')
    or public.can_delete_library_media('10000000-0000-4000-8000-000000000035')
    or public.can_delete_library_media('10000000-0000-4000-8000-000000000036')
    or public.can_delete_library_media('10000000-0000-4000-8000-000000000037')
  then
    raise exception 'A store/news/product/site-setting reference did not block media deletion';
  end if;

  if not public.can_delete_library_media('10000000-0000-4000-8000-000000000038') then
    raise exception 'Unreferenced draft library media should be deletable by media staff';
  end if;

  delete from public.media_items
  where id = '10000000-0000-4000-8000-000000000034';
  get diagnostics v_deleted = row_count;
  if v_deleted <> 0 then
    raise exception 'RLS allowed deletion of store-referenced media';
  end if;

  delete from storage.objects
  where bucket_id = 'efcc-media'
    and name = 'verification/0034/store-linked.png';
  get diagnostics v_deleted = row_count;
  if v_deleted <> 0 then
    raise exception 'Storage RLS allowed deletion of store-referenced media object';
  end if;

  delete from storage.objects
  where bucket_id = 'efcc-media'
    and name = 'verification/0034/unreferenced.png';
  get diagnostics v_deleted = row_count;
  if v_deleted <> 1 then
    raise exception 'Storage RLS did not allow deletion of unreferenced media object';
  end if;

  delete from public.media_items
  where id = '10000000-0000-4000-8000-000000000038';
  get diagnostics v_deleted = row_count;
  if v_deleted <> 1 then
    raise exception 'RLS did not allow deletion of unreferenced draft library media';
  end if;
end;
$delete_safeguard_test$;

rollback;
