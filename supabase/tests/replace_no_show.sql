-- ============================================================================
-- Replace a no-show (20261201120000, docs/event-system/ PLAN EV11, C-8).
--
-- Invented players only. One transaction, rolled back.
--
--   docker exec -i supabase_db_padel-lobsters \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
--     < supabase/tests/replace_no_show.sql
-- ============================================================================

begin;

set local client_min_messages = notice;

create function pg_temp.act(input_player uuid, input_role text default null) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', input_player, 'role', 'authenticated',
    'app_metadata', case when input_role is null then '{}'::json else json_build_object('role', input_role) end
  )::text, true);
end $$;

create function pg_temp.player(input_name text, input_status text default 'active') returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.players(name, email, playtomic_level, gender, status, role)
  values (input_name, lower(replace(input_name, ' ', '.')) || '@example.test', 3, 'f', input_status, 'player')
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.event(input_format text default 'lobster_matching', input_entry text default 'individual')
returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.tournaments(name, date, time, duration, max_players, entry_mode, format)
  values ('Replace test', (now() at time zone 'Europe/Amsterdam')::date - 1, '19:00', 120, 12,
          input_entry, input_format)
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.register(input_event uuid, input_player uuid, input_status text default 'registered',
                                 input_payment text default 'unpaid') returns void
language sql as $$
  insert into public.registrations(tournament_id, player_id, status, payment_status)
  values (input_event, input_player, input_status, input_payment)
$$;

create function pg_temp.match(input_event uuid, input_round int, input_team1 uuid[], input_team2 uuid[],
                              input_score1 int default null, input_score2 int default null) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.matches(tournament_id, round, court, team1_ids, team2_ids, team1_level, team2_level,
                             score1, score2, completed)
  values (input_event, input_round, '1', input_team1, input_team2, 5, 6, input_score1, input_score2,
          input_score1 is not null)
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.replace(input_event uuid, input_out uuid, input_in uuid default null,
                                input_guest text default null)
returns table(status text, in_player_id uuid, replaced_matches integer, no_show boolean)
language sql as $$
  select * from public.admin_replace_player(input_event, input_out, input_in, input_guest)
$$;

create function pg_temp.check(input_ok boolean, input_label text) returns void
language plpgsql as $$
begin
  if input_ok is distinct from true then
    raise exception 'FAILED: %', input_label;
  end if;
end $$;

create function pg_temp.refused(input_status text, input_expected text, input_label text) returns void
language sql as $$
  select pg_temp.check(input_status = input_expected,
                       input_label || ': expected ' || input_expected || ', got ' || coalesce(input_status, 'null'))
$$;

create function pg_temp.registrations(input_event uuid) returns jsonb
language sql as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'no_show_at' order by r.id), '[]'::jsonb)
    from public.registrations r where r.tournament_id = input_event
$$;

do $$
declare
  v_admin uuid := pg_temp.player('Replace Admin');
  v_p uuid[] := array[]::uuid[];
  v_member uuid := pg_temp.player('Replace Member');
  v_deleted uuid := pg_temp.player('Replace Deleted', 'deleted');
  v_placeholder uuid := pg_temp.player('Replace Placeholder', 'placeholder');
  v_inactive uuid := pg_temp.player('Replace Inactive', 'inactive');
  v_waiting uuid := pg_temp.player('Replace Waiting');
  v_cancelled uuid := pg_temp.player('Replace Cancelled');
  v_bench uuid := pg_temp.player('Replace Bench');
  v_no_level uuid := pg_temp.player('Replace No Level');
  v_event uuid := pg_temp.event();
  v_other uuid;
  v_m1 uuid; v_m2 uuid; v_m3 uuid; v_m4 uuid;
  v_m1_before jsonb;
  v_regs_before jsonb;
  v_r record;
  v_guest public.players%rowtype;
  v_reg public.registrations%rowtype;
  v_guests_before bigint;
  i int;
