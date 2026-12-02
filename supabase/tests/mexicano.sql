-- ============================================================================
-- The Mexicano preset (20261204120000, docs/event-system/ PLAN EV15, C-10).
--
-- Invented players only. One transaction, rolled back.
--
--   cat supabase/tests/_helpers.sql supabase/tests/mexicano.sql | docker exec -i \
--     supabase_db_padel-lobsters psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
-- ============================================================================

begin;

set local client_min_messages = notice;

-- Yesterday evening: past the lock, so Replace is open.
create function pg_temp.event(input_format text, input_entry text default 'individual')
returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.tournaments(name, date, time, duration, max_players, entry_mode, format)
  values ('Mexicano test', (now() at time zone 'Europe/Amsterdam')::date - 1, '19:00', 120, 12,
          input_entry, input_format)
  returning id into v_id;
  return v_id;
end $$;

-- Four registered players in one unscored round-1 match.
create function pg_temp.drawn(input_event uuid, input_players uuid[]) returns void
language plpgsql as $$
begin
  insert into public.registrations(tournament_id, player_id, status, payment_status)
  select input_event, p, 'registered', 'unpaid' from unnest(input_players) p;
  insert into public.matches(tournament_id, round, court, team1_ids, team2_ids)
  values (input_event, 1, '1', input_players[1:2], input_players[3:4]);
end $$;

create function pg_temp.replace_status(input_event uuid, input_out uuid, input_in uuid) returns text
language sql as $$
  select status from public.admin_replace_player(input_event, input_out, input_in, null)
$$;

do $$
declare
  v_admin uuid := pg_temp.player('Mexicano Admin');
  v_p uuid[] := array[
    pg_temp.player('Mexicano One'), pg_temp.player('Mexicano Two'),
    pg_temp.player('Mexicano Three'), pg_temp.player('Mexicano Four')];
  v_sub uuid := pg_temp.player('Mexicano Sub');
  v_event uuid;
  v_status text;
begin
  -- M1: a solo Mexicano saves.
  v_event := pg_temp.event('mexicano');
  perform pg_temp.check(
    (select format from public.tournaments where id = v_event) = 'mexicano', 'M1: solo Mexicano saved');

  -- M2: a team Mexicano is refused.
  begin
    perform pg_temp.event('mexicano', 'team');
    raise exception 'FAILED: M2: a team Mexicano should be refused';
  exception when check_violation then
    perform pg_temp.check(sqlerrm like '%tournaments_mexicano_is_individual%', 'M2: refused by ' || sqlerrm);
  end;

  -- M3: Replace works on a Mexicano.
  perform pg_temp.drawn(v_event, v_p);
  perform pg_temp.act(v_admin, input_admin => true);
  v_status := pg_temp.replace_status(v_event, v_p[1], v_sub);
  perform pg_temp.check(v_status = 'replaced', 'M3: Replace on a Mexicano, got ' || v_status);
  perform pg_temp.check(exists (
    select 1 from public.matches where tournament_id = v_event and v_sub = any(team1_ids)
  ), 'M3: the sub is in the match');

  -- M4: a null format counts as Americano, so Replace works there too (C-10).
  v_event := pg_temp.event(null);
  perform pg_temp.drawn(v_event, v_p);
  v_status := pg_temp.replace_status(v_event, v_p[1], v_sub);
  perform pg_temp.check(v_status = 'replaced', 'M4: Replace on a null format, got ' || v_status);

  -- M5: presets that record no matches still answer no_matches.
  v_event := pg_temp.event('signup_only');
  perform pg_temp.drawn(v_event, v_p);
  v_status := pg_temp.replace_status(v_event, v_p[1], v_sub);
  perform pg_temp.check(v_status = 'no_matches', 'M5: Replace on signup only, got ' || v_status);

  -- M6: the helper itself.
  perform pg_temp.check(private.records_matches('lobster_matching'), 'M6: Americano records matches');
  perform pg_temp.check(private.records_matches('mexicano'), 'M6: Mexicano records matches');
  perform pg_temp.check(private.records_matches(null), 'M6: null records matches');
  perform pg_temp.check(not private.records_matches('king_of_court'), 'M6: King of the Court does not');
  perform pg_temp.check(not private.records_matches('signup_only'), 'M6: Signup only does not');

  raise notice 'mexicano: all cases passed';
end $$;

rollback;
