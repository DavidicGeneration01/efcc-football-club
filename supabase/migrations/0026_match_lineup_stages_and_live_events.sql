begin;

alter table public.matches
  add column if not exists efcc_coach_name text,
  add column if not exists opponent_coach_name text;

alter table public.match_lineups
  add column if not exists lineup_type text,
  add column if not exists pitch_x numeric(5,2),
  add column if not exists pitch_y numeric(5,2),
  add column if not exists is_on_pitch boolean,
  add column if not exists active_status text,
  add column if not exists match_minute smallint;

alter table public.match_lineups
  alter column lineup_type set default 'confirmed',
  alter column is_on_pitch set default false,
  alter column active_status set default 'bench';

update public.match_lineups
set lineup_type = coalesce(lineup_type, 'confirmed'),
    is_on_pitch = coalesce(is_on_pitch, is_starter),
    active_status = coalesce(active_status, case when is_starter then 'on_pitch' else 'bench' end);

alter table public.match_lineups
  alter column lineup_type set not null,
  alter column is_on_pitch set not null,
  alter column active_status set not null,
  drop constraint if exists match_lineups_lineup_type_check, add constraint match_lineups_lineup_type_check
    check (lineup_type in ('possible','confirmed','current')),
  drop constraint if exists match_lineups_active_status_check, add constraint match_lineups_active_status_check
    check (active_status in ('on_pitch','bench','subbed_off')),
  drop constraint if exists match_lineups_pitch_x_check, add constraint match_lineups_pitch_x_check
    check (pitch_x is null or (pitch_x between 0 and 100)),
  drop constraint if exists match_lineups_pitch_y_check, add constraint match_lineups_pitch_y_check
    check (pitch_y is null or (pitch_y between 0 and 100)),
  drop constraint if exists match_lineups_match_minute_check, add constraint match_lineups_match_minute_check
    check (match_minute is null or (match_minute between 0 and 150));

create table if not exists public.match_lineup_settings (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  lineup_type text not null check (lineup_type in ('possible','confirmed','current')),
  team_side text not null check (team_side in ('efcc','opponent')),
  formation text not null check (
    char_length(formation) <= 32
    and formation ~ '^[0-9]+(?:-[0-9]+){1,5}$'
  ),
  coach_name text check (coach_name is null or char_length(coach_name) <= 160),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, lineup_type, team_side)
);

alter table public.match_lineup_settings
  add column if not exists updated_by uuid references auth.users(id) on delete set null; -- patched
create unique index if not exists match_lineup_settings_match_type_side_uidx
  on public.match_lineup_settings (match_id, lineup_type, team_side);

alter table public.match_lineup_settings enable row level security;
alter table public.match_lineup_settings force row level security;

create table if not exists public.match_lineup_versions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  source_lineup_type text not null check (source_lineup_type in ('possible','confirmed','current')),
  team_side text not null check (team_side in ('efcc','opponent')),
  snapshot jsonb not null,
  reason text not null default '' check (char_length(reason) <= 500),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.match_lineup_versions enable row level security;
alter table public.match_lineup_versions force row level security;

create table if not exists public.match_lineup_event_history (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'substitution','formation_change','position_change','goal',
      'yellow_card','red_card','own_goal','half_time','full_time','coach_change'
    )
  ),
  team_side text not null check (team_side in ('efcc','opponent')),
  minute smallint check (minute is null or (minute between 0 and 150)),
  added_minute smallint check (added_minute is null or (added_minute between 0 and 30)),
  player_id uuid references public.players(id) on delete set null,
  related_player_id uuid references public.players(id) on delete set null,
  previous_state jsonb,
  new_state jsonb,
  note text not null default '' check (char_length(note) <= 1000),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.match_lineup_event_history enable row level security;
alter table public.match_lineup_event_history force row level security;

create index if not exists match_lineups_lineup_stage_idx
  on public.match_lineups (match_id, lineup_type, team_side, is_starter, display_order);
create index if not exists match_lineup_settings_match_idx
  on public.match_lineup_settings (match_id, lineup_type, team_side);
create index if not exists match_lineup_versions_match_idx
  on public.match_lineup_versions (match_id, created_at desc);
create index if not exists match_lineup_event_history_match_idx
  on public.match_lineup_event_history (match_id, created_at, minute);

alter table public.match_events
  add column if not exists previous_state jsonb,
  add column if not exists new_state jsonb,
  add column if not exists event_kind text;

