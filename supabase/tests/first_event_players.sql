-- ============================================================================
-- The New Lobster marker (20261209120000, docs/profile-revamp C-5, PF-D8).
-- A member registered for an event that isn't finished is listed until they
-- have taken part in a finished event, in any format and before ratings, or
-- have a seed rating. A sub who played counts as taken part (guests can't
-- register, so never show); a no-show stays new; anon can't call.
--
-- Invented players only. One transaction, rolled back.
--
--   cat supabase/tests/_helpers.sql supabase/tests/first_event_players.sql | docker exec -i \
--     supabase_db_padel-lobsters psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
-- ============================================================================

begin;

create function pg_temp.event(input_days integer, input_format text) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.tournaments(name, date, time, duration, max_players, entry_mode, format)
  values ('First event test', (now() at time zone 'Europe/Amsterdam')::date + input_days, '20:00', 90, 16,
          case when input_format = 'king_of_court' then 'team' else 'individual' end, input_format)
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.solo(input_tournament uuid, input_player uuid) returns void
language sql as $$
  insert into public.registrations(tournament_id, player_id, status, payment_status, payment_method)
  values (input_tournament, input_player, 'registered', 'unpaid', '');
$$;

create function pg_temp.team(input_tournament uuid, input_captain uuid, input_partner uuid) returns void
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.event_teams(tournament_id, captain_id, created_by)
  values (input_tournament, input_captain, input_captain)
  returning id into v_id;
  insert into public.registrations(tournament_id, player_id, status, payment_status, payment_method, team_id, accepted_at)
  values (input_tournament, input_captain, 'registered', 'unpaid', '', v_id, now()),
         (input_tournament, input_partner, 'registered', 'covered', '', v_id, now());
end $$;

create function pg_temp.listed(input_player uuid, input_tournament uuid) returns boolean
language sql as $$
  select exists (select 1 from public.first_event_players() f
                  where f.player_id = input_player and f.tournament_id = input_tournament);
$$;

do $$
declare
  v_new uuid := pg_temp.player('Nia Firstevent');
  v_americano uuid := pg_temp.player('Amy Firstevent');
  v_kotc_a uuid := pg_temp.player('Kai Firstevent');
  v_kotc_b uuid := pg_temp.player('Kit Firstevent');
  v_mexicano uuid := pg_temp.player('Max Firstevent');
  v_signup uuid := pg_temp.player('Sid Firstevent');
  v_seed uuid := pg_temp.player('Sue Firstevent');
  v_noshow uuid := pg_temp.player('Ned Firstevent');
  v_sub uuid := pg_temp.player('Sam Firstevent');
  v_next uuid := pg_temp.event(3, 'lobster_matching');
  v_past_americano uuid := pg_temp.event(-2, 'lobster_matching');
  v_past_kotc uuid := pg_temp.event(-2, 'king_of_court');
  v_past_mexicano uuid := pg_temp.event(-2, 'mexicano');
  v_past_signup uuid := pg_temp.event(-2, 'signup_only');
  v_rows integer;
begin
  -- Earlier events, all finished by time and none with ratings applied.
  perform pg_temp.solo(v_past_americano, v_americano);
  perform pg_temp.solo(v_past_americano, v_noshow);
  -- The sub took the no-show's place in a match, without a registration.
  insert into public.matches(tournament_id, round, court, team1_ids, team2_ids, team1_level, team2_level)
  values (v_past_americano, 1, '1', array[v_americano, v_sub], array[v_mexicano, v_signup], 5, 5);
  update public.registrations set no_show_at = now()
   where tournament_id = v_past_americano and player_id = v_noshow;
  perform pg_temp.team(v_past_kotc, v_kotc_a, v_kotc_b);
  perform pg_temp.solo(v_past_mexicano, v_mexicano);
  perform pg_temp.solo(v_past_signup, v_signup);
  insert into public.rating_events (kind, player_id, prior_mu, prior_sigma, proposed_delta, applied_delta, breakdown)
  values ('seed', v_seed, 3, 0.7, 0, 0, '[]');

  perform pg_temp.solo(v_next, v_new);
  perform pg_temp.solo(v_next, v_americano);
  perform pg_temp.solo(v_next, v_kotc_a);
  perform pg_temp.solo(v_next, v_kotc_b);
  perform pg_temp.solo(v_next, v_mexicano);
  perform pg_temp.solo(v_next, v_signup);
  perform pg_temp.solo(v_next, v_seed);
  perform pg_temp.solo(v_next, v_noshow);
  perform pg_temp.solo(v_next, v_sub);

  perform pg_temp.act(v_new);
  perform pg_temp.check(pg_temp.listed(v_new, v_next), 'F1: a first-timer in an upcoming event is listed');
  perform pg_temp.check(not pg_temp.listed(v_americano, v_next), 'F2: not after a finished Americano, before ratings');
  perform pg_temp.check(not pg_temp.listed(v_kotc_a, v_next) and not pg_temp.listed(v_kotc_b, v_next),
                        'F3: not after a finished King of the Court, captain or partner');
  perform pg_temp.check(not pg_temp.listed(v_mexicano, v_next), 'F4: not after a finished Mexicano');
  perform pg_temp.check(not pg_temp.listed(v_signup, v_next), 'F5: not after a finished signup-only event');
  perform pg_temp.check(not pg_temp.listed(v_seed, v_next), 'F6: not with a seed rating');
  perform pg_temp.check(not pg_temp.listed(v_sub, v_next), 'F7: not after playing a finished event as a sub');
  perform pg_temp.check(pg_temp.listed(v_noshow, v_next), 'F8: a no-show at their first event is still new');

  select count(*) into v_rows from public.first_event_players() f where f.tournament_id = v_next;
  perform pg_temp.check(v_rows = 2, 'F9: one row each, for the two first-timers');

  -- F10: once the event is finished (ratings applied before its end), the marker goes.
  update public.tournaments set status = 'completed' where id = v_next;
  perform pg_temp.check(not exists (select 1 from public.first_event_players() f where f.tournament_id = v_next),
                        'F10: nobody is listed for a finished event');

  raise notice 'first_event_players ok';
end $$;

-- F11: signed-out visitors can't call it.
set local role anon;
do $$
begin
  perform * from public.first_event_players();
  raise exception 'FAILED: F11: anon called first_event_players';
exception when insufficient_privilege then
  raise notice 'F11: anon refused';
end $$;
reset role;

rollback;
