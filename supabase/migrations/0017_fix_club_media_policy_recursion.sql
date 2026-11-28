begin;

-- Bypasses RLS on media_items so club policies no longer loop back into it.
create or replace function public.is_club_image_media(
  p_media_id uuid,
  p_scopes text[]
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
      and m.media_type = 'image'
      and m.usage_scope = any (p_scopes)
  );
$function$;

revoke all on function public.is_club_image_media(uuid, text[]) from public, anon;
grant execute on function public.is_club_image_media(uuid, text[]) to authenticated;

drop policy if exists "Club staff can manage club officials" on public.club_officials;
create policy "Club staff can manage club officials"
on public.club_officials
for all
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and (
    portrait_media_id is null
    or public.is_club_image_media(portrait_media_id,
         array['club_official_photo', 'club_content'])
  )
);

drop policy if exists "Club staff can manage club history media" on public.club_history_media;
create policy "Club staff can manage club history media"
on public.club_history_media
for all
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and public.is_club_image_media(media_id,
        array['club_history_photo', 'club_content'])
);

drop policy if exists "Staff manage trophies" on public.trophies;
create policy "Staff manage trophies"
on public.trophies
for all
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and (
    photo_media_id is null
    or public.is_club_image_media(photo_media_id,
         array['honour_photo', 'club_content'])
  )
);

commit;
