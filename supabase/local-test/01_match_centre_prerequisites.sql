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
  IF to_regclass('public.matches') IS NULL
     OR to_regclass('public.media_items') IS NULL
     OR to_regclass('public.video_library_items') IS NULL
     OR to_regclass('public.players') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Apply migrations through 0019 before this prerequisite draft';
  END IF;
  IF to_regprocedure('public.validate_league_fixture()') IS NOT NULL THEN
    RAISE EXCEPTION 'Existing fixture validator found; refusing to replace it';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('competitions'), ('competition_groups'), ('competition_teams'),
      ('teams'), ('league_standings')
    ) AS expected(name)
    WHERE to_regclass('public.' || expected.name) IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'A recovered prerequisite already exists; refusing to overwrite it';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'matches'
      AND column_name IN ('created_by', 'updated_by')
  ) THEN
    RAISE EXCEPTION 'Matches is not in the expected pre-0020 state';
  END IF;
END;
$local_guard$;

SELECT (:'EFCC_LOCAL_TEST_APPROVED' = '1')::text AS efcc_local_test_approved \gset
\if :efcc_local_test_approved
\else
\echo 'EFCC_LOCAL_TEST_APPROVED must be exactly 1.'
\quit 3
\endif

CREATE TABLE public.teams (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text,
  short_name text,
  logo_media_id uuid,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teams_pkey PRIMARY KEY (id),
  CONSTRAINT teams_slug_key UNIQUE (slug)
);

CREATE TABLE public.competitions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz DEFAULT now(),
  slug text NOT NULL,
  season text,
  competition_type text NOT NULL DEFAULT 'other',
  standings_mode text NOT NULL DEFAULT 'manual',
  publication_status text NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT competitions_pkey PRIMARY KEY (id),
  CONSTRAINT competitions_name_key UNIQUE (name),
  CONSTRAINT competitions_type_check
    CHECK (competition_type IN ('league', 'cup', 'friendly', 'other')),
  CONSTRAINT competitions_standings_check
    CHECK (standings_mode IN ('manual', 'automatic')),
  CONSTRAINT competitions_publication_check
    CHECK (publication_status IN ('draft', 'published', 'archived'))
);

CREATE UNIQUE INDEX competitions_slug_unique
  ON public.competitions (slug);

CREATE TABLE public.competition_groups (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL,
  name text NOT NULL,
  division text,
  centre text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competition_groups_pkey PRIMARY KEY (id),
  CONSTRAINT competition_groups_competition_id_fkey
    FOREIGN KEY (competition_id)
    REFERENCES public.competitions(id) ON DELETE CASCADE,
  CONSTRAINT competition_groups_competition_id_name_key
    UNIQUE (competition_id, name)
);

CREATE TABLE public.competition_teams (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  competition_group_id uuid NOT NULL,
  team_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  registration_status text NOT NULL DEFAULT 'provisional',
  CONSTRAINT competition_teams_pkey PRIMARY KEY (id),
  CONSTRAINT competition_teams_competition_group_id_fkey
    FOREIGN KEY (competition_group_id)
    REFERENCES public.competition_groups(id) ON DELETE CASCADE,
  CONSTRAINT competition_teams_team_id_fkey
    FOREIGN KEY (team_id)
    REFERENCES public.teams(id) ON DELETE CASCADE,
  CONSTRAINT competition_teams_competition_group_id_team_id_key
    UNIQUE (competition_group_id, team_id),
  CONSTRAINT competition_teams_registration_status_check
    CHECK (registration_status IN ('provisional', 'confirmed', 'withdrawn'))
);

ALTER TABLE public.matches
  ADD COLUMN competition_id uuid,
  ADD COLUMN match_summary text NOT NULL DEFAULT '',
  ADD COLUMN opponent_crest_media_id uuid,
  ADD COLUMN highlight_video_item_id uuid,
  ADD COLUMN efcc_formation text,
  ADD COLUMN opponent_formation text,
  ADD COLUMN featured_fixture boolean NOT NULL DEFAULT false,
  ADD COLUMN featured_result boolean NOT NULL DEFAULT false,
  ADD COLUMN publication_status text NOT NULL DEFAULT 'draft',
  ADD COLUMN scheduled_publish_at timestamptz,
  ADD COLUMN published_at timestamptz,
  ADD COLUMN home_team_id uuid,
  ADD COLUMN away_team_id uuid,
  ADD COLUMN competition_group_id uuid,
  ADD COLUMN home_score integer,
  ADD COLUMN away_score integer;

