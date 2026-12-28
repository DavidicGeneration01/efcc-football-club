\set ON_ERROR_STOP on
\if :{?EFCC_LOCAL_TEST_APPROVED}
\else
\echo 'Draft disabled. Review README.md, then explicitly set EFCC_LOCAL_TEST_APPROVED.'
\quit 3
\endif

BEGIN;

DO $local_guard$
DECLARE
  server_addr inet := inet_server_addr();
BEGIN
  IF current_database() <> 'efcc_store_test' THEN
    RAISE EXCEPTION 'Local test script is restricted to efcc_store_test';
  END IF;
  IF server_addr IS NULL
     OR server_addr NOT IN (inet '127.0.0.1', inet '::1') THEN
    RAISE EXCEPTION 'Local test script requires a loopback PostgreSQL connection';
  END IF;
  IF inet_server_port() IS DISTINCT FROM 5432 THEN
    RAISE EXCEPTION 'Local test script requires PostgreSQL port 5432';
  END IF;
  IF to_regclass('public.league_standings') IS NULL
     OR to_regprocedure('public.validate_league_fixture()') IS NULL
     OR to_regclass('public.competition_teams') IS NULL THEN
    RAISE EXCEPTION 'Run the match-centre prerequisite draft before these tests';
  END IF;
END;
$local_guard$;

SELECT (:'EFCC_LOCAL_TEST_APPROVED' = '1')::text AS efcc_local_test_approved \gset
\if :efcc_local_test_approved
\else
\echo 'EFCC_LOCAL_TEST_APPROVED must be exactly 1.'
\quit 3
\endif

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('90000000-0000-4000-8000-000000000001', 'staff@example.invalid', '{"display_name":"Synthetic Staff"}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
VALUES ('90000000-0000-4000-8000-000000000001', 'admin')
ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role;

INSERT INTO public.teams (id, name, slug, short_name, is_active)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'Synthetic Alpha', 'synthetic-alpha', 'Alpha', true),
  ('10000000-0000-4000-8000-000000000002', 'Synthetic Bravo', 'synthetic-bravo', 'Bravo', true),
  ('10000000-0000-4000-8000-000000000003', 'Synthetic Charlie', 'synthetic-charlie', 'Charlie', true),
  ('10000000-0000-4000-8000-000000000004', 'Synthetic Delta', 'synthetic-delta', 'Delta', true),
  ('10000000-0000-4000-8000-000000000005', 'Synthetic Inactive', 'synthetic-inactive', 'Inactive', false);

INSERT INTO public.competitions (
  id, name, slug, season, competition_type, standings_mode,
  publication_status, published_at
)
VALUES
  ('20000000-0000-4000-8000-000000000001', 'Synthetic League A', 'synthetic-league-a', 'Test Season', 'league', 'automatic', 'published', now()),
  ('20000000-0000-4000-8000-000000000002', 'Synthetic League B', 'synthetic-league-b', 'Test Season', 'league', 'automatic', 'published', now());

INSERT INTO public.competition_groups (id, competition_id, name, division, centre)
VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Synthetic Group A', 'Test Division', 'Test Centre'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Synthetic Group B', 'Test Division', 'Test Centre');

INSERT INTO public.competition_teams (competition_group_id, team_id, registration_status)
VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'confirmed'),
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'confirmed'),
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'confirmed'),
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 'confirmed'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'confirmed');