alter table public.match_events drop constraint if exists match_events_event_type_check;
alter table public.match_events drop constraint if exists match_events_event_type_check, add constraint match_events_event_type_check
  check (
    event_type in (
      'goal','yellow_card','red_card','substitution','score_adjustment',
      'own_goal','half_time','full_time','formation_change','position_change','coach_change'
    )
  );
alter table public.match_events drop constraint if exists match_event_side_check;
alter table public.match_events drop constraint if exists match_event_side_check, add constraint match_event_side_check
  check (
    (event_type='score_adjustment' and team_side is null)
    or (event_type<>'score_adjustment' and team_side is not null)
  );
alter table public.match_events drop constraint if exists match_event_player_check;
alter table public.match_events drop constraint if exists match_event_player_check, add constraint match_event_player_check
  check (
    event_type in ('substitution','goal','own_goal','yellow_card','red_card','position_change')
    or player_id is not null
    or (player_name is not null and char_length(btrim(player_name))>0)
    or event_type in (
      'score_adjustment','half_time','full_time','formation_change','coach_change'
    )
  );

alter table public.match_lineups
  drop constraint if exists match_lineups_match_id_team_side_player_id_key,
  drop constraint if exists match_lineups_match_id_team_side_shirt_number_key;
drop index if exists public.match_lineups_starter_grid_uidx;

create unique index if not exists match_lineups_stage_player_uidx
  on public.match_lineups (match_id, lineup_type, team_side, player_id)
  where player_id is not null;
create unique index if not exists match_lineups_stage_shirt_uidx
  on public.match_lineups (match_id, lineup_type, team_side, shirt_number)
  where shirt_number is not null;
create unique index if not exists match_lineups_stage_grid_uidx
  on public.match_lineups (match_id, lineup_type, team_side, grid_position)
  where is_starter and grid_position is not null;

grant select on public.match_lineup_settings to anon, authenticated;
grant select on public.match_lineup_event_history to anon, authenticated;
grant select on public.match_lineup_versions to authenticated;
revoke all on public.match_lineup_settings, public.match_lineup_versions,
  public.match_lineup_event_history from public, anon, authenticated;
grant select on public.match_lineup_settings to anon, authenticated;
grant select on public.match_lineup_versions to authenticated;
grant select on public.match_lineup_event_history to authenticated;

drop policy if exists "Public can read confirmed lineup settings" on public.match_lineup_settings;
create policy "Public can read confirmed lineup settings"
on public.match_lineup_settings for select to anon, authenticated
using (
  lineup_type = 'confirmed'
  and exists (
    select 1 from public.matches m
    where m.id = match_lineup_settings.match_id
      and m.published is true
      and m.publication_status = 'published'
      and m.published_at is not null
      and m.published_at <= now()
  )
);
drop policy if exists "Match staff manage lineup settings" on public.match_lineup_settings;
create policy "Match staff manage lineup settings"
on public.match_lineup_settings for all to authenticated
using (
  public.has_staff_role(array['super_admin','admin','editor'])
  and exists (select 1 from public.matches m where m.id = match_lineup_settings.match_id)
)
with check (
  public.has_staff_role(array['super_admin','admin','editor'])
  and updated_by = auth.uid()
);

drop policy if exists "Public can read lineups for published matches"
  on public.match_lineups;
drop policy if exists "Public can read confirmed and current lineups" on public.match_lineups;
create policy "Public can read confirmed and current lineups"
on public.match_lineups for select to anon, authenticated
using (
  lineup_type in ('confirmed','current')
  and exists (
    select 1 from public.matches m
    where m.id=match_lineups.match_id
      and m.published is true
      and m.publication_status='published'
      and m.published_at is not null
      and m.published_at<=now()
  )
  and (
    player_id is null
    or exists (
      select 1 from public.players p
      where p.id=match_lineups.player_id
        and p.publication_status='published'
        and p.published_at<=now()
        and p.archived_at is null
    )
  )
);

drop policy if exists "Match staff read lineup versions" on public.match_lineup_versions;
create policy "Match staff read lineup versions"
on public.match_lineup_versions for select to authenticated
using (
  public.has_staff_role(array['super_admin','admin','editor'])
);

