-- ============================================================================
-- Saving a Mexicano round (20261205130000, docs/event-system/ PLAN EV16, C-13).
--
-- Invented players only. One transaction, rolled back.
--
--   cat supabase/tests/_helpers.sql supabase/tests/mexicano_rounds.sql | docker exec -i \
--     supabase_db_padel-lobsters psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
-- ============================================================================

begin;

set local client_min_messages = notice;

-- Yesterday evening is past the lock; next week is before it.
create function pg_temp.event(input_format text, input_days integer default -1)
returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.tournaments(name, date, time, duration, max_players, entry_mode, format)
  values ('Mexicano rounds test', (now() at time zone 'Europe/Amsterdam')::date + input_days, '19:00',
          120, 12, 'individual', input_format)
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.register(input_event uuid, input_players uuid[]) returns void
language sql as $$
  insert into public.registrations(tournament_id, player_id, status, payment_status)
  select input_event, p, 'registered', 'unpaid' from unnest(input_players) p
$$;

-- A draw on one court: the first four play, the rest of `input_in` sit.
create function pg_temp.draw(input_round integer, input_in uuid[], input_court text default '1')
returns jsonb
language sql as $$
  select jsonb_build_object(
    'round', input_round,
    'seed', 42,
    'inPlayerIds', to_jsonb(input_in),
    'sitters', '[]'::jsonb,
    'courts', jsonb_build_array(jsonb_build_object(
      'court', input_court,
      'team1', to_jsonb(input_in[1:1] || input_in[4:4]),
      'team2', to_jsonb(input_in[2:3])
    ))
  )
$$;

create function pg_temp.save(input_event uuid, input_draw jsonb) returns text
language sql as $$
  select status from public.admin_save_mexicano_round(input_event, input_draw)
$$;

do $$
declare
  v_admin uuid := pg_temp.player('Rounds Admin');
  v_p uuid[] := array[
    pg_temp.player('Rounds One'), pg_temp.player('Rounds Two'), pg_temp.player('Rounds Three'),
    pg_temp.player('Rounds Four'), pg_temp.player('Rounds Five')];
  v_stranger uuid := pg_temp.player('Rounds Stranger');
  v_waiting uuid := pg_temp.player('Rounds Waiting');
  v_more uuid[] := array[
    pg_temp.player('Rounds Six'), pg_temp.player('Rounds Seven'),
    pg_temp.player('Rounds Eight'), pg_temp.player('Rounds Nine')];
  v_event uuid;
  v_other uuid;
  v_status text;
  v_round1 jsonb;
  v_draw jsonb;
  v_run record;