ALTER TABLE public.matches
  ADD CONSTRAINT matches_home_score_nonnegative
    CHECK (home_score IS NULL OR home_score >= 0),
  ADD CONSTRAINT matches_away_score_nonnegative
    CHECK (away_score IS NULL OR away_score >= 0),
  ADD CONSTRAINT matches_score_pair_check
    CHECK (
      (home_score IS NULL AND away_score IS NULL)
      OR (home_score IS NOT NULL AND away_score IS NOT NULL)
    ),
  ADD CONSTRAINT matches_different_teams_check
    CHECK (home_team_id IS NULL OR home_team_id <> away_team_id),
  ADD CONSTRAINT matches_team_fixture_fields_check
    CHECK (
      (home_team_id IS NULL AND away_team_id IS NULL AND competition_group_id IS NULL)
      OR (home_team_id IS NOT NULL AND away_team_id IS NOT NULL AND competition_group_id IS NOT NULL)
    ),
  ADD CONSTRAINT matches_completed_fixture_scores_check
    CHECK (
      status <> 'full_time'
      OR home_team_id IS NULL
      OR (home_score IS NOT NULL AND away_score IS NOT NULL)
    ),
  ADD CONSTRAINT matches_publication_status_check
    CHECK (publication_status IN ('draft', 'scheduled', 'published', 'archived')),
  ADD CONSTRAINT matches_away_team_id_fkey
    FOREIGN KEY (away_team_id) REFERENCES public.teams(id) ON DELETE RESTRICT,
  ADD CONSTRAINT matches_competition_group_id_fkey
    FOREIGN KEY (competition_group_id)
    REFERENCES public.competition_groups(id) ON DELETE RESTRICT,
  ADD CONSTRAINT matches_competition_id_fkey
    FOREIGN KEY (competition_id) REFERENCES public.competitions(id),
  ADD CONSTRAINT matches_home_team_id_fkey
    FOREIGN KEY (home_team_id) REFERENCES public.teams(id) ON DELETE RESTRICT;

CREATE INDEX matches_home_team_idx ON public.matches (home_team_id);
CREATE INDEX matches_away_team_idx ON public.matches (away_team_id);
CREATE INDEX matches_group_idx ON public.matches (competition_group_id);

ALTER TABLE public.teams OWNER TO postgres;
ALTER TABLE public.competitions OWNER TO postgres;
ALTER TABLE public.competition_groups OWNER TO postgres;
ALTER TABLE public.competition_teams OWNER TO postgres;

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read active teams"
ON public.teams FOR SELECT TO anon, authenticated
USING (is_active = true);
CREATE POLICY "Staff manage teams"
ON public.teams FOR ALL TO authenticated
USING (public.has_staff_role(ARRAY['super_admin'::text, 'admin'::text, 'editor'::text]))
WITH CHECK (public.has_staff_role(ARRAY['super_admin'::text, 'admin'::text, 'editor'::text]));

CREATE POLICY "Public can read published competitions"
ON public.competitions FOR SELECT TO anon, authenticated
USING (publication_status = 'published'::text);
CREATE POLICY "Staff manage competitions"
ON public.competitions FOR ALL TO authenticated
USING (public.has_staff_role(ARRAY['super_admin'::text, 'admin'::text, 'editor'::text]))
WITH CHECK (public.has_staff_role(ARRAY['super_admin'::text, 'admin'::text, 'editor'::text]));

CREATE POLICY "Public can read competition groups"
ON public.competition_groups FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.competitions c
    WHERE c.id = competition_groups.competition_id
      AND c.publication_status = 'published'::text
  )
);
CREATE POLICY "Staff manage competition groups"
ON public.competition_groups FOR ALL TO authenticated
USING (public.has_staff_role(ARRAY['super_admin'::text, 'admin'::text, 'editor'::text]))
WITH CHECK (public.has_staff_role(ARRAY['super_admin'::text, 'admin'::text, 'editor'::text]));

