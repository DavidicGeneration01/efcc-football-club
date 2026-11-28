begin;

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
        and m.usage_scope = 'library'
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
  to authenticated;

drop policy if exists "Staff can attach own news uploads"
  on public.news_media_attachments;

create policy "Staff can attach own news uploads"
on public.news_media_attachments
for insert
to authenticated
with check (
  public.can_attach_own_news_upload(news_id, media_id)
);

commit;
