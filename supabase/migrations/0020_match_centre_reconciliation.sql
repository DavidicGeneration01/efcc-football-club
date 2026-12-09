begin;

-- This migration reconciles the Main schema confirmed by the read-only audit.
-- It intentionally does not rewrite existing competition or match records.
do $preflight$
begin
  if to_regclass('public.competitions') is null
    or to_regclass('public.matches') is null
    or to_regclass('public.competition_groups') is null
    or to_regclass('public.competition_teams') is null
    or to_regclass('public.media_items') is null
    or to_regclass('public.video_library_items') is null
    or to_regclass('public.players') is null
    or to_regclass('auth.users') is null then
    raise exception '0020 preflight: an audited prerequisite table is missing';
  end if;

  if to_regclass('public.league_standings') is null
    or (select relkind from pg_class where oid = to_regclass('public.league_standings')) <> 'v' then
    raise exception '0020 preflight: public.league_standings is missing or is not the audited view';
  end if;

  if exists (
    select 1
    from (values
      ('match_events'), ('match_lineups'), ('match_statistics'),
      ('match_player_statistics'), ('match_media'), ('competition_standings')
    ) as expected(name)
    where to_regclass('public.' || expected.name) is not null
  ) then
    raise exception '0020 preflight: a table reported missing by the Main audit now exists; review it before reconciling';
  end if;

  if exists (
    select 1
    from (values
      ('competitions', 'created_by'), ('competitions', 'updated_by'),
      ('matches', 'created_by'), ('matches', 'updated_by')
    ) as expected(table_name, column_name)
    join information_schema.columns c
      on c.table_schema = 'public'
     and c.table_name = expected.table_name
     and c.column_name = expected.column_name
  ) then
    raise exception '0020 preflight: an actor column reported missing by the Main audit now exists; review its definition and grants';
  end if;

  if not exists (
    select 1 from pg_class
    where oid = 'public.competitions'::regclass and relrowsecurity
  ) or not exists (
    select 1 from pg_class
    where oid = 'public.matches'::regclass and relrowsecurity
  ) then
    raise exception '0020 preflight: RLS is not enabled on both audited existing tables';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'competitions'
      and policyname = 'Public can read published competitions'
      and cmd = 'SELECT' and 'anon' = any(roles) and 'authenticated' = any(roles)
      and qual = '(publication_status = ''published''::text)'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'competitions'
      and policyname = 'Staff manage competitions' and cmd = 'ALL'
      and 'authenticated' = any(roles)
      and qual = 'has_staff_role(ARRAY[''super_admin''::text, ''admin''::text, ''editor''::text])'
      and with_check = 'has_staff_role(ARRAY[''super_admin''::text, ''admin''::text, ''editor''::text])'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'matches'
      and policyname = 'Public can read published matches'
      and cmd = 'SELECT' and 'public' = any(roles)
      and qual = '(published = true)'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'matches'
      and policyname = 'Staff manage matches' and cmd = 'ALL'
      and 'authenticated' = any(roles)
      and qual = 'has_staff_role(ARRAY[''super_admin''::text, ''admin''::text, ''editor''::text])'
      and with_check = 'has_staff_role(ARRAY[''super_admin''::text, ''admin''::text, ''editor''::text])'
  ) then
    raise exception '0020 preflight: one or more audited existing policies are missing or differ from the confirmed expressions';
  end if;

  if exists (
    select 1
    from (values
      ('competitions', 'Enforce competition actor on insert'),
      ('competitions', 'Enforce competition actor on update'),
      ('matches', 'Enforce match actor on insert'),
      ('matches', 'Enforce match actor on update'),
      ('matches', 'Public can read due scheduled matches')
    ) as expected(table_name, policy_name)
    join pg_policies p
      on p.schemaname = 'public'
     and p.tablename = expected.table_name
     and p.policyname = expected.policy_name
  ) then
    raise exception '0020 preflight: a migration policy name already exists; inspect before proceeding';
  end if;

  if to_regprocedure('public.has_staff_role(text[])') is null
    or to_regprocedure('public.validate_league_fixture()') is null
    or not exists (
      select 1 from pg_trigger
      where tgrelid = 'public.matches'::regclass
        and tgname = 'validate_league_fixture_trigger'
        and not tgisinternal
    ) then
    raise exception '0020 preflight: an existing authorization or fixture-validation object is missing';
  end if;

  if exists (
    select 1
    from (values
      ('matches_publication_flag_check'),
      ('matches_publication_schedule_check'),
      ('matches_score_nonnegative_check'),
      ('matches_created_by_fkey'),
      ('matches_updated_by_fkey'),
      ('matches_opponent_crest_media_id_fkey'),
      ('matches_highlight_video_item_id_fkey')
    ) as expected(name)
    join pg_constraint c
      on c.conrelid = 'public.matches'::regclass
     and c.conname = expected.name
  ) then
    raise exception '0020 preflight: a migration constraint name already exists on matches; inspect before proceeding';
  end if;

  if exists (
    select 1
    from (values
      ('opponent_crest_media_id', 'media_items'),
      ('highlight_video_item_id', 'video_library_items')
    ) as expected(column_name, referenced_table)
    join pg_attribute a
      on a.attrelid = 'public.matches'::regclass
     and a.attname = expected.column_name
     and not a.attisdropped
    join pg_constraint c
      on c.conrelid = 'public.matches'::regclass
     and c.contype = 'f'
     and a.attnum = any(c.conkey)
    join pg_class target
      on target.oid = c.confrelid
     and target.relnamespace = 'public'::regnamespace
     and target.relname = expected.referenced_table
  ) then
    raise exception '0020 preflight: an equivalent match media/video foreign key already exists under another name';
  end if;

  if exists (
    select 1
    from (values
      ('competitions_created_by_fkey'),
      ('competitions_updated_by_fkey'),
      ('competitions_name_length_check'),
      ('competitions_slug_length_check')
    ) as expected(name)
    join pg_constraint c
      on c.conrelid = 'public.competitions'::regclass
     and c.conname = expected.name
  ) then
    raise exception '0020 preflight: a migration constraint name already exists on competitions; inspect before proceeding';
  end if;

  if exists (
    select 1
    from (values
      ('competitions', 'id', 'uuid'),
      ('competitions', 'name', 'text'),
      ('competitions', 'slug', 'text'),
      ('competitions', 'season', 'text'),
      ('competitions', 'competition_type', 'text'),
      ('competitions', 'standings_mode', 'text'),
      ('competitions', 'publication_status', 'text'),
      ('competitions', 'published_at', 'timestamptz'),
      ('competitions', 'created_at', 'timestamptz'),
      ('competitions', 'updated_at', 'timestamptz'),
      ('matches', 'id', 'uuid'),
      ('matches', 'opponent', 'text'),
      ('matches', 'competition', 'text'),
      ('matches', 'venue', 'text'),
      ('matches', 'kickoff_at', 'timestamptz'),
      ('matches', 'home_away', 'text'),
      ('matches', 'efcc_score', 'int4'),
      ('matches', 'opponent_score', 'int4'),
      ('matches', 'status', 'text'),
      ('matches', 'match_report', 'text'),
      ('matches', 'published', 'bool'),
      ('matches', 'created_at', 'timestamptz'),
      ('matches', 'updated_at', 'timestamptz'),
      ('matches', 'competition_id', 'uuid'),
      ('matches', 'match_summary', 'text'),
      ('matches', 'opponent_crest_media_id', 'uuid'),
      ('matches', 'highlight_video_item_id', 'uuid'),
      ('matches', 'efcc_formation', 'text'),
      ('matches', 'opponent_formation', 'text'),
      ('matches', 'featured_fixture', 'bool'),
      ('matches', 'featured_result', 'bool'),
      ('matches', 'publication_status', 'text'),
      ('matches', 'scheduled_publish_at', 'timestamptz'),
      ('matches', 'published_at', 'timestamptz'),
      ('matches', 'home_team_id', 'uuid'),
      ('matches', 'away_team_id', 'uuid'),
      ('matches', 'competition_group_id', 'uuid'),
      ('matches', 'home_score', 'int4'),
      ('matches', 'away_score', 'int4')
    ) as expected(table_name, column_name, udt_name)
    left join information_schema.columns c
      on c.table_schema = 'public'
     and c.table_name = expected.table_name
     and c.column_name = expected.column_name
    where c.column_name is null or c.udt_name <> expected.udt_name
  ) then
    raise exception '0020 preflight: an audited competitions or matches column is missing or has a different PostgreSQL type';
  end if;

  if exists (
    select 1
    from (values
      ('matches_one_featured_fixture_idx', 'featured_fixture'),
      ('matches_one_featured_result_idx', 'featured_result')
    ) as expected(name, index_column)
    join pg_class index_rel
      on index_rel.relnamespace = 'public'::regnamespace
     and index_rel.relname = expected.name
    left join pg_index idx on idx.indexrelid = index_rel.oid
    left join pg_class table_rel on table_rel.oid = idx.indrelid
    left join pg_am access_method on access_method.oid = index_rel.relam
    where index_rel.relkind <> 'i'
       or idx.indexrelid is null
       or idx.indisunique is distinct from true
       or idx.indpred is null
       or idx.indisvalid is distinct from true
       or idx.indisready is distinct from true
       or idx.indnatts is distinct from 1
       or idx.indnkeyatts is distinct from 1
       or table_rel.oid is distinct from 'public.matches'::regclass
       or access_method.amname is distinct from 'btree'
       or pg_get_indexdef(idx.indexrelid, 1, true) is distinct from expected.index_column
       or pg_get_expr(idx.indpred, idx.indrelid) is distinct from expected.index_column
  ) then
    raise exception '0020 preflight: an existing featured-match index has a different definition; inspect before proceeding';
  end if;

  if exists (
    select 1
    from (values
      ('matches_competition_status_idx'),
      ('matches_public_schedule_idx'),
      ('competitions_public_idx'),
      ('match_events_match_time_idx'),
      ('match_events_player_idx'),
      ('match_lineups_one_captain_idx'),
      ('match_lineups_match_order_idx'),
      ('match_player_statistics_player_idx'),
      ('match_media_order_idx'),
      ('competition_standings_order_idx')
    ) as expected(name)
    join pg_class c on c.relnamespace = 'public'::regnamespace
                   and c.relname = expected.name
  ) then
    raise exception '0020 preflight: a 0020 index name already exists; inspect before proceeding';
  end if;

  if exists (
    select 1
    from (values
      ('competitions', 'competitions_touch_updated_at'),
      ('matches', 'matches_touch_updated_at'),
      ('match_lineups', 'match_lineups_touch_updated_at'),
      ('match_statistics', 'match_statistics_touch_updated_at'),
      ('match_player_statistics', 'match_player_statistics_touch_updated_at'),
      ('competition_standings', 'competition_standings_touch_updated_at')
    ) as expected(table_name, trigger_name)
    join pg_class tbl
      on tbl.relnamespace = 'public'::regnamespace
     and tbl.relname = expected.table_name
    join pg_trigger t
      on t.tgrelid = tbl.oid
     and t.tgname = expected.trigger_name
     and not t.tgisinternal
  ) then
    raise exception '0020 preflight: a 0020 timestamp trigger name already exists; inspect before proceeding';
  end if;

  if exists (
    select 1
    from (values
      ('match_centre_touch_updated_at'), ('record_match_event'),
      ('set_match_score'), ('set_match_status'), ('set_featured_match')
    ) as expected(name)
    join pg_proc p on p.pronamespace = 'public'::regnamespace
                  and p.proname = expected.name
  ) then
    raise exception '0020 preflight: a 0020 function name already exists; inspect before proceeding';
  end if;

  if exists (
    select 1 from public.competitions
    where char_length(name) not between 1 and 160
       or char_length(slug) not between 1 and 180
  ) then
    raise exception '0020 preflight: existing competition data violates the original name or slug length checks';
  end if;

  if exists (
    select 1
    from public.matches m
    left join public.media_items media on media.id = m.opponent_crest_media_id
    where m.opponent_crest_media_id is not null and media.id is null
  ) or exists (
    select 1
    from public.matches m
    left join public.video_library_items video on video.id = m.highlight_video_item_id
    where m.highlight_video_item_id is not null and video.id is null
  ) then
    raise exception '0020 preflight: existing match media/video references are orphaned';
  end if;

  if exists (
    select 1 from public.matches
    where published is distinct from (publication_status = 'published')
       or not (
         (publication_status = 'draft' and scheduled_publish_at is null and published_at is null)
         or (publication_status = 'scheduled' and scheduled_publish_at is not null and published_at is null)
         or (publication_status = 'published' and scheduled_publish_at is null and published_at is not null)
         or (publication_status = 'archived' and scheduled_publish_at is null)
       )
       or (efcc_score is not null and efcc_score < 0)
       or (opponent_score is not null and opponent_score < 0)
  ) then
    raise exception '0020 preflight: existing match data violates a Match Centre publication or score constraint';
  end if;

  if exists (
    select 1
    from public.matches
    where home_team_id is not null
      and away_team_id is not null
      and (
        home_away is null
        or home_score is distinct from case
          when home_away = 'home' then efcc_score
          when home_away = 'away' then opponent_score
        end
        or away_score is distinct from case
          when home_away = 'home' then opponent_score
          when home_away = 'away' then efcc_score
        end
      )
  ) then
    raise exception '0020 preflight: existing team-linked match scores do not match the EFCC home/away orientation';
  end if;

  if (select count(*) from public.matches where featured_fixture) > 1
    or (select count(*) from public.matches where featured_result) > 1 then
    raise exception '0020 preflight: multiple featured fixtures or results prevent creation of the unique indexes';
  end if;