CREATE POLICY "Public can read registered competition teams"
ON public.competition_teams FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.competition_groups cg
    JOIN public.competitions c ON c.id = cg.competition_id
    WHERE cg.id = competition_teams.competition_group_id
      AND c.publication_status = 'published'::text
  )
);
CREATE POLICY "Staff manage competition registrations"
ON public.competition_teams FOR ALL TO authenticated
USING (public.has_staff_role(ARRAY['super_admin'::text, 'admin'::text, 'editor'::text]))
WITH CHECK (public.has_staff_role(ARRAY['super_admin'::text, 'admin'::text, 'editor'::text]));

-- These policies already exist on matches from 0001. Match every attribute
-- checked by migration 0020 before committing this local bridge.
DO $match_policy_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'matches'
      AND policyname = 'Staff manage matches'
      AND permissive = 'PERMISSIVE'
      AND cmd = 'ALL'
      AND roles = ARRAY['authenticated']::name[]
      AND qual = 'has_staff_role(ARRAY[''super_admin''::text, ''admin''::text, ''editor''::text])'
      AND with_check = 'has_staff_role(ARRAY[''super_admin''::text, ''admin''::text, ''editor''::text])'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'matches'
      AND policyname = 'Public can read published matches'
      AND permissive = 'PERMISSIVE'
      AND cmd = 'SELECT'
      AND roles = ARRAY['public']::name[]
      AND qual = '(published = true)'
      AND with_check IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'competitions'
      AND policyname = 'Public can read published competitions'
      AND permissive = 'PERMISSIVE'
      AND cmd = 'SELECT'
      AND roles @> ARRAY['anon', 'authenticated']::name[]
      AND cardinality(roles) = 2
      AND qual = '(publication_status = ''published''::text)'
      AND with_check IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'competitions'
      AND policyname = 'Staff manage competitions'
      AND permissive = 'PERMISSIVE'
      AND cmd = 'ALL'
      AND roles = ARRAY['authenticated']::name[]
      AND qual = 'has_staff_role(ARRAY[''super_admin''::text, ''admin''::text, ''editor''::text])'
      AND with_check = 'has_staff_role(ARRAY[''super_admin''::text, ''admin''::text, ''editor''::text])'
  ) THEN
    RAISE EXCEPTION 'Recovered competition or match policy definitions differ from migration 0020 preflight';
  END IF;
END;
$match_policy_guard$;

-- ACLs reproduce the supplied current Main baseline. Migration 0020
-- subsequently changes some of these ACLs; that drift is intentionally tested.
REVOKE ALL PRIVILEGES ON TABLE public.teams
  FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.teams TO postgres, anon, authenticated, service_role;

REVOKE ALL PRIVILEGES ON TABLE public.competitions
  FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.competitions TO postgres, service_role;
GRANT INSERT, DELETE ON TABLE public.competitions TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.competition_groups
  FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.competition_groups
  TO postgres, anon, authenticated, service_role;

REVOKE ALL PRIVILEGES ON TABLE public.competition_teams
  FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.competition_teams
  TO postgres, anon, authenticated, service_role;

DO $recovered_table_acl_assertions$
DECLARE
  table_name text;
  role_name name;
  table_oid oid;
  role_oid oid;
  actual_privileges text[];
  has_grant_option boolean;
  expected_privileges constant text[] := ARRAY[
    'DELETE', 'INSERT', 'MAINTAIN', 'REFERENCES',
    'SELECT', 'TRIGGER', 'TRUNCATE', 'UPDATE'
  ];
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) acl
    WHERE c.oid IN (
      'public.teams'::regclass,
      'public.competition_groups'::regclass,
      'public.competition_teams'::regclass
    )
      AND acl.grantee = 0
  ) THEN
    RAISE EXCEPTION 'Recovered ACLs must not grant these tables to PostgreSQL PUBLIC';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) acl
    WHERE c.oid IN (
      'public.teams'::regclass,
      'public.competition_groups'::regclass,
      'public.competition_teams'::regclass
    )
      AND acl.grantee NOT IN (
        'postgres'::regrole::oid,
        'anon'::regrole::oid,
        'authenticated'::regrole::oid,
        'service_role'::regrole::oid
      )
  ) THEN
    RAISE EXCEPTION 'Unexpected role-specific grantee on recovered competition/team tables';
  END IF;

  FOR table_name IN
    SELECT unnest(ARRAY['teams', 'competition_groups', 'competition_teams'])
  LOOP
    table_oid := to_regclass('public.' || table_name);
    FOREACH role_name IN ARRAY ARRAY[
      'postgres'::name, 'anon'::name, 'authenticated'::name, 'service_role'::name
    ]
    LOOP
      role_oid := role_name::text::regrole::oid;
      SELECT
        array_agg(acl.privilege_type ORDER BY acl.privilege_type COLLATE "C"),
        bool_or(acl.is_grantable)
      INTO actual_privileges, has_grant_option
      FROM pg_class c
      CROSS JOIN LATERAL aclexplode(c.relacl) acl
      WHERE c.oid = table_oid
        AND acl.grantee = role_oid;

      IF actual_privileges IS DISTINCT FROM expected_privileges
         OR has_grant_option IS DISTINCT FROM false THEN
        RAISE EXCEPTION
          'Unexpected direct ACL for role % on public.%: privileges %, grant option %',
          role_name, table_name, actual_privileges, has_grant_option;
      END IF;
    END LOOP;
  END LOOP;