-- Successful fixture inserts and standings data.
INSERT INTO public.matches (
  id, opponent, competition, venue, kickoff_at, home_away,
  efcc_score, opponent_score, status, published, competition_id,
  home_team_id, away_team_id, competition_group_id, home_score, away_score,
  publication_status, published_at
)
VALUES
  ('40000000-0000-4000-8000-000000000001', 'Synthetic Bravo', 'Synthetic League A', 'Test Ground', now(), 'home', 2, 1, 'full_time', true,
   '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 2, 1, 'published', now()),
  ('40000000-0000-4000-8000-000000000002', 'Synthetic Charlie', 'Synthetic League A', 'Test Ground', now(), 'home', 1, 1, 'full_time', true,
   '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001', 1, 1, 'published', now()),
  ('40000000-0000-4000-8000-000000000003', 'Synthetic Charlie', 'Synthetic League A', 'Test Ground', now(), 'home', 0, 3, 'full_time', true,
   '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001', 0, 3, 'published', now()),
  ('40000000-0000-4000-8000-000000000004', 'Synthetic Alpha', 'Synthetic League A', 'Test Ground', now(), 'home', NULL, NULL, 'upcoming', true,
   '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', NULL, NULL, 'published', now());

DO $fixture_validation$
DECLARE
  rejected boolean;
  rejection_message text;
BEGIN
  -- Withdrawn registration must reject a newly inserted fixture.
  UPDATE public.competition_teams
  SET registration_status = 'withdrawn'
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000001';
  rejected := false;
  BEGIN
    INSERT INTO public.matches (
      opponent, status, competition_id, home_team_id, away_team_id,
      competition_group_id
    )
    VALUES (
      'Synthetic Bravo', 'upcoming', '20000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000001'
    );
  EXCEPTION WHEN OTHERS THEN
    rejected := true;
    rejection_message := SQLERRM;
  END;
  IF NOT rejected OR rejection_message <> 'The home club is not registered in this competition group' THEN
    RAISE EXCEPTION 'Withdrawn home registration test failed: %', rejection_message;
  END IF;
  UPDATE public.competition_teams
  SET registration_status = 'confirmed'
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000001';

  -- A group belonging to another competition must be rejected.
  rejected := false;
  BEGIN
    INSERT INTO public.matches (
      opponent, status, competition_id, home_team_id, away_team_id,
      competition_group_id
    )
    VALUES (
      'Synthetic Delta', 'upcoming', '20000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000004',
      '10000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000002'
    );
  EXCEPTION WHEN OTHERS THEN
    rejected := true;
    rejection_message := SQLERRM;
  END;
  IF NOT rejected OR rejection_message <> 'The fixture competition does not match its competition group' THEN
    RAISE EXCEPTION 'Mismatched competition test failed: %', rejection_message;
  END IF;

  -- Self-fixtures must be rejected.
  rejected := false;
  BEGIN
    INSERT INTO public.matches (
      opponent, status, competition_id, home_team_id, away_team_id,
      competition_group_id
    )
    VALUES (
      'Synthetic Alpha', 'upcoming', '20000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000001'
    );
  EXCEPTION WHEN OTHERS THEN
    rejected := true;
    rejection_message := SQLERRM;
  END;
  IF NOT rejected OR rejection_message <> 'A club cannot play against itself' THEN
    RAISE EXCEPTION 'Self-fixture test failed: %', rejection_message;
  END IF;

  -- Legacy EFCC fixture IDs (home, away and group) all NULL remain valid.
  INSERT INTO public.matches (
    opponent, status, competition_id, home_team_id, away_team_id,
    competition_group_id
  )
  VALUES ('Legacy Synthetic Opponent', 'upcoming', NULL, NULL, NULL, NULL);

  -- Updates are validated too: withdrawn registrations cannot be assigned by
  -- changing an existing fixture.
  UPDATE public.competition_teams
  SET registration_status = 'withdrawn'
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000002';
  rejected := false;
  BEGIN
    UPDATE public.matches
    SET away_team_id = '10000000-0000-4000-8000-000000000002'
    WHERE id = '40000000-0000-4000-8000-000000000001';
  EXCEPTION WHEN OTHERS THEN
    rejected := true;
    rejection_message := SQLERRM;
  END;
  IF NOT rejected OR rejection_message <> 'The away club is not registered in this competition group' THEN
    RAISE EXCEPTION 'Withdrawn update test failed: %', rejection_message;
  END IF;
  UPDATE public.competition_teams
  SET registration_status = 'confirmed'
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000002';
END;
$fixture_validation$;

DO $standings_assertions$
DECLARE
  alpha record;
  bravo record;
  charlie record;
  delta record;
  withdrawn_alpha record;
BEGIN
  SELECT * INTO alpha FROM public.league_standings
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000001';
  SELECT * INTO bravo FROM public.league_standings
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000002';
  SELECT * INTO charlie FROM public.league_standings
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000003';
  SELECT * INTO delta FROM public.league_standings
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000004';

  IF alpha.played <> 2 OR alpha.won <> 1 OR alpha.lost <> 1
     OR alpha.goals_for <> 2 OR alpha.goals_against <> 4
     OR alpha.goal_difference <> -2 OR alpha.points <> 3 THEN
    RAISE EXCEPTION 'Alpha standings calculation differs from recovered view';
  END IF;
  IF bravo.played <> 2 OR bravo.drawn <> 1 OR bravo.lost <> 1
     OR bravo.goals_for <> 2 OR bravo.goals_against <> 3
     OR bravo.points <> 1 THEN
    RAISE EXCEPTION 'Bravo standings calculation differs from recovered view';
  END IF;
  IF charlie.played <> 2 OR charlie.won <> 1 OR charlie.drawn <> 1
     OR charlie.goals_for <> 4 OR charlie.goals_against <> 1
     OR charlie.goal_difference <> 3 OR charlie.points <> 4 THEN
    RAISE EXCEPTION 'Charlie standings calculation differs from recovered view';
  END IF;
  IF charlie."position" <> 1 OR alpha."position" <> 2
     OR bravo."position" <> 3 OR delta."position" <> 4 THEN
    RAISE EXCEPTION 'Standings rank order differs from recovered view';
  END IF;
  IF delta.played <> 0 OR delta.points <> 0 THEN
    RAISE EXCEPTION 'Registered team with no results must have zero totals';
  END IF;

  -- The recovered view joins registrations but does not exclude withdrawn
  -- status. This records, rather than repairs, that behavior.
  UPDATE public.competition_teams
  SET registration_status = 'withdrawn'
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000001';
  SELECT * INTO withdrawn_alpha FROM public.league_standings
  WHERE competition_group_id = '30000000-0000-4000-8000-000000000001'
    AND team_id = '10000000-0000-4000-8000-000000000001';
  IF withdrawn_alpha.played <> 2 OR withdrawn_alpha.points <> 3 THEN
    RAISE EXCEPTION 'Recovered view behavior for a withdrawn registration changed';
  END IF;
END;
$standings_assertions$;

DO $main_acl_assertions$
DECLARE
  expected record;
  privilege_name text;
BEGIN
  FOR expected IN
    SELECT * FROM (VALUES
      ('anon', 'competitions', ARRAY[]::text[]),
      ('authenticated', 'competitions', ARRAY['INSERT', 'DELETE']::text[]),
      ('anon', 'matches', ARRAY['SELECT']::text[]),
      ('authenticated', 'matches', ARRAY['SELECT', 'INSERT', 'DELETE']::text[])
    ) AS acl(role_name, table_name, granted_privileges)
  LOOP
    FOREACH privilege_name IN ARRAY ARRAY[
      'SELECT', 'INSERT', 'UPDATE', 'DELETE',
      'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'
    ]
    LOOP
      IF has_table_privilege(
        expected.role_name,
        'public.' || expected.table_name,
        privilege_name
      ) IS DISTINCT FROM (privilege_name = ANY(expected.granted_privileges)) THEN
        RAISE EXCEPTION
          'Unexpected effective % privilege for role % on public.%',
          privilege_name, expected.role_name, expected.table_name;
      END IF;
    END LOOP;
  END LOOP;
END;
$main_acl_assertions$;

-- Public query failure is expected when the invoker lacks SELECT on
-- competitions. This must be reviewed as a known Main issue, not fixed here.
SET LOCAL ROLE anon;
DO $invoker_view_permission$
DECLARE
  denied boolean := false;
BEGIN
  BEGIN
    PERFORM 1 FROM public.league_standings LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    denied := true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'Expected invoker-view access to expose the missing competitions SELECT grant';
  END IF;
END;
$invoker_view_permission$;
RESET ROLE;

SET LOCAL ROLE anon;
DO $team_rls$
DECLARE
  visible_count bigint;
  visible_match_count bigint;
BEGIN
  SELECT count(*) INTO visible_count FROM public.teams;
  IF visible_count <> 4 THEN
    RAISE EXCEPTION 'Active-team RLS policy should expose four active synthetic teams';
  END IF;
  SELECT count(*) INTO visible_match_count
  FROM public.matches
  WHERE id::text LIKE '40000000-%';
  IF visible_match_count <> 4 THEN
    RAISE EXCEPTION 'Published-match RLS policy should expose four published synthetic matches';
  END IF;
END;
$team_rls$;
RESET ROLE;

ROLLBACK;
