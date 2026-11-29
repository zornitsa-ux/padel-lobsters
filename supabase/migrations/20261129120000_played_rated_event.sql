-- ============================================================================
-- Event system EV7: played a rated event (docs/event-system/, DESIGN §3,
-- DECISIONS EV-D8).
--
-- has_played_night means "played a rated event": a tournament or seed rating
-- event. It is a ratings rule only. It decides whether a learned rating is
-- kept or replaced by a new start: when the Playtomic level changes
-- (signup-revamp C-7) and when a player with no level answers the levelling
-- questions (complete_levelling). A spot in a finished event no longer counts:
-- King of the Court and signup-only events write no rating events. The name
-- stays so its callers need no change. Body from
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