END;
$recovered_table_acl_assertions$;

REVOKE ALL PRIVILEGES ON TABLE public.matches
  FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.matches TO postgres, service_role;
GRANT SELECT ON TABLE public.matches TO anon, authenticated;
GRANT INSERT, DELETE ON TABLE public.matches TO authenticated;

CREATE VIEW public.league_standings
WITH (security_invoker = true)
AS
WITH registered_teams AS (
    SELECT
        cg.id AS competition_group_id,
        cg.competition_id,
        cg.name AS group_name,
        cg.division,
        cg.centre,
        t.id AS team_id,
        t.name AS team_name
    FROM public.competition_teams ct
    JOIN public.competition_groups cg
        ON cg.id = ct.competition_group_id
    JOIN public.competitions c
        ON c.id = cg.competition_id
    JOIN public.teams t
        ON t.id = ct.team_id
    WHERE c.publication_status = 'published'::text
      AND t.is_active = true
),
match_results AS (
    SELECT
        m.competition_group_id,
        m.home_team_id AS team_id,
        m.home_score AS goals_for,
        m.away_score AS goals_against,
        CASE WHEN m.home_score > m.away_score THEN 1 ELSE 0 END AS wins,
        CASE WHEN m.home_score = m.away_score THEN 1 ELSE 0 END AS draws,
        CASE WHEN m.home_score < m.away_score THEN 1 ELSE 0 END AS losses,
        CASE
            WHEN m.home_score > m.away_score THEN 3
            WHEN m.home_score = m.away_score THEN 1
            ELSE 0
        END AS points
    FROM public.matches m
    JOIN public.competition_groups cg
        ON cg.id = m.competition_group_id
       AND cg.competition_id = m.competition_id
    JOIN public.competition_teams home_registration
        ON home_registration.competition_group_id = m.competition_group_id
       AND home_registration.team_id = m.home_team_id
    JOIN public.competition_teams away_registration
        ON away_registration.competition_group_id = m.competition_group_id
       AND away_registration.team_id = m.away_team_id
    WHERE m.status = 'full_time'::text
      AND m.published IS TRUE
      AND m.home_score IS NOT NULL
      AND m.away_score IS NOT NULL
      AND m.home_team_id <> m.away_team_id

    UNION ALL

    SELECT
        m.competition_group_id,
        m.away_team_id AS team_id,
        m.away_score AS goals_for,
        m.home_score AS goals_against,
        CASE WHEN m.away_score > m.home_score THEN 1 ELSE 0 END AS wins,
        CASE WHEN m.away_score = m.home_score THEN 1 ELSE 0 END AS draws,
        CASE WHEN m.away_score < m.home_score THEN 1 ELSE 0 END AS losses,
        CASE
            WHEN m.away_score > m.home_score THEN 3
            WHEN m.away_score = m.home_score THEN 1
            ELSE 0
        END AS points
    FROM public.matches m
    JOIN public.competition_groups cg
        ON cg.id = m.competition_group_id
       AND cg.competition_id = m.competition_id
    JOIN public.competition_teams home_registration
        ON home_registration.competition_group_id = m.competition_group_id
       AND home_registration.team_id = m.home_team_id
    JOIN public.competition_teams away_registration
        ON away_registration.competition_group_id = m.competition_group_id
       AND away_registration.team_id = m.away_team_id
    WHERE m.status = 'full_time'::text
      AND m.published IS TRUE
      AND m.home_score IS NOT NULL
      AND m.away_score IS NOT NULL
      AND m.home_team_id <> m.away_team_id
),
team_totals AS (
    SELECT
        match_results.competition_group_id,
        match_results.team_id,
        count(*) AS played,
        sum(match_results.wins) AS won,
        sum(match_results.draws) AS drawn,
        sum(match_results.losses) AS lost,
        sum(match_results.goals_for) AS goals_for,
        sum(match_results.goals_against) AS goals_against,
        sum(match_results.goals_for - match_results.goals_against) AS goal_difference,
        sum(match_results.points) AS points
    FROM match_results
    GROUP BY match_results.competition_group_id, match_results.team_id
),
standings AS (
    SELECT
        r.competition_id,
        r.competition_group_id,
        r.group_name,
        r.division,
        r.centre,
        r.team_id,
        r.team_name,
        COALESCE(s.played, 0::bigint) AS played,
        COALESCE(s.won, 0::bigint) AS won,
        COALESCE(s.drawn, 0::bigint) AS drawn,
        COALESCE(s.lost, 0::bigint) AS lost,
        COALESCE(s.goals_for, 0::bigint) AS goals_for,
        COALESCE(s.goals_against, 0::bigint) AS goals_against,
        COALESCE(s.goal_difference, 0::bigint) AS goal_difference,
        COALESCE(s.points, 0::bigint) AS points
    FROM registered_teams r
    LEFT JOIN team_totals s
        ON s.competition_group_id = r.competition_group_id
       AND s.team_id = r.team_id
)
SELECT
    rank() OVER (
        PARTITION BY competition_group_id
        ORDER BY points DESC, goal_difference DESC, goals_for DESC
    ) AS "position",
    competition_id,
    competition_group_id,
    group_name,
    division,
    centre,
    team_id,
    team_name,
    played,
    won,
    drawn,
    lost,
    goals_for,
    goals_against,
    goal_difference,
    points
