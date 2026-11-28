begin;

drop policy if exists "Staff can attach own news uploads"
  on public.news_media_attachments;

create policy "Staff can attach own news uploads"
on public.news_media_attachments
for insert
to authenticated
with check (
  public.can_attach_own_news_upload(
    news_media_attachments.news_id,
    news_media_attachments.media_id
  )
);

commit;
