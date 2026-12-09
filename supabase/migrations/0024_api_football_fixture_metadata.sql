begin;

alter table public.matches
  add column api_football_fixture_id integer,
  add column api_football_home_team_id integer,
  add column api_football_away_team_id integer,
  add constraint matches_api_football_fixture_id_check
    check (api_football_fixture_id is null or api_football_fixture_id > 0),
  add constraint matches_api_football_home_team_id_check
    check (api_football_home_team_id is null or api_football_home_team_id > 0),
  add constraint matches_api_football_away_team_id_check
    check (api_football_away_team_id is null or api_football_away_team_id > 0),
  add constraint matches_api_football_mapping_check
    check (
      (
        api_football_fixture_id is null
        and api_football_home_team_id is null
        and api_football_away_team_id is null
      )
      or (
        api_football_fixture_id is not null
        and api_football_home_team_id is not null
        and api_football_away_team_id is not null
        and api_football_home_team_id <> api_football_away_team_id
      )
    );

create unique index matches_api_football_fixture_id_uidx
  on public.matches (api_football_fixture_id)
  where api_football_fixture_id is not null;

grant select (
  api_football_fixture_id, api_football_home_team_id, api_football_away_team_id
) on table public.matches to anon, authenticated;
grant update (
  api_football_fixture_id, api_football_home_team_id, api_football_away_team_id
) on table public.matches to authenticated;

commit;
