begin;

alter table public.matches
  add column if not exists efcc_coach_name text,
  add column if not exists opponent_coach_name text,
  drop constraint if exists matches_efcc_coach_name_check, add constraint matches_efcc_coach_name_check
    check (efcc_coach_name is null or char_length(efcc_coach_name) <= 160),
  drop constraint if exists matches_opponent_coach_name_check, add constraint matches_opponent_coach_name_check
    check (opponent_coach_name is null or char_length(opponent_coach_name) <= 160);

alter table public.match_lineups
  add column if not exists grid_position text,
  drop constraint if exists match_lineup_grid_position_check, add constraint match_lineup_grid_position_check
    check (grid_position is null or grid_position ~ '^[1-9][0-9]*:[1-9][0-9]*$');

create unique index if not exists match_lineups_starter_grid_uidx
  on public.match_lineups (match_id, team_side, grid_position)
  where is_starter and grid_position is not null;

grant select (efcc_coach_name, opponent_coach_name)
  on table public.matches to anon, authenticated;
grant update (efcc_coach_name, opponent_coach_name)
  on table public.matches to authenticated;

grant select (grid_position) on table public.match_lineups to anon, authenticated;

create or replace function public.replace_match_lineups(
  p_match_id uuid,
  p_lineups jsonb,
  p_opponent_name text,
  p_efcc_coach text,
  p_opponent_coach text,
  p_efcc_formation text,
  p_opponent_formation text,
  p_opponent_crest_media_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_lineup_count integer;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin', 'admin', 'editor']::text[]) then
    raise exception using errcode = '42501', message = 'Not authorized to manage match lineups.';
  end if;
  if p_match_id is null or p_lineups is null or jsonb_typeof(p_lineups) <> 'array' then
    raise exception using errcode = '22023', message = 'Invalid match lineup payload.';
  end if;
  if p_opponent_name is null or char_length(btrim(p_opponent_name)) < 1
    or char_length(p_opponent_name) > 160 then
    raise exception using errcode = '22023', message = 'Enter a valid opponent team name.';
  end if;
  if p_efcc_coach is not null and char_length(p_efcc_coach) > 160 then
    raise exception using errcode = '22023', message = 'EFCC coach name is too long.';
  end if;
  if p_opponent_coach is not null and char_length(p_opponent_coach) > 160 then
    raise exception using errcode = '22023', message = 'Opponent coach name is too long.';
  end if;
  if p_efcc_formation is null or char_length(p_efcc_formation) > 32
    or p_efcc_formation !~ '^[0-9]+(?:-[0-9]+){1,5}$'
    or p_opponent_formation is null or char_length(p_opponent_formation) > 32
    or p_opponent_formation !~ '^[0-9]+(?:-[0-9]+){1,5}$' then
    raise exception using errcode = '22023', message = 'Enter valid EFCC and opponent formations.';
  end if;

  select count(*) into v_lineup_count
  from public.matches
  where id = p_match_id;
  if v_lineup_count <> 1 then
    raise exception using errcode = 'P0002', message = 'Match not found.';
  end if;

  update public.matches
  set opponent = btrim(p_opponent_name),
      opponent_crest_media_id = p_opponent_crest_media_id,
      efcc_coach_name = nullif(btrim(p_efcc_coach), ''),
      opponent_coach_name = nullif(btrim(p_opponent_coach), ''),
      efcc_formation = btrim(p_efcc_formation),
      opponent_formation = btrim(p_opponent_formation),
      updated_by = auth.uid(),
      updated_at = now()
  where id = p_match_id;

  delete from public.match_lineups where match_id = p_match_id;
  insert into public.match_lineups (
    match_id, team_side, player_id, player_name, shirt_number, position,
    grid_position, is_starter, is_captain, display_order, created_by
  )
  select
    p_match_id,
    item.value->>'team_side',
    case when item.value->>'player_id' is null or item.value->>'player_id' = ''
      then null else (item.value->>'player_id')::uuid end,
    nullif(item.value->>'player_name', ''),
    case when item.value->>'shirt_number' is null
      then null else (item.value->>'shirt_number')::smallint end,
    nullif(item.value->>'position', ''),
    nullif(item.value->>'grid_position', ''),
    coalesce((item.value->>'is_starter')::boolean, false),
    coalesce((item.value->>'is_captain')::boolean, false),
    coalesce((item.value->>'display_order')::smallint, 0),
    auth.uid()
  from jsonb_array_elements(p_lineups) as item(value);
end;
$function$;

alter function public.replace_match_lineups(uuid,jsonb,text,text,text,text,text,uuid) owner to postgres;
revoke all on function public.replace_match_lineups(uuid,jsonb,text,text,text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.replace_match_lineups(uuid,jsonb,text,text,text,text,text,uuid)
  to authenticated;

commit;