drop policy if exists "Public can read match history" on public.match_lineup_event_history;
create policy "Public can read match history"
on public.match_lineup_event_history for select to anon, authenticated
using (
  exists (
    select 1 from public.matches m
    where m.id = match_lineup_event_history.match_id
      and m.published is true
      and m.publication_status = 'published'
      and m.published_at is not null
      and m.published_at <= now()
  )
);

do $drop$ -- drop-patched
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname in ('save_match_lineup','confirm_possible_lineup','get_match_lineups',
                        'record_match_substitution','record_tactical_change')
  loop
    execute 'drop function if exists ' || r.sig::text;
  end loop;
end
$drop$;

create or replace function public.save_match_lineup(
  p_match_id uuid,
  p_team_side text,
  p_lineup_type text,
  p_formation text,
  p_coach_name text,
  p_players jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match_count integer;
  v_starters integer;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin','admin','editor']) then
    raise exception using errcode='42501', message='Not authorized to manage match lineups.';
  end if;
  if p_team_side not in ('efcc','opponent')
    or p_lineup_type not in ('possible','confirmed','current')
    or p_formation is null
    or char_length(p_formation) > 32
    or p_formation !~ '^[0-9]+(?:-[0-9]+){1,5}$'
    or p_players is null
    or jsonb_typeof(p_players) <> 'array' then
    raise exception using errcode='22023', message='Invalid lineup details.';
  end if;
  select count(*) into v_match_count from public.matches where id=p_match_id;
  if v_match_count <> 1 then
    raise exception using errcode='P0002', message='Match not found.';
  end if;

  select count(*) into v_starters
  from jsonb_array_elements(p_players) item
  where coalesce((item->>'is_starter')::boolean,false);
  if p_lineup_type='confirmed' and v_starters<>11 then
    raise exception using errcode='22023', message='A confirmed lineup must contain exactly 11 starters.';
  end if;

  insert into public.match_lineup_settings (
    match_id,lineup_type,team_side,formation,coach_name,updated_by
  ) values (
    p_match_id,p_lineup_type,p_team_side,btrim(p_formation),nullif(btrim(p_coach_name),''),auth.uid()
  )
  on conflict (match_id,lineup_type,team_side) do update
  set formation=excluded.formation,
      coach_name=excluded.coach_name,
      updated_by=auth.uid(),
      updated_at=now();

  delete from public.match_lineups
  where match_id=p_match_id
    and lineup_type=p_lineup_type
    and team_side=p_team_side;

  insert into public.match_lineups (
    match_id,team_side,lineup_type,player_id,player_name,shirt_number,
    position,pitch_x,pitch_y,grid_position,is_starter,is_captain,
    is_on_pitch,active_status,display_order,created_by
  )
  select
    p_match_id,
    p_team_side,
    p_lineup_type,
    case when item.value->>'player_id' is null or item.value->>'player_id'=''
      then null else (item.value->>'player_id')::uuid end,
    nullif(item.value->>'player_name',''),
    case when item.value->>'shirt_number' is null
      then null else (item.value->>'shirt_number')::smallint end,
    nullif(item.value->>'position',''),
    case when item.value->>'pitch_x' is null
      then null else (item.value->>'pitch_x')::numeric end,
    case when item.value->>'pitch_y' is null
      then null else (item.value->>'pitch_y')::numeric end,
    nullif(item.value->>'grid_position',''),
    coalesce((item.value->>'is_starter')::boolean,false),
    coalesce((item.value->>'is_captain')::boolean,false),
    coalesce((item.value->>'is_on_pitch')::boolean,
      coalesce((item.value->>'is_starter')::boolean,false)),
    coalesce(nullif(item.value->>'active_status',''),
      case when coalesce((item.value->>'is_starter')::boolean,false)
        then 'on_pitch' else 'bench' end),
    coalesce((item.value->>'display_order')::smallint,0),
    auth.uid()
  from jsonb_array_elements(p_players) as item(value);
end;
$function$;

create or replace function public.confirm_possible_lineup(
  p_match_id uuid,
  p_team_side text
) returns void
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_setting public.match_lineup_settings%rowtype;
  v_starter_count integer;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin','admin','editor']) then
    raise exception using errcode='42501', message='Not authorized to confirm match lineups.';
  end if;
  select count(*) into v_starter_count
  from public.match_lineups
  where match_id=p_match_id
    and lineup_type='possible'
    and team_side=p_team_side
    and is_starter;
  if v_starter_count<>11 then
    raise exception using errcode='22023', message='The Possible XI must contain exactly 11 starters before confirmation.';
  end if;

  select * into v_setting
  from public.match_lineup_settings
  where match_id=p_match_id
    and lineup_type='possible'
    and team_side=p_team_side;
  if not found then
    raise exception using errcode='P0002', message='Possible lineup settings not found.';
  end if;

  insert into public.match_lineup_versions (
    match_id,source_lineup_type,team_side,snapshot,reason,created_by
  ) values (
    p_match_id,'possible',p_team_side,
    jsonb_build_object(
      'formation',v_setting.formation,
      'coach_name',v_setting.coach_name,
      'players',coalesce((
        select jsonb_agg(jsonb_build_object(
          'player_id',row.player_id,
          'player_name',row.player_name,
          'shirt_number',row.shirt_number,
          'position',row.position,
          'pitch_x',row.pitch_x,
          'pitch_y',row.pitch_y,
          'grid_position',row.grid_position,
          'is_starter',row.is_starter,
          'is_captain',row.is_captain,
          'display_order',row.display_order
        ) order by row.display_order)
        from public.match_lineups row
        where row.match_id=p_match_id
          and row.lineup_type='possible'
          and row.team_side=p_team_side
      ),'[]'::jsonb)
    ),
    'confirmed copy',
    auth.uid()
  );

  delete from public.match_lineups
  where match_id=p_match_id
    and lineup_type in ('confirmed','current')
    and team_side=p_team_side;

  insert into public.match_lineups (
    match_id,team_side,lineup_type,player_id,player_name,shirt_number,
    position,pitch_x,pitch_y,grid_position,is_starter,is_captain,
    is_on_pitch,active_status,display_order,created_by
  )
  select
    match_id,team_side,'confirmed',player_id,player_name,shirt_number,
    position,pitch_x,pitch_y,grid_position,is_starter,is_captain,
    is_starter,case when is_starter then 'on_pitch' else 'bench' end,
    display_order,auth.uid()
  from public.match_lineups
  where match_id=p_match_id
    and lineup_type='possible'
    and team_side=p_team_side;

  insert into public.match_lineups (
    match_id,team_side,lineup_type,player_id,player_name,shirt_number,
    position,pitch_x,pitch_y,grid_position,is_starter,is_captain,
    is_on_pitch,active_status,display_order,created_by
  )
  select
    match_id,team_side,'current',player_id,player_name,shirt_number,
    position,pitch_x,pitch_y,grid_position,is_starter,is_captain,
    is_starter,case when is_starter then 'on_pitch' else 'bench' end,
    display_order,auth.uid()
  from public.match_lineups
  where match_id=p_match_id
    and lineup_type='possible'
    and team_side=p_team_side;

  insert into public.match_lineup_settings (
    match_id,lineup_type,team_side,formation,coach_name,updated_by
  ) values (
    p_match_id,'confirmed',p_team_side,v_setting.formation,v_setting.coach_name,auth.uid()
  )
  on conflict (match_id,lineup_type,team_side) do update
  set formation=excluded.formation,
      coach_name=excluded.coach_name,
      updated_by=auth.uid(),
      updated_at=now();

  insert into public.match_lineup_settings (
    match_id,lineup_type,team_side,formation,coach_name,updated_by
  ) values (
    p_match_id,'current',p_team_side,v_setting.formation,v_setting.coach_name,auth.uid()
  )
  on conflict (match_id,lineup_type,team_side) do update
  set formation=excluded.formation,
      coach_name=excluded.coach_name,
      updated_by=auth.uid(),
      updated_at=now();
end;
$function$;

alter function public.save_match_lineup(uuid,text,text,text,text,jsonb) owner to postgres;
alter function public.confirm_possible_lineup(uuid,text) owner to postgres;
revoke all on function public.save_match_lineup(uuid,text,text,text,text,jsonb) from public, anon, authenticated;
revoke all on function public.confirm_possible_lineup(uuid,text) from public, anon, authenticated;
grant execute on function public.save_match_lineup(uuid,text,text,text,text,jsonb) to authenticated;
grant execute on function public.confirm_possible_lineup(uuid,text) to authenticated;

create or replace function public.get_match_lineups(
  p_match_id uuid,
  p_lineup_type text default 'confirmed'
) returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  v_result jsonb;
begin
  if p_lineup_type not in ('possible','confirmed','current') then
    return '[]'::jsonb;
  end if;
  if p_lineup_type='possible'
    and not public.has_staff_role(array['super_admin','admin','editor']) then
    return '[]'::jsonb;
  end if;
  if p_lineup_type in ('confirmed','current') then
    if not exists (
      select 1 from public.matches m
      where m.id=p_match_id
        and m.published is true
        and m.publication_status='published'
        and m.published_at is not null
        and m.published_at<=now()
    ) then
      return '[]'::jsonb;
    end if;
  end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', row.id,
      'team_side', row.team_side,
      'lineup_type', row.lineup_type,
      'player_id', row.player_id,
      'player_name', row.player_name,
      'shirt_number', row.shirt_number,
      'position', row.position,
      'pitch_x', row.pitch_x,
      'pitch_y', row.pitch_y,
      'grid_position', row.grid_position,
      'is_starter', row.is_starter,
      'is_captain', row.is_captain,
      'is_on_pitch', row.is_on_pitch,
      'active_status', row.active_status,
      'display_order', row.display_order
    ) order by row.team_side,row.is_starter desc,row.display_order
  ), '[]'::jsonb)
  into v_result
  from public.match_lineups row
  where row.match_id=p_match_id
    and row.lineup_type=p_lineup_type;
  return v_result;
