-- Event system EV7 (EV-D8): has_played_night means "played a rated event", a
-- tournament or seed rating event. Body from 20261127120000, spot branch dropped.

create or replace function private.has_played_night(input_player_id uuid)
returns boolean
language sql
stable
set search_path to 'pg_catalog', 'public'
as $function$
  select exists (
    select 1 from public.rating_events e
     where e.player_id = input_player_id
       and e.kind in ('tournament', 'seed'));
$function$;
revoke all on function private.has_played_night(uuid) from public, anon, authenticated;
