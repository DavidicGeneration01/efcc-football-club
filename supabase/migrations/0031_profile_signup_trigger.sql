insert into public.profiles (id, display_name)
select
  u.id,
  coalesce(
    nullif(btrim(coalesce(u.raw_user_meta_data->>'display_name', '')), ''),
    nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Customer'
  )
from auth.users u
where not exists (
  select 1
  from public.profiles p
  where p.id = u.id
);

create or replace function public.handle_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(btrim(coalesce(new.raw_user_meta_data->>'display_name', '')), ''),
      nullif(btrim(coalesce(new.raw_user_meta_data->>'full_name', '')), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Customer'
    )
  )
  on conflict (id) do nothing;
exception
  when others then
    raise warning 'handle_auth_user_profile failed for user %: % (%)',
      new.id,
      SQLERRM,
      SQLSTATE;
  return new;
end;
$function$;

alter function public.handle_auth_user_profile() owner to postgres;
revoke all on function public.handle_auth_user_profile() from public, anon, authenticated;

drop trigger if exists on_auth_user_create_profile on auth.users;
create trigger on_auth_user_create_profile
after insert on auth.users
for each row
execute function public.handle_auth_user_profile();
