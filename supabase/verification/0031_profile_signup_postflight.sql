do $verification$
begin
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'handle_auth_user_profile'
      and p.prosecdef = true
  ) then
    raise exception 'The SECURITY DEFINER profile trigger function is missing';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth'
      and c.relname = 'users'
      and t.tgname = 'on_auth_user_create_profile'
      and not t.tgisinternal
  ) then
    raise exception 'The auth.users profile signup trigger is missing';
  end if;

  if exists (
    select 1
    from auth.users u
    where not exists (
      select 1
      from public.profiles p
      where p.id = u.id
    )
  ) then
    raise exception 'One or more auth.users rows are missing a public.profiles row';
  end if;
end;
$verification$;