begin
  set constraints public.matches_one_place_per_round immediate;
  update public.players set role = 'admin' where id = v_admin;
  update public.players set playtomic_level = null where id = v_no_level;
  for i in 1..8 loop
    v_p := v_p || pg_temp.player('Replace Player ' || i);
    perform pg_temp.register(v_event, v_p[i], 'registered', case when i = 5 then 'paid' else 'unpaid' end);
  end loop;
  perform pg_temp.register(v_event, v_bench);
  perform pg_temp.register(v_event, v_waiting, 'waitlist');
  perform pg_temp.register(v_event, v_cancelled, 'cancelled');

  -- Round 1: one scored, one not. Round 2: both unscored.
  v_m1 := pg_temp.match(v_event, 1, array[v_p[1], v_p[2]], array[v_p[3], v_p[4]], 6, 4);
  v_m2 := pg_temp.match(v_event, 1, array[v_p[5], v_p[6]], array[v_p[7], v_p[8]]);
  v_m3 := pg_temp.match(v_event, 2, array[v_p[1], v_p[5]], array[v_p[2], v_p[6]]);
  v_m4 := pg_temp.match(v_event, 2, array[v_p[3], v_p[7]], array[v_p[4], v_p[8]]);
  select to_jsonb(m) into v_m1_before from public.matches m where m.id = v_m1;
  v_regs_before := pg_temp.registrations(v_event);
  select count(*) into v_guests_before from public.players p where p.status = 'guest';

  -- R1: admin only.
  perform pg_temp.act(v_p[2]);
  begin
    perform pg_temp.replace(v_event, v_p[1], v_member);
    raise exception 'FAILED: R1: a player should not replace';
  exception when raise_exception then
    perform pg_temp.check(sqlerrm like 'unauthorized%', 'R1: refused with ' || sqlerrm);
  end;
  perform pg_temp.act(v_admin, 'admin');

  -- R2: exactly one of a member or a guest name.
  select * into v_r from pg_temp.replace(v_event, v_p[1]);
  perform pg_temp.refused(v_r.status, 'invalid_input', 'R2: neither');
  select * into v_r from pg_temp.replace(v_event, v_p[1], v_member, 'Sam');
  perform pg_temp.refused(v_r.status, 'invalid_input', 'R2: both');

  -- R3: an unknown event.
  select * into v_r from pg_temp.replace(gen_random_uuid(), v_p[1], v_member);
  perform pg_temp.refused(v_r.status, 'not_found', 'R3');

  -- R4: an event that records no matches.
  v_other := pg_temp.event('signup_only');
  perform pg_temp.register(v_other, v_p[1]);
  select * into v_r from pg_temp.replace(v_other, v_p[1], v_member);
  perform pg_temp.refused(v_r.status, 'no_matches', 'R4: signup only');
  v_other := pg_temp.event('king_of_court', 'team');
  select * into v_r from pg_temp.replace(v_other, v_p[1], v_member);
  perform pg_temp.refused(v_r.status, 'no_matches', 'R4: King of the Court');

  -- R5: ratings applied, by status or by a rating event.
  v_other := pg_temp.event();
  perform pg_temp.register(v_other, v_p[1]);
  perform pg_temp.match(v_other, 1, array[v_p[1], v_p[2]], array[v_p[3], v_p[4]]);
  update public.tournaments set status = 'completed' where id = v_other;
  select * into v_r from pg_temp.replace(v_other, v_p[1], v_member);
  perform pg_temp.refused(v_r.status, 'ratings_applied', 'R5: completed');
  update public.tournaments set status = 'upcoming' where id = v_other;
  insert into public.rating_events(kind, tournament_id, player_id, prior_mu, prior_sigma, proposed_delta, applied_delta, breakdown)
  values ('tournament', v_other, v_p[2], 3, 1, 0, 0, '[]');
  select * into v_r from pg_temp.replace(v_other, v_p[1], v_member);
  perform pg_temp.refused(v_r.status, 'ratings_applied', 'R5: rating event');

  -- R5b: before the lock (12 hours before the start), the list is in charge.
  -- No schedule can be saved before the lock (EV12): the match goes in while
  -- the event is past, then the event moves to tomorrow.
  v_other := pg_temp.event();
  perform pg_temp.register(v_other, v_p[1]);
  perform pg_temp.match(v_other, 1, array[v_p[1], v_p[2]], array[v_p[3], v_p[4]]);
  update public.tournaments set date = (now() at time zone 'Europe/Amsterdam')::date + 1 where id = v_other;
  select * into v_r from pg_temp.replace(v_other, v_p[1], null, 'Sam');
  perform pg_temp.refused(v_r.status, 'not_locked', 'R5b: a guest before the lock');
  select * into v_r from pg_temp.replace(v_other, v_p[1], v_member);
  perform pg_temp.refused(v_r.status, 'not_locked', 'R5b: a member before the lock');

  -- L1: from the lock, before the start, a dropout is a no-show a guest can fill.
  v_other := pg_temp.event();
  update public.tournaments
     set date = ((now() + interval '6 hours') at time zone 'Europe/Amsterdam')::date,
         time = to_char((now() + interval '6 hours') at time zone 'Europe/Amsterdam', 'HH24:MI')
   where id = v_other;
  perform pg_temp.check(private.event_locked(v_other) and now() < public.tournament_start_ts(v_other),
                        'L1: six hours out is locked and not started');
  perform pg_temp.register(v_other, v_p[1]);
  perform pg_temp.match(v_other, 1, array[v_p[1], v_p[2]], array[v_p[3], v_p[4]]);
  select * into v_r from pg_temp.replace(v_other, v_p[1], null, 'Sam');
  perform pg_temp.check(v_r.status = 'replaced' and v_r.no_show, 'L1: replaced and a no-show, got ' || to_jsonb(v_r)::text);
  perform pg_temp.check(not private.event_locked(v_other, public.tournament_start_ts(v_other) - interval '12 hours 1 minute')
                        and private.event_locked(v_other, public.tournament_start_ts(v_other) - interval '12 hours'),
                        'L1: the lock falls exactly 12 hours before the start');
  select count(*) into v_guests_before from public.players p where p.status = 'guest';

  -- R6: the player out must hold a registered spot.
  select * into v_r from pg_temp.replace(v_event, v_member, v_bench);
  perform pg_temp.refused(v_r.status, 'not_registered', 'R6: no registration');
  select * into v_r from pg_temp.replace(v_event, v_waiting, v_member);
  perform pg_temp.refused(v_r.status, 'not_registered', 'R6: waitlist');
  select * into v_r from pg_temp.replace(v_event, v_cancelled, v_member);
  perform pg_temp.refused(v_r.status, 'not_registered', 'R6: cancelled');

  -- R7: the player out must be in an unscored match.
  select * into v_r from pg_temp.replace(v_event, v_bench, v_member);
  perform pg_temp.refused(v_r.status, 'not_in_unscored_match', 'R7: in no match');

  -- R8: the member in must be an active, undeleted account.
  select * into v_r from pg_temp.replace(v_event, v_p[1], v_deleted);
  perform pg_temp.refused(v_r.status, 'invalid_member', 'R8: deleted');
  select * into v_r from pg_temp.replace(v_event, v_p[1], v_placeholder);
  perform pg_temp.refused(v_r.status, 'invalid_member', 'R8: placeholder');
  select * into v_r from pg_temp.replace(v_event, v_p[1], v_inactive);
  perform pg_temp.refused(v_r.status, 'invalid_member', 'R8: inactive');
  select * into v_r from pg_temp.replace(v_event, v_p[1], gen_random_uuid());
  perform pg_temp.refused(v_r.status, 'invalid_member', 'R8: unknown');
  select * into v_r from pg_temp.replace(v_event, v_p[1], v_no_level);
  perform pg_temp.refused(v_r.status, 'member_needs_level', 'R8: a member with no level');

  -- R9: nobody plays twice in a round, scored match or not.
  select * into v_r from pg_temp.replace(v_event, v_p[5], v_p[7]);
  perform pg_temp.refused(v_r.status, 'already_in_round', 'R9: in an unscored match of the round');
  select * into v_r from pg_temp.replace(v_event, v_p[1], v_p[1]);
  perform pg_temp.refused(v_r.status, 'already_in_round', 'R9: the player out themselves');

  -- R10: a guest's name follows the name rules.
  select * into v_r from pg_temp.replace(v_event, v_p[5], null, '   ');
  perform pg_temp.refused(v_r.status, 'invalid_name', 'R10: blank');
  select * into v_r from pg_temp.replace(v_event, v_p[5], null, 'Anonymous Crab');
  perform pg_temp.refused(v_r.status, 'invalid_name', 'R10: reserved');
  select * into v_r from pg_temp.replace(v_event, v_p[5], null, repeat('x', 101));
  perform pg_temp.refused(v_r.status, 'invalid_name', 'R10: too long');

  perform pg_temp.check((select count(*) from public.players p where p.status = 'guest') = v_guests_before,
                        'R: a refusal creates no guest');
  perform pg_temp.check(pg_temp.registrations(v_event) = v_regs_before, 'R: refusals change no registration');

  -- H1: leaving halfway. Player 1 played the scored round 1, so only round 2 moves to the member.
  select * into v_r from pg_temp.replace(v_event, v_p[1], v_member);
  perform pg_temp.check(v_r.status = 'replaced' and v_r.in_player_id = v_member and v_r.replaced_matches = 1
                        and not v_r.no_show, 'H1: replaced in one match, not a no-show, got ' || to_jsonb(v_r)::text);
  perform pg_temp.check((select to_jsonb(m) from public.matches m where m.id = v_m1) = v_m1_before,
                        'H1: the scored match is untouched');
  perform pg_temp.check((select m.team1_ids = array[v_member, v_p[5]] from public.matches m where m.id = v_m3),
                        'H1: the member takes the place in round 2');
  select * into v_reg from public.registrations r where r.tournament_id = v_event and r.player_id = v_p[1];
  perform pg_temp.check(v_reg.no_show_at is null, 'H1: no no-show mark');
  perform pg_temp.check(not exists (select 1 from public.registrations r
                                     where r.tournament_id = v_event and r.player_id = v_member),
                        'H1: the member gets no registration');
  perform pg_temp.check((select m.team1_level is null and m.team2_level = 6 from public.matches m where m.id = v_m3),
                        'H1: the sub''s team level is cleared, the other team''s kept');

  -- H2: player 1 now plays only the scored round 1, and still counts there.
  select * into v_r from pg_temp.replace(v_event, v_p[6], v_p[1]);
  perform pg_temp.refused(v_r.status, 'already_in_round', 'H2: in a scored match of the round');

  -- H3: a second replace of the same player finds no unscored match.
  select * into v_r from pg_temp.replace(v_event, v_p[1], v_bench);
  perform pg_temp.refused(v_r.status, 'not_in_unscored_match', 'H3: only scored matches left');

  -- N1: a no-show. Player 5 has no scored match: a guest takes both, and the spot is marked.
  select * into v_r from pg_temp.replace(v_event, v_p[5], null, '  Mary   Ann ');
  perform pg_temp.check(v_r.status = 'replaced' and v_r.replaced_matches = 2 and v_r.no_show,
                        'N1: replaced in two matches, a no-show, got ' || to_jsonb(v_r)::text);
  select * into v_guest from public.players p where p.id = v_r.in_player_id;
  perform pg_temp.check(v_guest.status = 'guest' and v_guest.name = 'Mary Ann' and v_guest.email is null,
                        'N1: a guest with the tidied name and no email, got ' || to_jsonb(v_guest)::text);
  perform pg_temp.check(not exists (select 1 from auth.users u where u.id = v_guest.id), 'N1: the guest has no account');
  perform pg_temp.check(not exists (select 1 from public.matches m where m.tournament_id = v_event
                                     and v_p[5] = any(m.team1_ids || m.team2_ids)), 'N1: player 5 is out of every match');
  perform pg_temp.check((select count(*) from public.matches m where m.tournament_id = v_event
                          and v_guest.id = any(m.team1_ids || m.team2_ids)) = 2, 'N1: the guest is in both');
  select * into v_reg from public.registrations r where r.tournament_id = v_event and r.player_id = v_p[5];
  perform pg_temp.check(v_reg.no_show_at is not null and v_reg.status = 'registered' and v_reg.payment_status = 'paid',
                        'N1: marked a no-show, still registered and paid');

  -- P1: registrations, payments and capacity untouched, apart from the mark.
  perform pg_temp.check(pg_temp.registrations(v_event) = v_regs_before,
                        'P1: registrations unchanged but for no_show_at');
  perform pg_temp.check((select c.registered_count from public.public_tournament_registration_counts c
                          where c.tournament_id = v_event) = 9, 'P1: the public count is unchanged');

  -- G1: a guest can't be registered, by any path.
  begin
    perform pg_temp.register(v_event, v_guest.id, 'waitlist');
    raise exception 'FAILED: G1: a guest registration should be refused';
  exception when raise_exception then
    perform pg_temp.check(sqlerrm = 'player_is_guest', 'G1: refused with ' || sqlerrm);
  end;
  select * into v_r from pg_temp.replace(v_event, v_p[6], v_guest.id);
  perform pg_temp.refused(v_r.status, 'invalid_member', 'G1: a guest is not a member to put in');

  -- G2: a guest isn't a played night, and a guest's name blocks no signup.
  perform pg_temp.check(not private.has_played_night(v_guest.id), 'G2: no played night');
  perform pg_temp.check(public.before_user_created_hook(jsonb_build_object('user', jsonb_build_object(
    'user_metadata', jsonb_build_object('name', 'Mary Ann')))) = '{}'::jsonb, 'G2: signup with the guest''s name');

  -- G4: a guest stays a guest, and a member can't become one.
  begin
    update public.players set status = 'active' where id = v_guest.id;
    raise exception 'FAILED: G4: a guest should not become active';
  exception when raise_exception then
    perform pg_temp.check(sqlerrm = 'guest_status_fixed', 'G4: guest to active refused with ' || sqlerrm);
  end;
  begin
    update public.players set status = 'guest' where id = v_bench;
    raise exception 'FAILED: G4: a member should not become a guest';
  exception when raise_exception then
    perform pg_temp.check(sqlerrm = 'guest_status_fixed', 'G4: member to guest refused with ' || sqlerrm);
  end;
  begin
    insert into public.registrations(tournament_id, player_id, status) values (v_event, v_guest.id, null);
    raise exception 'FAILED: G4: a guest row with no status should be refused';
  exception when raise_exception then
    perform pg_temp.check(sqlerrm = 'player_is_guest', 'G4: null status refused with ' || sqlerrm);
  end;

  -- T1: a transfer to a sub can't put them twice in a round. Player 2 and the
  -- member share round 2's match since H1. From the lock no transfer runs at
  -- all (EV12); a schedule save is still held by the round check.
  select * into v_r from public.admin_transfer_registration(v_event, v_p[2], v_member);
  perform pg_temp.check(v_r.status = 'transfers_closed', 'T1: transfer refused at the lock, got ' || v_r.status);
  begin
    perform pg_temp.match(v_event, 1, array[v_bench, v_guest.id], array[v_waiting, v_cancelled]);
    raise exception 'FAILED: T1: a new match should not reuse a round-1 player';
  exception when raise_exception then
    perform pg_temp.check(sqlerrm = 'player_twice_in_round', 'T1: a new match refused with ' || sqlerrm);
  end;

  -- G3: signed out, a guest is invisible.
  set local role anon;
  perform pg_temp.check(public.signup_name_match('mary ann') = 'none', 'G3: no name match for a guest');
  begin
    perform 1 from public.players_public where id = v_guest.id;
    raise exception 'FAILED: G3: anon should not read players_public';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.players where id = v_guest.id;
    raise exception 'FAILED: G3: anon should not read players';
  exception when insufficient_privilege then null;
  end;
  reset role;

  raise notice 'replace_no_show: all cases passed';
end $$;

rollback;