end;
$function$;

alter function public.get_match_lineups(uuid,text) owner to postgres;
revoke all on function public.get_match_lineups(uuid,text) from public, anon, authenticated;
grant execute on function public.get_match_lineups(uuid,text) to anon, authenticated;

create or replace function public.record_match_substitution(
  p_match_id uuid,
  p_team_side text,
  p_outgoing_player_id uuid,
  p_incoming_player_id uuid,
  p_minute smallint,
  p_added_minute smallint,
  p_reason text,
  p_idempotency_key uuid
) returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_event_id uuid;
  v_outgoing public.match_lineups%rowtype;
  v_incoming public.match_lineups%rowtype;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin','admin','editor']) then
    raise exception using errcode='42501', message='Not authorized to record substitutions.';
  end if;
  if p_team_side not in ('efcc','opponent')
    or p_outgoing_player_id is null
    or p_incoming_player_id is null
    or p_outgoing_player_id=p_incoming_player_id
    or char_length(coalesce(p_reason,''))>1000
    or p_idempotency_key is null
    or (p_minute is not null and p_minute not between 0 and 150)
    or (p_added_minute is not null and p_added_minute not between 0 and 30) then
    raise exception using errcode='22023', message='Invalid substitution details.';
  end if;

  select * into v_outgoing
  from public.match_lineups
  where match_id=p_match_id
    and lineup_type='current'
    and team_side=p_team_side
    and player_id=p_outgoing_player_id
    and is_on_pitch
    and active_status='on_pitch';
  if not found then
    raise exception using errcode='22023', message='Outgoing player is not currently on the pitch.';
  end if;

  select * into v_incoming
  from public.match_lineups
  where match_id=p_match_id
    and lineup_type='current'
    and team_side=p_team_side
    and player_id=p_incoming_player_id
    and not is_on_pitch
    and active_status='bench';
  if not found then
    raise exception using errcode='22023', message='Incoming player is not currently on the bench.';
  end if;

  update public.match_lineups
  set is_on_pitch=false,
      active_status='subbed_off',
      match_minute=p_minute,
      updated_at=now()
  where id=v_outgoing.id;

  update public.match_lineups
  set is_on_pitch=true,
      active_status='on_pitch',
      pitch_x=v_outgoing.pitch_x,
      pitch_y=v_outgoing.pitch_y,
      grid_position=v_outgoing.grid_position,
      match_minute=p_minute,
      updated_at=now()
  where id=v_incoming.id;

  insert into public.match_lineup_event_history (
    match_id,event_type,team_side,minute,added_minute,
    player_id,related_player_id,previous_state,new_state,note,created_by
  ) values (
    p_match_id,'substitution',p_team_side,p_minute,p_added_minute,
    p_outgoing_player_id,p_incoming_player_id,
    jsonb_build_object('outgoing',v_outgoing.id,'incoming',v_incoming.id),
    jsonb_build_object('outgoing','subbed_off','incoming','on_pitch'),
    coalesce(p_reason,''),auth.uid()
  )
  returning id into v_event_id;

  insert into public.match_events (
    match_id,event_type,team_side,minute,added_minute,
    player_id,related_player_id,note,idempotency_key,created_by,
    previous_state,new_state,event_kind
  ) values (
    p_match_id,'substitution',p_team_side,p_minute,p_added_minute,
    p_outgoing_player_id,p_incoming_player_id,coalesce(p_reason,''),
    p_idempotency_key,auth.uid(),
    jsonb_build_object('outgoing',p_outgoing_player_id),
    jsonb_build_object('incoming',p_incoming_player_id),
    'substitution'
  )
  on conflict (match_id,idempotency_key) do nothing;
  return v_event_id;
