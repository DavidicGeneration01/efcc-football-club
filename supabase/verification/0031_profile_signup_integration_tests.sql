-- Rollback-only integration test for the auth.users profile trigger.
-- This inserts a temporary auth user and profile; it is not read-only.
begin;

do $fixture_guard$
begin
  if exists (
    select 1
    from auth.users
    where id = '40000000-0000-4000-8000-000000000031'
       or email = '0031-profile-trigger@example.invalid'
  ) or exists (
    select 1
    from public.profiles
    where id = '40000000-0000-4000-8000-000000000031'
  ) then
    raise exception 'A 0031 integration-test fixture is already in use.';
  end if;
end;
$fixture_guard$;

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values (
  '40000000-0000-4000-8000-000000000031',
  'authenticated',
  'authenticated',
  '0031-profile-trigger@example.invalid',
  '',
  now(),
  '{}'::jsonb,
  '{"display_name":"0031 Trigger Fixture"}'::jsonb,
  now(),
  now()
);

do $profile_trigger_test$
begin
  if not exists (
    select 1
    from public.profiles
    where id = '40000000-0000-4000-8000-000000000031'
      and display_name = '0031 Trigger Fixture'
  ) then
    raise exception 'The auth.users trigger did not create the matching profile';
  end if;
end;
$profile_trigger_test$;

rollback;
