-- ============================================================================
-- A schedule save in one transaction (20261205120000, #242).
--
-- Invented players only. One transaction, rolled back.
--
--   cat supabase/tests/_helpers.sql supabase/tests/save_schedule.sql | docker exec -i \
--     supabase_db_padel-lobsters psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
-- ============================================================================

begin;

set local client_min_messages = notice;

create function pg_temp.event(input_format text, input_days integer default -1)
returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.tournaments(name, date, time, duration, max_players, entry_mode, format)
  values ('Save schedule test', (now() at time zone 'Europe/Amsterdam')::date + input_days, '19:00',
          120, 12, 'individual', input_format)
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.match(input_round integer, input_players uuid[]) returns jsonb
language sql as $$
  select jsonb_build_object('round', input_round, 'court', '1',
    'team1_ids', to_jsonb(input_players[1:2]), 'team2_ids', to_jsonb(input_players[3:4]),
    'team1_level', 6, 'team2_level', 6)
$$;

create function pg_temp.save(input_event uuid, input_matches jsonb) returns text
language sql as $$
  select status from public.admin_save_schedule(input_event, input_matches)
$$;

do $$
declare
  v_admin uuid := pg_temp.player('Schedule Admin');
  v_p uuid[] := array[
    pg_temp.player('Schedule One'), pg_temp.player('Schedule Two'),
    pg_temp.player('Schedule Three'), pg_temp.player('Schedule Four')];
  v_event uuid := pg_temp.event('lobster_matching');
  v_status text;
begin
  -- S1: a player can't save a schedule.
  perform pg_temp.act(v_p[1]);
  begin
    perform pg_temp.save(v_event, jsonb_build_array(pg_temp.match(1, v_p)));
    raise exception 'FAILED: S1: a player saved a schedule';
  exception when others then
    perform pg_temp.check(sqlerrm not like 'FAILED%', 'S1: refused for a player: ' || sqlerrm);
  end;

  perform pg_temp.act(v_admin, input_admin => true);

  -- S2: saved, then replaced whole.
  v_status := pg_temp.save(v_event, jsonb_build_array(pg_temp.match(1, v_p), pg_temp.match(2, v_p)));
  perform pg_temp.check(v_status = 'saved', 'S2: first save, got ' || v_status);
  update public.matches set score1 = 10, score2 = 6, completed = true where tournament_id = v_event and round = 1;
  v_status := pg_temp.save(v_event, jsonb_build_array(pg_temp.match(1, v_p)));
  perform pg_temp.check(v_status = 'saved', 'S2: second save, got ' || v_status);
  perform pg_temp.check((select count(*) from public.matches where tournament_id = v_event) = 1,
    'S2: the old schedule is gone');
  perform pg_temp.check(exists (
    select 1 from public.matches where tournament_id = v_event and team1_level = 6 and not completed
  ), 'S2: the new schedule as sent');

  -- S3: a refused insert leaves the saved schedule, scores included (#242).
  update public.matches set score1 = 9, score2 = 7, completed = true where tournament_id = v_event;
  v_status := pg_temp.save(v_event, jsonb_build_array(pg_temp.match(1, v_p), pg_temp.match(1, v_p)));
  perform pg_temp.check(v_status = 'player_twice_in_round', 'S3: twice in a round, got ' || v_status);
  perform pg_temp.check(exists (
    select 1 from public.matches where tournament_id = v_event and score1 = 9 and score2 = 7
  ), 'S3: the scored schedule is still there');

  v_status := pg_temp.save(v_event, jsonb_build_array(jsonb_set(pg_temp.match(1, v_p), '{team1_ids,0}', '"x"')));
  perform pg_temp.check(v_status = 'invalid_input', 'S3: not an id, got ' || v_status);
  perform pg_temp.check((select count(*) from public.matches where tournament_id = v_event) = 1,
    'S3: still one match after a bad id');

  -- S4: other refusals.
  v_status := pg_temp.save(gen_random_uuid(), '[]');
  perform pg_temp.check(v_status = 'not_found', 'S4: unknown event, got ' || v_status);
  v_status := pg_temp.save(v_event, '{}');
  perform pg_temp.check(v_status = 'invalid_input', 'S4: not a list, got ' || v_status);
  v_status := pg_temp.save(pg_temp.event('lobster_matching', 7), jsonb_build_array(pg_temp.match(1, v_p)));
  perform pg_temp.check(v_status = 'not_locked', 'S4: before the lock, got ' || v_status);
  v_status := pg_temp.save(pg_temp.event('mexicano'), jsonb_build_array(pg_temp.match(1, v_p)));
  perform pg_temp.check(v_status = 'drawn_each_round', 'S4: a Mexicano, got ' || v_status);

  -- S5: a match sent with no team levels keeps them unknown (null), as Replace leaves them.
  v_status := pg_temp.save(v_event, jsonb_build_array(pg_temp.match(1, v_p) - 'team1_level' - 'team2_level'));
  perform pg_temp.check(v_status = 'saved', 'S5: no levels, got ' || v_status);
  perform pg_temp.check(exists (
    select 1 from public.matches where tournament_id = v_event and team1_level is null and team2_level is null
  ), 'S5: levels left null');

  -- S6: an empty list clears the schedule.
  v_status := pg_temp.save(v_event, '[]');
  perform pg_temp.check(v_status = 'saved', 'S6: empty, got ' || v_status);
  perform pg_temp.check(not exists (select 1 from public.matches where tournament_id = v_event),
    'S6: no matches left');

  raise notice 'save_schedule: all cases passed';
end $$;

rollback;