end;
$function$;

alter function public.record_match_substitution(uuid,text,uuid,uuid,smallint,smallint,text,uuid) owner to postgres;
revoke all on function public.record_match_substitution(uuid,text,uuid,uuid,smallint,smallint,text,uuid) from public, anon, authenticated;
grant execute on function public.record_match_substitution(uuid,text,uuid,uuid,smallint,smallint,text,uuid) to authenticated;

create or replace function public.record_tactical_change(
  p_match_id uuid,
  p_team_side text,
  p_event_type text,
  p_minute smallint,
  p_previous_state jsonb,
  p_new_state jsonb,
  p_note text,
  p_idempotency_key uuid
) returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_event_id uuid;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin','admin','editor']) then
    raise exception using errcode='42501', message='Not authorized to record tactical changes.';
  end if;
  if p_team_side not in ('efcc','opponent')
    or p_event_type not in ('formation_change','position_change','coach_change')
    or p_idempotency_key is null
    or (p_minute is not null and p_minute not between 0 and 150)
    or char_length(coalesce(p_note,''))>1000 then
    raise exception using errcode='22023', message='Invalid tactical change.';
  end if;

  if p_event_type='formation_change' then
    update public.match_lineup_settings
    set formation=p_new_state->>'formation',
        updated_by=auth.uid(),
        updated_at=now()
    where match_id=p_match_id
      and lineup_type='current'
      and team_side=p_team_side;
  elsif p_event_type='position_change' then
    update public.match_lineups
    set pitch_x=(p_new_state->>'pitch_x')::numeric,
        pitch_y=(p_new_state->>'pitch_y')::numeric,
        position=nullif(p_new_state->>'position',''),
        grid_position=nullif(p_new_state->>'grid_position',''),
        match_minute=p_minute,
        updated_at=now()
    where match_id=p_match_id
      and lineup_type='current'
      and team_side=p_team_side
      and player_id=(p_new_state->>'player_id')::uuid;
  elsif p_event_type='coach_change' then
    update public.match_lineup_settings
    set coach_name=nullif(p_new_state->>'coach_name',''),
        updated_by=auth.uid(),
        updated_at=now()
    where match_id=p_match_id
      and lineup_type='current'
      and team_side=p_team_side;
    update public.matches
    set efcc_coach_name=case when p_team_side='efcc' then nullif(p_new_state->>'coach_name','') else efcc_coach_name end,
        opponent_coach_name=case when p_team_side='opponent' then nullif(p_new_state->>'coach_name','') else opponent_coach_name end,
        updated_by=auth.uid(),
        updated_at=now()
    where id=p_match_id;
  end if;

  insert into public.match_lineup_event_history (
    match_id,event_type,team_side,minute,previous_state,new_state,note,created_by
  ) values (
    p_match_id,p_event_type,p_team_side,p_minute,p_previous_state,p_new_state,
    coalesce(p_note,''),auth.uid()
  )
  returning id into v_event_id;

  insert into public.match_events (
    match_id,event_type,team_side,minute,note,idempotency_key,created_by,
    previous_state,new_state,event_kind
  ) values (
    p_match_id,p_event_type,p_team_side,p_minute,coalesce(p_note,''),
    p_idempotency_key,auth.uid(),p_previous_state,p_new_state,p_event_type
  )
  on conflict (match_id,idempotency_key) do nothing;
  return v_event_id;
end;
$function$;

alter function public.record_tactical_change(uuid,text,text,smallint,jsonb,jsonb,text,uuid) owner to postgres;
revoke all on function public.record_tactical_change(uuid,text,text,smallint,jsonb,jsonb,text,uuid) from public, anon, authenticated;
grant execute on function public.record_tactical_change(uuid,text,text,smallint,jsonb,jsonb,text,uuid) to authenticated;

commit;