end;
$preflight$;

-- Existing published competition has published_at NULL. Do not change it and
-- do not add a timestamp constraint that would reject it.
alter table public.competitions
  add column created_by uuid references auth.users(id) on delete set null,
  add column updated_by uuid references auth.users(id) on delete set null,
  add constraint competitions_name_length_check
    check (char_length(name) between 1 and 160),
  add constraint competitions_slug_length_check
    check (char_length(slug) between 1 and 180);

alter table public.matches
  add column created_by uuid references auth.users(id) on delete set null,
  add column updated_by uuid references auth.users(id) on delete set null,
  add constraint matches_opponent_crest_media_id_fkey
    foreign key (opponent_crest_media_id) references public.media_items(id) on delete set null,
  add constraint matches_highlight_video_item_id_fkey
    foreign key (highlight_video_item_id) references public.video_library_items(id) on delete set null,
  add constraint matches_publication_flag_check
    check (published = (publication_status = 'published')),
  add constraint matches_publication_schedule_check
    check (
      (publication_status = 'draft' and scheduled_publish_at is null and published_at is null)
      or (publication_status = 'scheduled' and scheduled_publish_at is not null and published_at is null)
      or (publication_status = 'published' and scheduled_publish_at is null and published_at is not null)
      or (publication_status = 'archived' and scheduled_publish_at is null)
    ),
  add constraint matches_score_nonnegative_check
    check (
      (efcc_score is null or efcc_score >= 0)
      and (opponent_score is null or opponent_score >= 0)
    );