begin
  v_event := pg_temp.event('mexicano');
  perform pg_temp.register(v_event, v_p || v_more);
  insert into public.registrations(tournament_id, player_id, status, payment_status)
  values (v_event, v_waiting, 'waitlist', 'unpaid');

  -- R1: a player can't save a round.
  perform pg_temp.act(v_p[1]);
  begin
    perform pg_temp.save(v_event, pg_temp.draw(1, v_p));
    raise exception 'FAILED: R1: a player saved a round';
  exception when others then
    perform pg_temp.check(sqlerrm not like 'FAILED%', 'R1: refused for a player: ' || sqlerrm);
  end;

  perform pg_temp.act(v_admin, input_admin => true);

  -- R2: refusals before anything is written.
  v_status := pg_temp.save(gen_random_uuid(), pg_temp.draw(1, v_p));
  perform pg_temp.check(v_status = 'not_found', 'R2: unknown event, got ' || v_status);

  v_other := pg_temp.event('lobster_matching');
  perform pg_temp.register(v_other, v_p);
  v_status := pg_temp.save(v_other, pg_temp.draw(1, v_p));
  perform pg_temp.check(v_status = 'not_mexicano', 'R2: an Americano, got ' || v_status);

  v_other := pg_temp.event('mexicano', 7);
  perform pg_temp.register(v_other, v_p);
  v_status := pg_temp.save(v_other, pg_temp.draw(1, v_p));
  perform pg_temp.check(v_status = 'not_locked', 'R2: before the lock, got ' || v_status);

  v_status := pg_temp.save(v_event, pg_temp.draw(2, v_p));
  perform pg_temp.check(v_status = 'wrong_round', 'R2: round 2 first, got ' || v_status);

  -- R3: invalid draws.
  v_draw := pg_temp.draw(1, v_p);
  v_status := pg_temp.save(v_event, jsonb_set(v_draw, '{courts,0,team1}', to_jsonb(array[v_p[1]])));
  perform pg_temp.check(v_status = 'invalid_draw', 'R3: a side of one, got ' || v_status);

  v_status := pg_temp.save(v_event, jsonb_set(v_draw, '{courts,0,team1}', to_jsonb(array[v_p[2], v_p[4]])));
  perform pg_temp.check(v_status = 'invalid_draw', 'R3: a player twice on court, got ' || v_status);

  v_status := pg_temp.save(v_event, jsonb_set(v_draw, '{inPlayerIds}', to_jsonb(v_p[1:3])));
  perform pg_temp.check(v_status = 'invalid_draw', 'R3: on court but not in, got ' || v_status);

  v_status := pg_temp.save(v_event, pg_temp.draw(1, v_p || v_stranger));
  perform pg_temp.check(v_status = 'invalid_draw', 'R3: in but not registered, got ' || v_status);

  v_status := pg_temp.save(v_event, jsonb_set(
    jsonb_set(v_draw, '{inPlayerIds}', to_jsonb(v_p || v_more)), '{courts}',
    (v_draw->'courts') || jsonb_build_array(jsonb_build_object(
      'court', '1', 'team1', to_jsonb(v_more[1:2]), 'team2', to_jsonb(v_more[3:4])))));
  perform pg_temp.check(v_status = 'invalid_draw', 'R3: a court twice, got ' || v_status);

  v_status := pg_temp.save(v_event, jsonb_set(v_draw, '{courts}', '[]'));
  perform pg_temp.check(v_status = 'invalid_draw', 'R3: no court, got ' || v_status);

  v_status := pg_temp.save(v_event, jsonb_set(v_draw, '{inPlayerIds,0}', '"not a uuid"'));
  perform pg_temp.check(v_status = 'invalid_draw', 'R3: not an id, got ' || v_status);

  perform pg_temp.check(not exists (select 1 from public.matches where tournament_id = v_event),
    'R3: nothing written by a refusal');
  perform pg_temp.check(not exists (select 1 from public.schedule_runs where tournament_id = v_event),
    'R3: no run written by a refusal');

  -- R4: round 1 saves its matches and its run; the server works out who sat,
  -- whatever the draw said.
  v_round1 := jsonb_set(pg_temp.draw(1, v_p), '{sitters}', to_jsonb(array[v_p[1]]));
  v_status := pg_temp.save(v_event, v_round1);
  perform pg_temp.check(v_status = 'saved', 'R4: round 1, got ' || v_status);
  perform pg_temp.check((select count(*) from public.matches where tournament_id = v_event and round = 1) = 1,
    'R4: one match in round 1');
  perform pg_temp.check(exists (
    select 1 from public.matches
     where tournament_id = v_event and round = 1 and court = '1' and completed = false
       and team1_ids = array[v_p[1], v_p[4]] and team2_ids = array[v_p[2], v_p[3]]
  ), 'R4: the match as drawn');
  select * into v_run from public.schedule_runs where tournament_id = v_event;
  perform pg_temp.check(v_run.config = '{"format": "mexicano", "round": 1}'::jsonb, 'R4: run config');
  perform pg_temp.check(v_run.seed = 42, 'R4: run seed');
  perform pg_temp.check(v_run.report->'sitters' = to_jsonb(array[v_p[5]]), 'R4: the sitter worked out');
  perform pg_temp.check(v_run.report->'inPlayerIds' = to_jsonb(v_p), 'R4: who was in');

  -- R4b: saving round 1 marks the registered players left out of its list as
  -- no-shows (EV-D24): not those in it, sitters included, nor the waitlist.
  perform pg_temp.check((
    select count(*) from public.registrations
     where tournament_id = v_event and player_id = any(v_more) and no_show_at is not null
  ) = 4, 'R4b: everyone left out of round 1 marked');
  perform pg_temp.check(not exists (
    select 1 from public.registrations
     where tournament_id = v_event and player_id = any(v_p) and no_show_at is not null
  ), 'R4b: nobody in round 1 marked, the sitter included');
  perform pg_temp.check(not exists (
    select 1 from public.registrations
     where tournament_id = v_event and player_id = v_waiting and no_show_at is not null
  ), 'R4b: the waitlist left alone');
  -- EV13's rule (C-15) then leaves them out of who took part.
  perform pg_temp.check(not exists (
    select 1 from private.event_participants(v_event) where player_id = any(v_more)
  ), 'R4b: a no-show did not take part');
  perform pg_temp.check((select count(*) from private.event_participants(v_event)) = 5,
    'R4b: everyone in round 1 took part, the sitter included');

  -- R5: round 1 again is the wrong round; round 2 waits for round 1's scores.
  v_status := pg_temp.save(v_event, v_round1);
  perform pg_temp.check(v_status = 'wrong_round', 'R5: round 1 twice, got ' || v_status);
  v_status := pg_temp.save(v_event, pg_temp.draw(2, v_p));
  perform pg_temp.check(v_status = 'round_unscored', 'R5: round 1 unscored, got ' || v_status);

  -- R6: append-only. Round 2 leaves round 1, its score included, as it was.
  update public.matches set score1 = 14, score2 = 10, completed = true
   where tournament_id = v_event and round = 1;
  v_draw := pg_temp.draw(2, array[v_p[5], v_p[2], v_p[3], v_p[4], v_p[1]]);
  v_status := pg_temp.save(v_event, v_draw);
  perform pg_temp.check(v_status = 'saved', 'R6: round 2, got ' || v_status);
  -- A no-show can be ticked back in later; round 2 marks nobody else.
  perform pg_temp.check((
    select count(*) from public.registrations where tournament_id = v_event and no_show_at is not null
  ) = 4, 'R6: a later round marks no new no-show');
  perform pg_temp.check(exists (
    select 1 from public.matches
     where tournament_id = v_event and round = 1 and score1 = 14 and score2 = 10 and completed
       and team1_ids = array[v_p[1], v_p[4]]
  ), 'R6: round 1 untouched');
  perform pg_temp.check((select count(*) from public.schedule_runs where tournament_id = v_event) = 2,
    'R6: one run per round');

  -- R7: a player in the event's matches can be ticked back in after their
  -- registration is gone (a sub, say).
  update public.matches set score1 = 12, score2 = 12, completed = true
   where tournament_id = v_event and round = 2;
  delete from public.registrations where tournament_id = v_event and player_id = v_p[1];
  v_status := pg_temp.save(v_event, pg_temp.draw(3, v_p));
  perform pg_temp.check(v_status = 'saved', 'R7: in the matches counts as in, got ' || v_status);

  -- R8: nobody twice in a round, even if the draw slips past the checks above
  -- (the round's deferred check holds at commit).
  perform pg_temp.check(not exists (
    select 1 from public.matches m
     cross join unnest(m.team1_ids || m.team2_ids) x(id)
     where m.tournament_id = v_event
     group by m.round, x.id having count(*) > 1
  ), 'R8: nobody twice in a round');

  raise notice 'mexicano_rounds: all cases passed';
end $$;

rollback;
