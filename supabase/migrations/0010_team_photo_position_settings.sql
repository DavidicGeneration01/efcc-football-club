begin;

alter table public.players
  add column photo_position_x numeric(5, 2),
  add column photo_position_y numeric(5, 2),
  add column photo_zoom numeric(3, 2),
  add constraint players_photo_position_check
    check (
      (
        photo_position_x is null
        and photo_position_y is null
        and photo_zoom is null
      )
      or (
        photo_position_x is not null
        and photo_position_y is not null
        and photo_zoom is not null
        and photo_position_x between 0 and 100
        and photo_position_y between 0 and 100
        and photo_zoom between 1 and 2.5
      )
    );

alter table public.team_staff
  add column photo_position_x numeric(5, 2),
  add column photo_position_y numeric(5, 2),
  add column photo_zoom numeric(3, 2),
  add constraint team_staff_photo_position_check
    check (
      (
        photo_position_x is null
        and photo_position_y is null
        and photo_zoom is null
      )
      or (
        photo_position_x is not null
        and photo_position_y is not null
        and photo_zoom is not null
        and photo_position_x between 0 and 100
        and photo_position_y between 0 and 100
        and photo_zoom between 1 and 2.5
      )
    );

grant select (photo_position_x, photo_position_y, photo_zoom)
  on public.players to anon, authenticated;
grant update (photo_position_x, photo_position_y, photo_zoom)
  on public.players to authenticated;
grant select (photo_position_x, photo_position_y, photo_zoom)
  on public.team_staff to anon, authenticated;
grant update (photo_position_x, photo_position_y, photo_zoom)
  on public.team_staff to authenticated;

commit;