create table public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  event_type text not null check (
    event_type in ('goal', 'yellow_card', 'red_card', 'substitution', 'score_adjustment')
  ),
  team_side text check (team_side in ('efcc', 'opponent')),
  minute smallint check (minute is null or minute between 0 and 150),
  added_minute smallint check (added_minute is null or added_minute between 0 and 30),
  player_id uuid references public.players(id) on delete set null,
  player_name text check (player_name is null or char_length(player_name) <= 160),
  related_player_id uuid references public.players(id) on delete set null,
  related_player_name text check (related_player_name is null or char_length(related_player_name) <= 160),
  note text not null default '' check (char_length(note) <= 1000),
  idempotency_key uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (match_id, idempotency_key),
  constraint match_event_side_check check (
    (event_type = 'score_adjustment' and team_side is null)
    or (event_type <> 'score_adjustment' and team_side is not null)
  ),
  constraint match_event_player_check check (
    event_type = 'score_adjustment'
    or player_id is not null
    or (player_name is not null and char_length(btrim(player_name)) > 0)
  ),
  constraint match_substitution_incoming_check check (
    event_type <> 'substitution'
    or related_player_id is not null
    or (related_player_name is not null and char_length(btrim(related_player_name)) > 0)
  )
);

create table public.match_lineups (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_side text not null check (team_side in ('efcc', 'opponent')),
  player_id uuid references public.players(id) on delete set null,
  player_name text check (player_name is null or char_length(player_name) <= 160),
  shirt_number smallint check (shirt_number is null or shirt_number between 1 and 999),
  position text check (position is null or char_length(position) <= 40),
  is_starter boolean not null default false,
  is_captain boolean not null default false,
  display_order smallint not null default 0 check (display_order between 0 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint match_lineup_player_check check (
    player_id is not null
    or (player_name is not null and char_length(btrim(player_name)) > 0)
  ),
  unique (match_id, team_side, player_id),
  unique (match_id, team_side, shirt_number)
);

create table public.match_statistics (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_side text not null check (team_side in ('efcc', 'opponent')),
  shots integer check (shots is null or shots >= 0),
  shots_on_target integer check (shots_on_target is null or shots_on_target >= 0),
  possession_percent numeric(5,2) check (possession_percent is null or possession_percent between 0 and 100),
  corners integer check (corners is null or corners >= 0),
  fouls integer check (fouls is null or fouls >= 0),
  offsides integer check (offsides is null or offsides >= 0),
  yellow_cards integer check (yellow_cards is null or yellow_cards >= 0),
  red_cards integer check (red_cards is null or red_cards >= 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (match_id, team_side),
  constraint match_statistics_shots_on_target_le_shots_check check (
    shots_on_target is null or shots is null or shots_on_target <= shots
  )
);

create table public.match_player_statistics (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  minutes_played smallint check (minutes_played is null or minutes_played between 0 and 150),
  goals integer not null default 0 check (goals >= 0),
  assists integer not null default 0 check (assists >= 0),
  shots integer check (shots is null or shots >= 0),
  passes integer check (passes is null or passes >= 0),
  tackles integer check (tackles is null or tackles >= 0),
  rating numeric(3,1) check (rating is null or rating between 0 and 10),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (match_id, player_id)
);

create table public.match_media (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  media_id uuid not null references public.media_items(id) on delete restrict,
  caption text not null default '' check (char_length(caption) <= 500),
  alt_text text not null check (char_length(btrim(alt_text)) between 1 and 300),
  display_order smallint not null default 0 check (display_order between 0 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (match_id, media_id)
);

create table public.competition_standings (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete cascade,
  team_name text not null check (char_length(btrim(team_name)) between 1 and 160),
  crest_media_id uuid references public.media_items(id) on delete set null,
  position integer not null check (position between 1 and 1000),
  played integer not null default 0 check (played >= 0),
  won integer not null default 0 check (won >= 0),
  drawn integer not null default 0 check (drawn >= 0),
  lost integer not null default 0 check (lost >= 0),
  goals_for integer not null default 0 check (goals_for >= 0),
  goals_against integer not null default 0 check (goals_against >= 0),
  points integer not null default 0 check (points >= 0),
  calculation_method text not null default 'manual'
    check (calculation_method in ('manual', 'automatic')),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint competition_standing_record_check check (won + drawn + lost = played),
  unique (competition_id, team_name),
  unique (competition_id, position)
);

create unique index if not exists matches_one_featured_fixture_idx
  on public.matches (featured_fixture) where featured_fixture;
create unique index if not exists matches_one_featured_result_idx
  on public.matches (featured_result) where featured_result;
create index matches_competition_status_idx
  on public.matches (competition_id, status, kickoff_at desc);
create index matches_public_schedule_idx
  on public.matches (kickoff_at)
  where publication_status in ('published', 'scheduled')
    and status in ('upcoming', 'live', 'half_time');
create index competitions_public_idx
  on public.competitions (name, season)
  where publication_status = 'published';
create index match_events_match_time_idx
  on public.match_events (match_id, minute, added_minute, created_at);
create index match_events_player_idx
  on public.match_events (player_id, event_type);
create unique index match_lineups_one_captain_idx
  on public.match_lineups (match_id, team_side) where is_captain;
create index match_lineups_match_order_idx
  on public.match_lineups (match_id, team_side, is_starter desc, display_order);
create index match_player_statistics_player_idx
  on public.match_player_statistics (player_id, match_id);
create index match_media_order_idx
  on public.match_media (match_id, display_order);
create index competition_standings_order_idx
  on public.competition_standings (competition_id, position);

create function public.match_centre_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function public.match_centre_touch_updated_at() from public, anon, authenticated;

create trigger competitions_touch_updated_at
before update on public.competitions
for each row execute function public.match_centre_touch_updated_at();
create trigger matches_touch_updated_at
before update on public.matches
for each row execute function public.match_centre_touch_updated_at();
create trigger match_lineups_touch_updated_at
before update on public.match_lineups
for each row execute function public.match_centre_touch_updated_at();
create trigger match_statistics_touch_updated_at
before update on public.match_statistics
for each row execute function public.match_centre_touch_updated_at();
create trigger match_player_statistics_touch_updated_at
before update on public.match_player_statistics
for each row execute function public.match_centre_touch_updated_at();
create trigger competition_standings_touch_updated_at
before update on public.competition_standings
for each row execute function public.match_centre_touch_updated_at();

create function public.record_match_event(
  p_match_id uuid, p_event_type text, p_team_side text, p_minute smallint,
  p_added_minute smallint, p_player_id uuid, p_player_name text,
  p_related_player_id uuid, p_related_player_name text, p_note text,
  p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match public.matches%rowtype;
  v_event_id uuid;
  v_new_efcc_score integer;
  v_new_opponent_score integer;
  v_team_linked boolean;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin', 'admin', 'editor']::text[]) then
    raise exception using errcode = '42501', message = 'Not authorized to manage match events.';
  end if;
  if p_event_type is null
    or p_team_side is null
    or p_event_type not in ('goal', 'yellow_card', 'red_card', 'substitution')
    or p_team_side not in ('efcc', 'opponent')
    or p_idempotency_key is null
    or (p_minute is not null and p_minute not between 0 and 150)
    or (p_added_minute is not null and p_added_minute not between 0 and 30)
    or char_length(coalesce(p_note, '')) > 1000 then
    raise exception using errcode = '22023', message = 'Invalid match event details.';
  end if;
  if p_player_id is null and char_length(btrim(coalesce(p_player_name, ''))) = 0 then
    raise exception using errcode = '22023', message = 'A player is required for this event.';
  end if;
  if p_event_type = 'substitution' and p_related_player_id is null
    and char_length(btrim(coalesce(p_related_player_name, ''))) = 0 then
    raise exception using errcode = '22023', message = 'The incoming player is required for a substitution.';
  end if;

  select id into v_event_id from public.match_events
  where match_id = p_match_id and idempotency_key = p_idempotency_key;
  if v_event_id is not null then return v_event_id; end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Match not found.';
  end if;
  if v_match.status not in ('live', 'half_time') then
    raise exception using errcode = '22023', message = 'Match events can only be recorded while a match is live or at half-time.';
  end if;
  v_team_linked := v_match.home_team_id is not null and v_match.away_team_id is not null;
  if p_event_type = 'goal' and v_team_linked and v_match.home_away is null then
    raise exception using errcode = '22023', message = 'Set whether EFCC is home or away before recording a goal for this fixture.';
  end if;

  insert into public.match_events (
    match_id, event_type, team_side, minute, added_minute, player_id,
    player_name, related_player_id, related_player_name, note,
    idempotency_key, created_by
  ) values (
    p_match_id, p_event_type, p_team_side, p_minute, p_added_minute,
    p_player_id, nullif(btrim(p_player_name), ''), p_related_player_id,
    nullif(btrim(p_related_player_name), ''), coalesce(p_note, ''),
    p_idempotency_key, auth.uid()
  )
  on conflict (match_id, idempotency_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id into v_event_id from public.match_events
    where match_id = p_match_id and idempotency_key = p_idempotency_key;
    return v_event_id;
  end if;

  if p_event_type = 'goal' then
    v_new_efcc_score := v_match.efcc_score;
    v_new_opponent_score := v_match.opponent_score;
    if p_team_side = 'efcc' then
      if coalesce(v_match.efcc_score, 0) >= 99 then
        raise exception using errcode = '22023', message = 'EFCC score exceeds the supported range.';
      end if;
      v_new_efcc_score := coalesce(v_match.efcc_score, 0) + 1;
    else
      if coalesce(v_match.opponent_score, 0) >= 99 then
        raise exception using errcode = '22023', message = 'Opponent score exceeds the supported range.';
      end if;
      v_new_opponent_score := coalesce(v_match.opponent_score, 0) + 1;
    end if;
    if v_team_linked then
      v_new_efcc_score := coalesce(v_new_efcc_score, 0);
      v_new_opponent_score := coalesce(v_new_opponent_score, 0);
    end if;
    update public.matches
    set efcc_score = v_new_efcc_score,
        opponent_score = v_new_opponent_score,
        home_score = case
          when not v_team_linked then home_score
          when v_match.home_away = 'home' then v_new_efcc_score
          else v_new_opponent_score
        end,
        away_score = case
          when not v_team_linked then away_score
          when v_match.home_away = 'home' then v_new_opponent_score
          else v_new_efcc_score
        end,
        updated_by = auth.uid()
    where id = p_match_id;
  end if;
  return v_event_id;
end;
$function$;

create function public.set_match_score(
  p_match_id uuid, p_efcc_score integer, p_opponent_score integer,
  p_note text, p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match public.matches%rowtype;
  v_event_id uuid;
  v_team_linked boolean;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin', 'admin', 'editor']::text[]) then
    raise exception using errcode = '42501', message = 'Not authorized to update match scores.';
  end if;
  if p_efcc_score is null or p_efcc_score not between 0 and 99
    or p_opponent_score is null or p_opponent_score not between 0 and 99
    or char_length(btrim(coalesce(p_note, ''))) not between 1 and 500
    or p_idempotency_key is null then
    raise exception using errcode = '22023', message = 'Enter valid scores and an explanation.';
  end if;

  select id into v_event_id from public.match_events
  where match_id = p_match_id and idempotency_key = p_idempotency_key;
  if v_event_id is not null then return v_event_id; end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Match not found.';
  end if;
  select id into v_event_id from public.match_events
  where match_id = p_match_id and idempotency_key = p_idempotency_key;
  if v_event_id is not null then return v_event_id; end if;
  if v_match.status not in ('live', 'half_time', 'full_time') then
    raise exception using errcode = '22023', message = 'Scores can only be corrected during or after a match.';
  end if;
  v_team_linked := v_match.home_team_id is not null and v_match.away_team_id is not null;
  if v_team_linked and v_match.home_away is null then
    raise exception using errcode = '22023', message = 'Set whether EFCC is home or away before correcting this fixture score.';
  end if;

  update public.matches
  set efcc_score = p_efcc_score, opponent_score = p_opponent_score,
      home_score = case
        when not v_team_linked then home_score
        when v_match.home_away = 'home' then p_efcc_score
        else p_opponent_score
      end,
      away_score = case
        when not v_team_linked then away_score
        when v_match.home_away = 'home' then p_opponent_score
        else p_efcc_score
      end,
      updated_by = auth.uid()
  where id = p_match_id;
  insert into public.match_events (
    match_id, event_type, team_side, note, idempotency_key, created_by
  ) values (
    p_match_id, 'score_adjustment', null,
    format('Score corrected to EFCC %s - %s opponent. %s',
      p_efcc_score, p_opponent_score, btrim(p_note)),
    p_idempotency_key, auth.uid()
  ) returning id into v_event_id;
  return v_event_id;
end;
$function$;

create function public.set_match_status(p_match_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match public.matches%rowtype;
  v_efcc_score integer;
  v_opponent_score integer;
  v_team_linked boolean;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin', 'admin', 'editor']::text[]) then
    raise exception using errcode = '42501', message = 'Not authorized to update match status.';
  end if;
  if p_status is null
    or p_status not in ('upcoming', 'live', 'half_time', 'full_time', 'postponed', 'cancelled') then
    raise exception using errcode = '22023', message = 'Invalid match status.';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Match not found.';
  end if;
  if not (
    (v_match.status = 'upcoming' and p_status in ('live', 'postponed', 'cancelled'))
    or (v_match.status = 'live' and p_status in ('half_time', 'full_time'))
    or (v_match.status = 'half_time' and p_status in ('live', 'full_time'))
    or (v_match.status = 'postponed' and p_status in ('upcoming', 'cancelled'))
  ) then
    raise exception using errcode = '22023', message = 'That match status transition is not allowed.';
  end if;
  v_team_linked := v_match.home_team_id is not null and v_match.away_team_id is not null;
  if v_team_linked and v_match.home_away is null
    and p_status in ('live', 'full_time') then
    raise exception using errcode = '22023', message = 'Set whether EFCC is home or away before changing this fixture status.';
  end if;
  v_efcc_score := case when p_status = 'live' then coalesce(v_match.efcc_score, 0) else v_match.efcc_score end;
  v_opponent_score := case when p_status = 'live' then coalesce(v_match.opponent_score, 0) else v_match.opponent_score end;
  if p_status = 'full_time' and v_team_linked
    and (v_efcc_score is null or v_opponent_score is null) then
    raise exception using errcode = '22023', message = 'Record both scores before completing this team-linked fixture.';
  end if;
  update public.matches
  set status = p_status,
      efcc_score = v_efcc_score,
      opponent_score = v_opponent_score,
      home_score = case
        when not v_team_linked then home_score
        when v_match.home_away is null then home_score
        when v_match.home_away = 'home' then v_efcc_score
        else v_opponent_score
      end,
      away_score = case
        when not v_team_linked then away_score
        when v_match.home_away is null then away_score
        when v_match.home_away = 'home' then v_opponent_score
        else v_efcc_score
      end,
      updated_by = auth.uid()
  where id = p_match_id;
end;
$function$;

create function public.set_featured_match(p_match_id uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_match public.matches%rowtype;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin', 'admin', 'editor']::text[]) then
    raise exception using errcode = '42501', message = 'Not authorized to feature matches.';
  end if;
  if p_kind is null or p_kind not in ('fixture', 'result') then
    raise exception using errcode = '22023', message = 'Invalid featured match type.';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Match not found.';
  end if;
  if v_match.publication_status <> 'published'
    or v_match.published is not true
    or v_match.published_at is null
    or v_match.published_at > now() then
    raise exception using errcode = '22023', message = 'Only published matches can be featured.';
  end if;
  if (p_kind = 'fixture' and v_match.status <> 'upcoming')
    or (p_kind = 'result' and v_match.status <> 'full_time') then
    raise exception using errcode = '22023', message = 'The match status does not match the selected featured section.';
  end if;
  if p_kind = 'fixture' then
    update public.matches set featured_fixture = false, updated_by = auth.uid()
    where featured_fixture and id <> p_match_id;
    update public.matches set featured_fixture = true, updated_by = auth.uid()
    where id = p_match_id;
  else
    update public.matches set featured_result = false, updated_by = auth.uid()
    where featured_result and id <> p_match_id;
    update public.matches set featured_result = true, updated_by = auth.uid()
    where id = p_match_id;
  end if;
end;
$function$;

revoke all on function public.record_match_event(uuid, text, text, smallint, smallint, uuid, text, uuid, text, text, uuid)
  from public, anon, authenticated;
revoke all on function public.set_match_score(uuid, integer, integer, text, uuid)
  from public, anon, authenticated;
revoke all on function public.set_match_status(uuid, text)
  from public, anon, authenticated;
revoke all on function public.set_featured_match(uuid, text)
  from public, anon, authenticated;
grant execute on function public.record_match_event(uuid, text, text, smallint, smallint, uuid, text, uuid, text, text, uuid)
  to authenticated;
grant execute on function public.set_match_score(uuid, integer, integer, text, uuid)
  to authenticated;
grant execute on function public.set_match_status(uuid, text)
  to authenticated;
grant execute on function public.set_featured_match(uuid, text)
  to authenticated;

alter table public.competitions enable row level security;
alter table public.matches enable row level security;
alter table public.match_events enable row level security;
alter table public.match_lineups enable row level security;
alter table public.match_statistics enable row level security;
alter table public.match_player_statistics enable row level security;
alter table public.match_media enable row level security;
alter table public.competition_standings enable row level security;

-- Re-scope table-wide access without changing service_role/postgres grants.
-- Explicit safe-column SELECT grants keep actor IDs private; authenticated
-- UPDATE on existing records is re-granted only for supported mutable fields.
revoke select on table public.competitions, public.matches from public, anon, authenticated;
grant select (
  id, name, slug, season, competition_type, standings_mode,
  publication_status, published_at, created_at, updated_at
) on table public.competitions to anon, authenticated;
grant select (
  id, opponent, competition, venue, kickoff_at, home_away, efcc_score,
  opponent_score, status, match_report, published, created_at, updated_at,
  competition_id, match_summary, opponent_crest_media_id,
  highlight_video_item_id, efcc_formation, opponent_formation,
  featured_fixture, featured_result, publication_status,
  scheduled_publish_at, published_at, home_team_id, away_team_id,
  competition_group_id, home_score, away_score
) on table public.matches to anon, authenticated;

-- Replace table-wide UPDATE on existing records with writable-column grants.
-- created_by is insert-only; updated_by must match the authenticated caller in
-- restrictive RLS checks below. Existing INSERT/DELETE grants remain intact.
revoke update on table public.competitions, public.matches
  from public, anon, authenticated;
grant update (
  name, slug, season, competition_type, standings_mode,
  publication_status, published_at, updated_by, updated_at
) on table public.competitions to authenticated;
grant update (
  opponent, competition, venue, kickoff_at, home_away, efcc_score,
  opponent_score, status, match_report, published, updated_at, competition_id,
  match_summary, opponent_crest_media_id, highlight_video_item_id,
  efcc_formation, opponent_formation, featured_fixture, featured_result,
  publication_status, scheduled_publish_at, published_at, home_team_id,
  away_team_id, competition_group_id, home_score, away_score, updated_by
) on table public.matches to authenticated;

revoke all on table public.match_events, public.match_lineups,
  public.match_statistics, public.match_player_statistics, public.match_media,
  public.competition_standings
  from public, anon, authenticated;
grant insert, delete on table public.match_events, public.match_lineups,
  public.match_statistics, public.match_player_statistics, public.match_media,
  public.competition_standings to authenticated;
grant update (
  match_id, team_side, shots, shots_on_target, possession_percent, corners,
  fouls, offsides, yellow_cards, red_cards, updated_by
) on table public.match_statistics to authenticated;
grant update (
  match_id, player_id, minutes_played, goals, assists, shots, passes,
  tackles, rating, updated_by
) on table public.match_player_statistics to authenticated;
grant update (
  competition_id, team_name, crest_media_id, position, played, won, drawn,
  lost, goals_for, goals_against, points, calculation_method, updated_by
) on table public.competition_standings to authenticated;

grant select (
  id, match_id, event_type, team_side, minute, added_minute, player_id,
  player_name, related_player_id, related_player_name, note
) on table public.match_events to anon;
grant select (
  id, match_id, event_type, team_side, minute, added_minute, player_id,
  player_name, related_player_id, related_player_name, note, created_at
) on table public.match_events to authenticated;
grant select (
  id, match_id, team_side, player_id, player_name, shirt_number, position,
  is_starter, is_captain, display_order
) on table public.match_lineups to anon, authenticated;
grant select (
  id, match_id, team_side, shots, shots_on_target, possession_percent,
  corners, fouls, offsides, yellow_cards, red_cards
) on table public.match_statistics to anon, authenticated;
grant select (
  id, match_id, player_id, minutes_played, goals, assists, shots, passes,
  tackles, rating
) on table public.match_player_statistics to anon, authenticated;
grant select (
  id, match_id, media_id, caption, alt_text, display_order
) on table public.match_media to anon, authenticated;
grant select (
  id, competition_id, team_name, crest_media_id, position, played, won,
  drawn, lost, goals_for, goals_against, points, calculation_method
) on table public.competition_standings to anon, authenticated;

-- Preserve the existing competitions and matches policy names/expressions.
-- Child rows are public only when their parent match is already public under
-- the established published=true rule.
create policy "Enforce competition actor on insert"
on public.competitions as restrictive for insert to authenticated
with check (created_by = auth.uid() and updated_by = auth.uid());
create policy "Enforce competition actor on update"
on public.competitions as restrictive for update to authenticated
using (true)
with check (updated_by = auth.uid());
create policy "Enforce match actor on insert"
on public.matches as restrictive for insert to authenticated
with check (created_by = auth.uid() and updated_by = auth.uid());
create policy "Enforce match actor on update"
on public.matches as restrictive for update to authenticated
using (true)
with check (updated_by = auth.uid());

create policy "Public can read due scheduled matches"
on public.matches for select to public
using (
  publication_status = 'scheduled'
  and published = false
  and scheduled_publish_at is not null
  and scheduled_publish_at <= now()
);

create policy "Public can read events for published matches"
on public.match_events for select to anon, authenticated
using (
  exists (
    select 1 from public.matches m
    where m.id = match_events.match_id
      and m.published is true
      and m.publication_status = 'published'
      and m.published_at is not null
      and m.published_at <= now()
  )
);
create policy "Match staff can manage events"
on public.match_events for all to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (select 1 from public.matches m where m.id = match_events.match_id)
)
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and created_by = auth.uid()
  and exists (select 1 from public.matches m where m.id = match_events.match_id)
);

create policy "Public can read lineups for published matches"
on public.match_lineups for select to anon, authenticated
using (
  exists (
    select 1 from public.matches m
    where m.id = match_lineups.match_id
      and m.published is true
      and m.publication_status = 'published'
      and m.published_at is not null
      and m.published_at <= now()
  )
  and (
    player_id is null
    or exists (
      select 1 from public.players p
      where p.id = match_lineups.player_id
        and p.publication_status = 'published'
        and p.published_at <= now()
        and p.archived_at is null
    )
  )
);
create policy "Match staff can manage lineups"
on public.match_lineups for all to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (select 1 from public.matches m where m.id = match_lineups.match_id)
)
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and created_by = auth.uid()
  and exists (select 1 from public.matches m where m.id = match_lineups.match_id)
);

create policy "Public can read statistics for published matches"
on public.match_statistics for select to anon, authenticated
using (
  exists (
    select 1 from public.matches m
    where m.id = match_statistics.match_id
      and m.published is true
      and m.publication_status = 'published'
      and m.published_at is not null
      and m.published_at <= now()
  )
);
create policy "Match staff can manage match statistics"
on public.match_statistics for all to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (select 1 from public.matches m where m.id = match_statistics.match_id)
)
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and updated_by = auth.uid()
  and exists (select 1 from public.matches m where m.id = match_statistics.match_id)
);

create policy "Public can read player statistics for published matches"
on public.match_player_statistics for select to anon, authenticated
using (
  exists (
    select 1 from public.matches m
    where m.id = match_player_statistics.match_id
      and m.published is true
      and m.publication_status = 'published'
      and m.published_at is not null
      and m.published_at <= now()
  )
  and exists (
    select 1 from public.players p
    where p.id = match_player_statistics.player_id
      and p.publication_status = 'published'
      and p.published_at <= now()
      and p.archived_at is null
  )
);
create policy "Match staff can manage player statistics"
on public.match_player_statistics for all to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (select 1 from public.matches m where m.id = match_player_statistics.match_id)
)
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and updated_by = auth.uid()
  and exists (select 1 from public.matches m where m.id = match_player_statistics.match_id)
);

