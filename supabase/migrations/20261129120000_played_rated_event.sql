-- ============================================================================
-- Event system EV7: a played night is a rated event (docs/event-system/,
-- DESIGN §3, DECISIONS EV-D8).
--
-- A played night only drives two rating rules (signup-revamp C-7 and
-- complete_levelling), so it now means a rating was learned from play: a
-- tournament or seed rating event. A spot in a finished event no longer
-- counts: King of the Court and signup-only events write no rating events.
-- The name stays so its callers need no change. Body from
-- 20261127120000_event_finished.sql, the spot branch dropped.
-- ============================================================================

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
