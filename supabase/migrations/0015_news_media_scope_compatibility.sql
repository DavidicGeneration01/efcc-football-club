begin;

-- Forward-only staging compatibility fix for News media attachment scope.
-- Targets confirmed staging baseline:
--   media_items_usage_scope_check allows ('library', 'player_photo')
--   can_attach_own_news_upload(uuid, uuid) requires media_items.usage_scope = 'library'
-- Narrows scope to News workflow compatibility only; does not add club/honours/staff scopes.

alter table public.media_items
  drop constraint if exists media_items_usage_scope_check;

alter table public.media_items
  add constraint media_items_usage_scope_check
  check (usage_scope in ('library', 'player_photo', 'news_content'));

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
      from public.news as n
      where n.id = p_news_id
    )
    and exists (
      select 1
      from public.media_items as m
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

commit;