create policy "Public can read photos for published matches"
on public.match_media for select to anon, authenticated
using (
  exists (
    select 1
    from public.matches m
    join public.media_items media on media.id = match_media.media_id
    where m.id = match_media.match_id
      and media.usage_scope = 'library'
      and media.media_type = 'image'
      and media.published
      and m.published is true
      and m.publication_status = 'published'
      and m.published_at is not null
      and m.published_at <= now()
  )
);
create policy "Match staff can manage match photos"
on public.match_media for all to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (select 1 from public.matches m where m.id = match_media.match_id)
)
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and created_by = auth.uid()
  and exists (select 1 from public.matches m where m.id = match_media.match_id)
  and exists (
    select 1 from public.media_items media
    where media.id = match_media.media_id
      and media.usage_scope = 'library'
      and media.media_type = 'image'
  )
);

create policy "Public can read standings for published competitions"
on public.competition_standings for select to anon, authenticated
using (
  exists (
    select 1 from public.competitions c
    where c.id = competition_standings.competition_id
      and c.publication_status = 'published'
  )
);
create policy "Match staff can manage competition standings"
on public.competition_standings for all to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (
    select 1 from public.competitions c
    where c.id = competition_standings.competition_id
  )
)
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and updated_by = auth.uid()
  and exists (
    select 1 from public.competitions c
    where c.id = competition_standings.competition_id
      and (crest_media_id is null or exists (
        select 1 from public.media_items media
        where media.id = crest_media_id
          and media.usage_scope = 'library'
          and media.media_type = 'image'
      ))
  )
);

commit;
