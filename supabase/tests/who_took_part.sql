-- ============================================================================
-- Who took part, in the raffle and the Oscars (20261203120000,
-- docs/event-system C-15, EV-D22). After a Replace the no-show is out of the
-- draw and the vote, and the member sub who played is in; a guest sub never is.
-- The shared rule itself is in event_participants.sh.
--
-- Invented players only. One transaction, rolled back.
--
--   docker exec -i supabase_db_padel-lobsters \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
--     < supabase/tests/who_took_part.sql
-- ============================================================================

begin;

create function pg_temp.player(input_name text, input_role player_role default 'player') returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.players(name, email, playtomic_level, gender, status, role)
  values (input_name, lower(replace(input_name, ' ', '.')) || '@example.test', 3, 'f', 'active', input_role)
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.act(input_player uuid, input_admin boolean) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', input_player, 'role', 'authenticated',
    'app_metadata', case when input_admin then json_build_object('role', 'admin') else '{}'::json end
  )::text, true);
end $$;

create function pg_temp.check(input_ok boolean, input_label text) returns void
language plpgsql as $$
begin
  if input_ok is distinct from true then
    raise exception 'FAILED: %', input_label;
  end if;
end $$;

do $$
declare
  v_admin uuid := pg_temp.player('Ada Tookpart', 'admin');
  v_played uuid := pg_temp.player('Pia Tookpart');
  v_other uuid := pg_temp.player('Oli Tookpart');
  v_third uuid := pg_temp.player('Tom Tookpart');
  v_absent uuid := pg_temp.player('Nia Tookpart');
  v_sub uuid := pg_temp.player('Sam Tookpart');
  v_guest uuid;
  v_t uuid;
  v_session uuid;
  v_category uuid;
  v_winners uuid[];
begin
  insert into public.players(name, status) values ('Gus', 'guest') returning id into v_guest;
  insert into public.tournaments(name, date, time, duration, max_players, entry_mode, format)
  values ('Took part test', (now() at time zone 'Europe/Amsterdam')::date - 1, '19:00', 120, 8,
          'individual', 'lobster_matching')
  returning id into v_t;
  insert into public.registrations(tournament_id, player_id, status)
  values (v_t, v_played, 'registered'), (v_t, v_other, 'registered'),
         (v_t, v_third, 'registered'), (v_t, v_absent, 'registered');
  -- The no-show was replaced by the member sub in one match and by a guest in the other.
  insert into public.matches(tournament_id, round, court, team1_ids, team2_ids, team1_level, team2_level)
  values (v_t, 1, '1', array[v_played, v_sub], array[v_other, v_third], 5, 5),
         (v_t, 2, '1', array[v_played, v_guest], array[v_other, v_third], 5, 5);
  update public.registrations set no_show_at = now() where tournament_id = v_t and player_id = v_absent;

  insert into public.lobster_oscars_sessions(tournament_id, started_at)
  values (v_t, now()) returning id into v_session;
  insert into public.lobster_oscars_categories(session_id, name)
  values (v_session, 'Best smash') returning id into v_category;

  -- R1: the draw's pool is the four who played as members.
  perform pg_temp.act(v_admin, true);
  select array_agg(w.player_id order by w.player_id) into v_winners
    from public.admin_draw_raffle_winners(v_t, 10) w;
  perform pg_temp.check(v_winners = (select array_agg(x order by x) from unnest(array[v_played, v_other, v_third, v_sub]) x),
                        'R1: the draw has the sub, not the no-show or the guest');

  -- R2: the ineligible list reads the same pool (everyone has now won here).
  perform pg_temp.check((select count(*) from public.admin_get_raffle_ineligible(v_t)) = 4,
                        'R2: ineligible lists the four who took part');

  -- O1-O4: the sub votes and can be voted for; the no-show can do neither.
  perform pg_temp.act(v_sub, false);
  perform pg_temp.check(public.lobster_oscars_cast_vote(v_category, v_played) = 'voted', 'O1: the sub votes');
  perform pg_temp.act(v_played, false);
  perform pg_temp.check(public.lobster_oscars_cast_vote(v_category, v_sub) = 'voted', 'O2: a vote for the sub');
  perform pg_temp.check(public.lobster_oscars_cast_vote(v_category, v_absent) = 'invalid_target',
                        'O3: no vote for the no-show');
  perform pg_temp.check(public.lobster_oscars_cast_vote(v_category, v_guest) = 'invalid_target',
                        'O4: no vote for a guest');
  perform pg_temp.act(v_absent, false);
  perform pg_temp.check(public.lobster_oscars_cast_vote(v_category, v_played) = 'voter_not_registered',
                        'O5: the no-show cannot vote');

  -- O6-O7: the admin's voters list and turnout count the same four.
  perform pg_temp.act(v_admin, true);
  perform pg_temp.check((select count(*) from public.lobster_oscars_admin_get_category_voters(v_category)) = 4,
                        'O6: four voters listed');
  perform pg_temp.check((select max(total_participants) from public.lobster_oscars_admin_get_stats(v_t)) = 4,
                        'O7: turnout out of four');

  raise notice 'who took part, raffle and Oscars ok';
end $$;

rollback;
