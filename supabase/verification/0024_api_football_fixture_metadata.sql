-- Run after 0024_api_football_fixture_metadata.sql.
-- Confirms the existing matches RLS boundary and new safe-column grants.
do $verification$
begin
  if not (
    select relrowsecurity
    from pg_class
    where oid = 'public.matches'::regclass
  ) then
    raise exception 'RLS must remain enabled on public.matches';
  end if;

  if not has_column_privilege('anon', 'public.matches', 'api_football_fixture_id', 'select')
    or not has_column_privilege('anon', 'public.matches', 'api_football_home_team_id', 'select')
    or not has_column_privilege('anon', 'public.matches', 'api_football_away_team_id', 'select') then
    raise exception 'Public lineup retrieval requires SELECT on the provider mapping columns';
  end if;

  if has_column_privilege('anon', 'public.matches', 'api_football_fixture_id', 'update')
    or has_column_privilege('anon', 'public.matches', 'api_football_home_team_id', 'update')
    or has_column_privilege('anon', 'public.matches', 'api_football_away_team_id', 'update') then
    raise exception 'Anonymous users must not be able to update provider mappings';
  end if;

  if not has_column_privilege('authenticated', 'public.matches', 'api_football_fixture_id', 'update')
    or not has_column_privilege('authenticated', 'public.matches', 'api_football_home_team_id', 'update')
    or not has_column_privilege('authenticated', 'public.matches', 'api_football_away_team_id', 'update') then
    raise exception 'Authenticated staff updates require provider mapping column grants';
  end if;
end;
$verification$;
