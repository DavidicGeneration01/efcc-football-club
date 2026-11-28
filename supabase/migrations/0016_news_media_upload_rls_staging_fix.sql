begin;

-- 0016_news_media_upload_rls_staging_fix.sql
-- Forward-only, staging-specific compatibility fix for EFCC News media upload RLS.
--
-- Confirmed staging baseline (user-supplied observations; not revalidated here):
--   - public.media_items usage_scope CHECK allows: library, player_photo
--   - can_attach_own_news_upload(uuid,uuid) requires usage_scope = 'library'
--   - No dedicated News content media_items INSERT policy for usage_scope = 'news_content'
--   - Storage preview policy "Editors can preview own unpublished module media"
--     exists and requires usage_scope = 'library'
--   - News cleanup policy "News staff can clean up own unassociated draft uploads"
--     exists and is library-only
--
-- This migration does NOT assume 0011-0015 are applied. It is intentionally narrow:
-- it fixes News media upload/attachment/preview/cleanup compatibility while preserving
-- existing library/preview/cleanup policies and avoiding broad permission expansion.

-- Explicit preconditions: fail clearly if the live database does not match the
-- confirmed staging baseline. Any raised exception rolls back the transaction.
do $$
declare
  v_constraint_def text;
begin
  if to_regclass('public.media_items') is null then
    raise exception 'Precondition failed: missing table public.media_items';
  end if;
  if to_regclass('public.news') is null then
    raise exception 'Precondition failed: missing table public.news';
  end if;
  if to_regclass('public.news_media_attachments') is null then
    raise exception 'Precondition failed: missing table public.news_media_attachments';
  end if;
  if to_regclass('public.players') is null then
    raise exception 'Precondition failed: missing table public.players (required for cleanup safeguard)';
  end if;
  if to_regclass('storage.objects') is null then
    raise exception 'Precondition failed: missing table storage.objects';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'media_items' and column_name = 'usage_scope'
  ) then
    raise exception 'Precondition failed: missing column public.media_items.usage_scope';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'media_items' and column_name = 'uploaded_by'
  ) then
    raise exception 'Precondition failed: missing column public.media_items.uploaded_by';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'media_items' and column_name = 'published'
  ) then
    raise exception 'Precondition failed: missing column public.media_items.published';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'media_items' and column_name = 'media_type'
  ) then
    raise exception 'Precondition failed: missing column public.media_items.media_type';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'media_items' and column_name = 'storage_path'
  ) then
    raise exception 'Precondition failed: missing column public.media_items.storage_path';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'players' and column_name = 'photo_media_id'
  ) then
    raise exception 'Precondition failed: missing column public.players.photo_media_id';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'has_staff_role'
      and p.pronargs = 1
      and p.proargtypes[0] = 'text[]'::regtype
  ) then
    raise exception 'Precondition failed: missing function public.has_staff_role(text[]) with exact signature';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'can_attach_own_news_upload'
      and pg_get_function_identity_arguments(p.oid) = 'p_news_id uuid, p_media_id uuid'
  ) then
    raise exception 'Precondition failed: missing function public.can_attach_own_news_upload(uuid,uuid)';
  end if;

  select pg_get_constraintdef(c.oid)
    into v_constraint_def
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'media_items'
    and c.conname = 'media_items_usage_scope_check';

  if v_constraint_def is null then
    raise exception 'Precondition failed: missing constraint public.media_items_usage_scope_check';
  end if;
  if position('library' in v_constraint_def) = 0 or position('player_photo' in v_constraint_def) = 0 then
    raise exception 'Precondition failed: media_items_usage_scope_check does not match confirmed staging baseline';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'media_items'
      and policyname = 'Media staff can insert library media'
      and cmd = 'INSERT'
  ) then
    raise exception 'Precondition failed: missing baseline policy "Media staff can insert library media" on public.media_items (INSERT)';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Editors can preview own unpublished module media'
      and cmd = 'SELECT'
  ) then
    raise exception 'Precondition failed: missing baseline policy "Editors can preview own unpublished module media" on storage.objects (SELECT)';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'media_items'
      and policyname = 'News staff can clean up own unassociated draft uploads'
      and cmd = 'DELETE'
  ) then
    raise exception 'Precondition failed: missing baseline policy "News staff can clean up own unassociated draft uploads" on public.media_items (DELETE)';
  end if;

  if not exists (
    select 1
    from pg_policies p
    where p.schemaname = 'storage'
      and p.tablename = 'objects'
      and p.policyname = 'Staff can delete unregistered module uploads'
      and p.cmd = 'DELETE'
  ) then
    raise exception 'Precondition failed: missing baseline policy "Staff can delete unregistered module uploads" on storage.objects (DELETE)';
  end if;

  -- Structural validation only. PostgreSQL catalog introspection cannot reliably
  -- prove full semantic equivalence of a policy qual expression. This check fails
  -- safely when required baseline safeguards are absent or obviously different, but
  -- manual comparison of the complete pg_policies.qual and roles against
  -- supabase/migrations/0006_player_cms.sql lines 444-473 remains required.
  declare
    v_storage_delete_roles name[];
    v_storage_delete_qual text;
    v_storage_delete_qual_norm text;
    v_storage_delete_qual_compact text;
  begin
    select p.roles, p.qual
      into v_storage_delete_roles, v_storage_delete_qual
    from pg_policies p
    where p.schemaname = 'storage'
      and p.tablename = 'objects'
      and p.policyname = 'Staff can delete unregistered module uploads'
      and p.cmd = 'DELETE'
    limit 1;

    -- Normalize for pg_policies formatting differences (casts, extra parens around
    -- auth.uid(), whitespace). This remains marker-based structural validation.
    v_storage_delete_qual_norm := lower(coalesce(v_storage_delete_qual, ''));
    v_storage_delete_qual_norm := regexp_replace(v_storage_delete_qual_norm, '\s+', '', 'g');
    -- Remove PostgreSQL casts explicitly, including array casts such as ::text[].
    v_storage_delete_qual_norm := regexp_replace(v_storage_delete_qual_norm, '::[a-z_][a-z0-9_ ]*(\[\])?', '', 'g');
    v_storage_delete_qual_norm := replace(v_storage_delete_qual_norm, '(auth.uid())', 'auth.uid()');
    v_storage_delete_qual_norm := replace(v_storage_delete_qual_norm, '=any(array[', 'in(');
    v_storage_delete_qual_norm := replace(v_storage_delete_qual_norm, '])', ')');

    -- Compact form also removes non-semantic parentheses for branch-shape checks.
    v_storage_delete_qual_compact := regexp_replace(v_storage_delete_qual_norm, '[()]', '', 'g');

    if v_storage_delete_qual is null
      or v_storage_delete_roles is null
      or v_storage_delete_roles <> array['authenticated']::name[]
      or v_storage_delete_qual_norm not like '%bucket_id=''efcc-media''%'
      or v_storage_delete_qual_norm not like '%split_part(name,''/'',2)=auth.uid()%'
      or v_storage_delete_qual_norm not like '%split_part(name,''/'',3)~%'
      or v_storage_delete_qual_norm not like '%0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}%'
      or v_storage_delete_qual_norm not like '%(jpg|png|webp)%'
      or v_storage_delete_qual_norm not like '%split_part(name,''/'',4)=''''%'
      or v_storage_delete_qual_norm not like '%split_part(name,''/'',1)<>''team''%'
      or v_storage_delete_qual_norm not like '%has_staff_role(array[''super_admin'',''admin'',''media_manager''%'
      or v_storage_delete_qual_norm not like '%has_staff_role(array[''editor''%'
      or v_storage_delete_qual_norm not like '%[0-9]{4}-[0-9]{2}-[0-9]{2}%'
      or v_storage_delete_qual_norm not like '%''news''%'
      or v_storage_delete_qual_norm not like '%''matches''%'
      or v_storage_delete_qual_norm not like '%''club''%'
      or v_storage_delete_qual_norm not like '%''honours''%'
      or v_storage_delete_qual_norm not like '%''store''%'
      or (
        v_storage_delete_qual_norm not like '%notexists%'
        and v_storage_delete_qual_norm not like '%not(exists%'
      )
      or v_storage_delete_qual_norm not like '%media_items%'
      or (
        v_storage_delete_qual_norm not like '%storage_path=objects.name%'
        and v_storage_delete_qual_norm not like '%storage_path=name%'
      )
      -- Separate role/folder restrictions: manager branch must allow store/date/module folders;
      -- editor branch must allow only the four module folders. These are structural
      -- checks only; the full qual/roles still require manual comparison to 0006:444-473.
      or v_storage_delete_qual_compact not like '%has_staff_rolearray[''super_admin'',''admin'',''media_manager''%split_partname,''/'',1~''^[0-9]{4}-[0-9]{2}-[0-9]{2}$''%''store''%'
      or v_storage_delete_qual_compact not like '%has_staff_rolearray[''editor''%split_partname,''/'',1in''news'',''matches'',''club'',''honours''%'
    then
      raise exception using
        message = 'Precondition failed: baseline policy "Staff can delete unregistered module uploads" is missing required staging-baseline safeguards or is materially different',
        detail = format('roles=%s; qual=%s', coalesce(v_storage_delete_roles::text, '<null>'), coalesce(v_storage_delete_qual, '<null>')),
        hint = 'Manual comparison of complete pg_policies.qual and roles against supabase/migrations/0006_player_cms.sql lines 444-473 is required; this catalog check is structural only and not proof of semantic equivalence.';
    end if;
  end;

end;
$$;

-- 1) Expand usage_scope CHECK to the complete application scope set.
--    This is required because the News upload code inserts usage_scope='news_content'.
--    We include all eight app-used scopes to avoid narrowing/breaking other modules.
--    The existing constraint is only dropped after preconditions pass.
alter table public.media_items
  drop constraint if exists media_items_usage_scope_check;

alter table public.media_items
  add constraint media_items_usage_scope_check
  check (usage_scope in (
    'library',
    'news_content',
    'player_photo',
    'team_staff_photo',
    'club_content',
    'club_official_photo',
    'club_history_photo',
    'honour_photo'
  ));

-- 2) Replace News attachment helper to accept library and news_content.
--    Preserves existing security predicates and security settings.
create or replace function public.can_attach_own_news_upload(
  p_news_id uuid,
  p_media_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    auth.uid() is not null
    and public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
    and exists (
      select 1
      from public.news n
      where n.id = p_news_id
    )
    and exists (
      select 1
      from public.media_items m
      where m.id = p_media_id
        and m.usage_scope in ('library', 'news_content')
        and m.media_type = 'image'
        and m.published = false
        and m.uploaded_by = auth.uid()
        and split_part(m.storage_path, '/', 1) = 'news'
    );
$function$;

alter function public.can_attach_own_news_upload(uuid, uuid) owner to postgres;
revoke all on function public.can_attach_own_news_upload(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.can_attach_own_news_upload(uuid, uuid)
  to authenticated, service_role, postgres;

-- 3) Add narrowly scoped INSERT policy for unpublished News content media only.
--    The existing library INSERT policy "Media staff can insert library media" is preserved
--    unchanged. This new policy does not apply to library.
drop policy if exists "News staff can insert own news content media" on public.media_items;
create policy "News staff can insert own news content media"
on public.media_items
for insert
to authenticated
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and uploaded_by = auth.uid()
  and media_type = 'image'
  and published = false
  and usage_scope = 'news_content'
  and split_part(storage_path, '/', 2) = auth.uid()::text
  and storage_path ~ '^news/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
);

-- 4) Add narrowly scoped SELECT policy so News staff can read their own unpublished
--    news_content image records. This is required for the Storage preview policy's
--    media_items lookup under RLS. Existing library SELECT policies remain unchanged.
drop policy if exists "News staff can read own unpublished news content media" on public.media_items;
create policy "News staff can read own unpublished news content media"
on public.media_items
for select
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and uploaded_by = auth.uid()
  and media_type = 'image'
  and published = false
  and usage_scope = 'news_content'
  and split_part(storage_path, '/', 2) = auth.uid()::text
  and storage_path ~ '^news/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
);

-- 5) Add a separate Storage SELECT policy for unpublished News content media.
--    The existing baseline policy "Editors can preview own unpublished module media"
--    is intentionally preserved unchanged (library-only behavior/editor permissions).
--    No anonymous/public access is granted.
drop policy if exists "News staff can preview own unpublished news content media" on storage.objects;
create policy "News staff can preview own unpublished news content media"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'efcc-media'
  and public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and name ~ '^news/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
  and split_part(name, '/', 2) = auth.uid()::text
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and m.usage_scope = 'news_content'
      and m.media_type = 'image'
      and m.published = false
      and m.uploaded_by = auth.uid()
  )
);

-- 6) Narrow SECURITY DEFINER helper for News content cleanup reference checks.
--    Reference lookups against news/news_media_attachments/players can be affected by
--    caller RLS; this helper performs only the unassociated-reference checks safely.
--    It is intentionally narrow and restricted to the intended cleanup policy use.
create or replace function public.news_content_media_is_unassociated(
  p_media_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.media_items m
    where m.id = p_media_id
      and m.usage_scope = 'news_content'
      and m.media_type = 'image'
      and m.published = false
      and m.uploaded_by = auth.uid()
      and split_part(m.storage_path, '/', 1) = 'news'
      and split_part(m.storage_path, '/', 2) = auth.uid()::text
      and m.storage_path ~ '^news/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
  )
  and not exists (
    select 1
    from public.news n
    where position(p_media_id::text in coalesce(n.body, '')) > 0
       or position(('/api/news-media/' || p_media_id::text) in coalesce(n.featured_image, '')) > 0
  )
  and not exists (
    select 1
    from public.news_media_attachments nma
    where nma.media_id = p_media_id
  )
  and not exists (
    select 1
    from public.players p
    where p.photo_media_id = p_media_id
  );
$function$;

alter function public.news_content_media_is_unassociated(uuid) owner to postgres;
revoke all on function public.news_content_media_is_unassociated(uuid)
  from public, anon, authenticated;
grant execute on function public.news_content_media_is_unassociated(uuid)
  to authenticated, service_role, postgres;

-- 7) Add a separate DELETE policy for unpublished unassociated News content media.
--    The existing baseline policy "News staff can clean up own unassociated draft uploads"
--    is intentionally preserved unchanged (library-only behavior).
--    This policy applies only to news_content and preserves ownership/role/unpublished/
--    image/News-path checks. Reference checks are delegated to the narrow SECURITY
--    DEFINER helper to avoid caller-RLS false negatives.
drop policy if exists "News staff can clean up own unassociated news content media" on public.media_items;
create policy "News staff can clean up own unassociated news content media"
on public.media_items
for delete
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and uploaded_by = auth.uid()
  and media_type = 'image'
  and usage_scope = 'news_content'
  and published = false
  and split_part(storage_path, '/', 1) = 'news'
  and split_part(storage_path, '/', 2) = auth.uid()::text
  and storage_path ~ '^news/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
  and public.news_content_media_is_unassociated(id)
);

commit;


