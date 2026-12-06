-- ============================================================================
-- Profile revamp PF7: the New Lobster marker (docs/profile-revamp/ DESIGN §5,
-- CONTRACTS C-5, DECISIONS PF-D8).
--
-- A member is new until they have taken part in a finished event, in any
-- format and whether or not ratings were applied, or have a seed rating
-- (members from before the app). public.first_event_players() lists the new
-- members registered for an event that isn't finished yet. Signed-in members
-- only; it reads registrations and stores nothing.
-- ============================================================================

create function private.has_taken_part(input_player_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select exists (
           select 1 from public.rating_events e
            where e.player_id = input_player_id
              and e.kind = 'seed')
      or exists (
           select 1 from public.tournaments t
            where private.event_finished(t.id)
              and input_player_id in (select x.player_id from private.event_participants(t.id) x));
$function$;
revoke all on function private.has_taken_part(uuid) from public, anon, authenticated;

create function public.first_event_players()
returns table(player_id uuid, tournament_id uuid)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select r.player_id, r.tournament_id
    from public.registrations r
    join public.players p on p.id = r.player_id
   where r.status = 'registered'
     and r.no_show_at is null
     and p.status = 'active'
     and not private.event_finished(r.tournament_id)
     and not private.has_taken_part(r.player_id);
$function$;
revoke all on function public.first_event_players() from public, anon, authenticated;
grant execute on function public.first_event_players() to authenticated;