FROM standings;

ALTER VIEW public.league_standings OWNER TO postgres;
REVOKE ALL PRIVILEGES ON TABLE public.league_standings
  FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.league_standings
  TO postgres, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_league_fixture()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    group_competition_id uuid;
BEGIN
    IF NEW.home_team_id IS NULL
       AND NEW.away_team_id IS NULL
       AND NEW.competition_group_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.home_team_id IS NULL
       OR NEW.away_team_id IS NULL
       OR NEW.competition_group_id IS NULL THEN
        RAISE EXCEPTION
            'Home team, away team and competition group are all required';
    END IF;

    IF NEW.home_team_id = NEW.away_team_id THEN
        RAISE EXCEPTION
            'A club cannot play against itself';
    END IF;

    SELECT competition_id
    INTO group_competition_id
    FROM public.competition_groups
    WHERE id = NEW.competition_group_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The selected competition group does not exist';
    END IF;

    IF NEW.competition_id IS DISTINCT FROM group_competition_id THEN
        RAISE EXCEPTION
            'The fixture competition does not match its competition group';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.competition_teams
        WHERE competition_group_id = NEW.competition_group_id
          AND team_id = NEW.home_team_id
          AND registration_status <> 'withdrawn'
    ) THEN
        RAISE EXCEPTION
            'The home club is not registered in this competition group';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.competition_teams
        WHERE competition_group_id = NEW.competition_group_id
          AND team_id = NEW.away_team_id
          AND registration_status <> 'withdrawn'
    ) THEN
        RAISE EXCEPTION
            'The away club is not registered in this competition group';
    END IF;

    RETURN NEW;
END;
$function$;

ALTER FUNCTION public.validate_league_fixture() OWNER TO postgres;
ALTER FUNCTION public.validate_league_fixture() SECURITY INVOKER;
ALTER FUNCTION public.validate_league_fixture() RESET search_path;
REVOKE ALL ON FUNCTION public.validate_league_fixture()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_league_fixture()
  TO PUBLIC, postgres, anon, authenticated, service_role;

CREATE TRIGGER validate_league_fixture_trigger
BEFORE INSERT OR UPDATE ON public.matches
FOR EACH ROW
EXECUTE FUNCTION public.validate_league_fixture();

COMMIT;
