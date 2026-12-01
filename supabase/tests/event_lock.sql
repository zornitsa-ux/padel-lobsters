-- ============================================================================
-- The lock (20261202120000, docs/event-system/ PLAN EV12, C-9, EV-D12).
--
-- Every edit to the registration list, by players and admins, just before
-- the lock and at it; payments after it; no schedule before it.
--
-- Invented players only. One transaction, rolled back.
--
--   docker exec -i supabase_db_padel-lobsters \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
--     < supabase/tests/event_lock.sql
-- ============================================================================

begin;

set local client_min_messages = notice;

create function pg_temp.act(input_player uuid, input_admin boolean default false) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', input_player, 'role', 'authenticated',
    'app_metadata', case when input_admin then json_build_object('role', 'admin') else '{}'::json end
  )::text, true);
end $$;

create function pg_temp.player(input_name text) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.players(name, email, playtomic_level, gender, status, role)
  values (input_name, lower(replace(input_name, ' ', '.')) || '@example.test', 3, 'f', 'active', 'player')
  returning id into v_id;
  return v_id;
end $$;

-- An event ten days out: the list is open.
create function pg_temp.event(input_max integer default 8, input_format text default 'lobster_matching',
                              input_entry text default 'individual') returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.tournaments(name, date, time, duration, max_players, entry_mode, format)
  values ('Lock test', (now() at time zone 'Europe/Amsterdam')::date + 10, '19:00', 90, input_max,
          input_entry, input_format)
  returning id into v_id;
  return v_id;
end $$;

-- Moves the start so the lock (start - 12 hours) falls a minute after now
-- ('before') or exactly at now's minute ('lock'). Times are whole minutes,
-- and now() is fixed for the transaction.
create function pg_temp.at(input_event uuid, input_when text) returns void
language plpgsql as $$
declare v_start timestamptz := date_trunc('minute', now()) + interval '12 hours'
                               + case input_when when 'before' then interval '1 minute' else interval '0' end;
begin
  update public.tournaments
     set date = (v_start at time zone 'Europe/Amsterdam')::date,
         time = to_char(v_start at time zone 'Europe/Amsterdam', 'HH24:MI')
   where id = input_event;
  if private.event_locked(input_event) is distinct from (input_when = 'lock') then
    raise exception 'FAILED: % is not % the lock', input_event, input_when;
  end if;
end $$;

create function pg_temp.register(input_event uuid, input_player uuid, input_status text default 'registered')
returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.registrations(tournament_id, player_id, status, payment_status)
  values (input_event, input_player, input_status, 'unpaid')
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.reg(input_event uuid, input_player uuid) returns uuid
language sql as $$
  select r.id from public.registrations r
   where r.tournament_id = input_event and r.player_id = input_player and r.status <> 'cancelled'
$$;

create function pg_temp.check(input_ok boolean, input_label text) returns void
language plpgsql as $$
begin
  if input_ok is not true then
    raise exception 'FAILED: %', input_label;
  end if;
end $$;

create function pg_temp.is(input_got text, input_want text, input_label text) returns void
language plpgsql as $$
begin
  perform pg_temp.check(input_got is not distinct from input_want,
                        input_label || ': want ' || input_want || ', got ' || coalesce(input_got, 'null'));
end $$;

do $$
declare
  v_admin uuid := pg_temp.player('Ada Locktest');
  v_p uuid[] := array[]::uuid[];
  v_e uuid;
  v_xfer uuid;
  v_team uuid;
  v_r record;
  i int;
begin
  update public.players set role = 'admin' where id = v_admin;
  for i in 1..12 loop
    v_p := v_p || pg_temp.player('Lock Player' || i);
  end loop;

  -- ── Signups and the waitlist ─────────────────────────────────────────────
  v_e := pg_temp.event(input_max => 1);
  perform pg_temp.at(v_e, 'before');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.register_for_tournament(v_e, v_p[1]);
  perform pg_temp.is(v_r.status, 'registered', 'S1: a player signs up just before the lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.register_for_tournament(v_e, v_p[2]);
  perform pg_temp.is(v_r.status, 'waitlist', 'S1: an admin adds to the waitlist just before the lock');
  perform pg_temp.at(v_e, 'lock');
  perform pg_temp.act(v_p[3]);
  select * into v_r from public.register_for_tournament(v_e, v_p[3]);
  perform pg_temp.is(v_r.status, 'registration_closed', 'S1: a player at the lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.register_for_tournament(v_e, v_p[3]);
  perform pg_temp.is(v_r.status, 'registration_closed', 'S1: an admin at the lock');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.register_for_tournament(v_e, v_p[1]);
  perform pg_temp.is(v_r.status, 'already_registered', 'S1: a retry from someone who is in says so');
  raise notice 'S1 ok: signups and the waitlist close at the lock, for admins too';

  -- ── Cancels and promotions (admin only) ─────────────────────────────────
  v_e := pg_temp.event(input_max => 1);
  perform pg_temp.register(v_e, v_p[1]);
  perform pg_temp.register(v_e, v_p[2], 'waitlist');
  perform pg_temp.register(v_e, v_p[3], 'waitlist');
  perform pg_temp.act(v_admin, true);
  perform pg_temp.at(v_e, 'lock');
  select * into v_r from public.cancel_registration(pg_temp.reg(v_e, v_p[1]));
  perform pg_temp.is(v_r.status, 'registration_closed', 'C1: cancel at the lock');
  select * into v_r from public.cancel_registration(pg_temp.reg(v_e, v_p[2]));
  perform pg_temp.is(v_r.status, 'registration_closed', 'C1: leaving the waitlist at the lock');
  update public.tournaments set max_players = 2 where id = v_e;
  select * into v_r from public.promote_waitlist_registration(pg_temp.reg(v_e, v_p[2]));
  perform pg_temp.is(v_r.status, 'registration_closed', 'C1: promote at the lock');
  perform pg_temp.check((select count(*) from public.registrations r
                          where r.tournament_id = v_e and r.status = 'cancelled') = 0
                        and (select r.status from public.registrations r where r.id = pg_temp.reg(v_e, v_p[2])) = 'waitlist',
                        'C1: nothing changed at the lock');
  perform pg_temp.at(v_e, 'before');
  select * into v_r from public.promote_waitlist_registration(pg_temp.reg(v_e, v_p[2]));
  perform pg_temp.is(v_r.status, 'promoted', 'C1: promote just before the lock');
  select * into v_r from public.cancel_registration(pg_temp.reg(v_e, v_p[1]));
  perform pg_temp.is(v_r.status, 'cancelled', 'C1: cancel just before the lock');
  perform pg_temp.is(v_r.promoted_player_id::text, v_p[3]::text, 'C1: the cancel promotes the next in line');
  raise notice 'C1 ok: cancels and promotions close at the lock';

  -- ── Transfers ────────────────────────────────────────────────────────────
  v_e := pg_temp.event();
  perform pg_temp.register(v_e, v_p[1]);
  perform pg_temp.register(v_e, v_p[2]);
  perform pg_temp.register(v_e, v_p[3]);
  perform pg_temp.at(v_e, 'before');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.create_transfer(v_p[4], v_e);
  perform pg_temp.is(v_r.status, 'ok', 'T1: a player offers just before the lock');
  v_xfer := v_r.transfer_id;
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.create_transfer(v_p[5], v_e, v_p[2]);
  perform pg_temp.is(v_r.status, 'ok', 'T1: an admin offers for a player just before the lock');
  select * into v_r from public.admin_transfer_registration(v_e, v_p[3], v_p[6]);
  perform pg_temp.is(v_r.status, 'accepted', 'T1: an admin transfer just before the lock');

  perform pg_temp.at(v_e, 'lock');
  perform pg_temp.act(v_p[2]);
  select * into v_r from public.create_transfer(v_p[7], v_e);
  perform pg_temp.is(v_r.status, 'transfers_closed', 'T2: a player offers at the lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.admin_transfer_registration(v_e, v_p[6], v_p[7]);
  perform pg_temp.is(v_r.status, 'transfers_closed', 'T2: an admin transfer at the lock');
  perform pg_temp.act(v_p[4]);
  select * into v_r from public.respond_to_transfer(v_xfer, true);
  perform pg_temp.is(v_r.status, 'transfers_closed', 'T2: accepting at the lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.admin_force_accept_transfer(
    (select id from public.registration_transfers where tournament_id = v_e and from_player_id = v_p[2]));
  perform pg_temp.is(v_r.status, 'transfers_closed', 'T2: an admin force-accept at the lock');
  perform pg_temp.check(not exists (select 1 from public.registrations r
                                     where r.tournament_id = v_e and r.player_id in (v_p[4], v_p[5], v_p[7])),
                        'T2: no spot moved at the lock');
  raise notice 'T1/T2 ok: transfers close at the lock, for admins too';

  -- From the lock players change nothing (Jon, 1 Dec): no decline, no
  -- withdrawing their own offer. An admin can still cancel an offer.
  v_e := pg_temp.event();
  perform pg_temp.register(v_e, v_p[1]);
  perform pg_temp.register(v_e, v_p[2]);
  perform pg_temp.register(v_e, v_p[3]);
  perform pg_temp.register(v_e, v_p[8], 'waitlist');
  perform pg_temp.at(v_e, 'before');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.create_transfer(v_p[8], v_e);
  perform pg_temp.act(v_p[2]);
  select * into v_r from public.create_transfer(v_p[9], v_e);
  v_xfer := v_r.transfer_id;
  perform pg_temp.act(v_p[3]);
  select * into v_r from public.create_transfer(v_p[10], v_e);
  perform pg_temp.act(v_p[9]);
  select * into v_r from public.respond_to_transfer(v_xfer, false);
  perform pg_temp.is(v_r.status, 'declined', 'T3: a decline just before the lock');

  perform pg_temp.at(v_e, 'lock');
  perform pg_temp.act(v_p[8]);
  select * into v_r from public.respond_to_transfer(
    (select id from public.registration_transfers where tournament_id = v_e and from_player_id = v_p[1]), false);
  perform pg_temp.is(v_r.status, 'transfers_closed', 'T3: a decline at the lock');
  perform pg_temp.is((select r.status from public.registrations r where r.id = pg_temp.reg(v_e, v_p[8])),
                     'waitlist', 'T3: the decline left the recipient''s waitlist spot alone');
  perform pg_temp.act(v_p[3]);
  select * into v_r from public.cancel_transfer(
    (select id from public.registration_transfers where tournament_id = v_e and from_player_id = v_p[3]));
  perform pg_temp.is(v_r.status, 'transfers_closed', 'T3: a player withdraws their offer at the lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.admin_cancel_transfer(
    (select id from public.registration_transfers where tournament_id = v_e and from_player_id = v_p[3]));
  perform pg_temp.is(v_r.status, 'cancelled', 'T3: an admin cancels a pending offer after the lock');
  raise notice 'T3 ok: from the lock a player can''t decline or withdraw; an admin can cancel';

  -- ── Payments stand apart (Principle 6) ──────────────────────────────────
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.set_registration_payment(pg_temp.reg(v_e, v_p[1]), 'pending_confirmation', 'tikkie');
  perform pg_temp.is(v_r.status, 'ok', 'P1: a player marks a payment after the lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.set_registration_payment(pg_temp.reg(v_e, v_p[1]), 'paid', 'tikkie');
  perform pg_temp.is(v_r.status, 'ok', 'P1: an admin marks a payment after the lock');
  raise notice 'P1 ok: payments still change after the lock';

  -- ── Team events ──────────────────────────────────────────────────────────
  v_e := pg_temp.event(input_max => 4, input_format => 'king_of_court', input_entry => 'team');
  perform pg_temp.at(v_e, 'before');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[1], v_p[2]);
  perform pg_temp.is(v_r.status, 'registered', 'K1: a captain signs up just before the lock');
  v_team := v_r.team_id;
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[3], v_p[4]);
  perform pg_temp.is(v_r.status, 'registered', 'K1: an admin signs a pair up just before the lock');
  select * into v_r from public.register_team_for_tournament(v_e, v_p[5], v_p[6]);
  perform pg_temp.is(v_r.status, 'waitlist', 'K1: the next pair waits');

  perform pg_temp.at(v_e, 'lock');
  perform pg_temp.act(v_p[7]);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[7], v_p[8]);
  perform pg_temp.is(v_r.status, 'registration_closed', 'K2: a captain at the lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[7], v_p[8]);
  perform pg_temp.is(v_r.status, 'registration_closed', 'K2: an admin at the lock');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[1], v_p[2]);
  perform pg_temp.is(v_r.status, 'already_registered', 'K2: a captain''s retry says the team is in');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.cancel_my_team(v_team);
  perform pg_temp.is(v_r.status, 'cancel_closed', 'K2: a captain cancels at the lock');
  select * into v_r from public.change_team_partner(v_team, v_p[9]);
  perform pg_temp.is(v_r.status, 'change_closed', 'K2: a captain changes partner at the lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.admin_cancel_team(v_team);
  perform pg_temp.is(v_r.status, 'registration_closed', 'K2: an admin cancels a team at the lock');
  select * into v_r from public.admin_promote_team(
    (select r.team_id from public.registrations r where r.tournament_id = v_e and r.player_id = v_p[5]));
  perform pg_temp.is(v_r.status, 'registration_closed', 'K2: an admin promotes a team at the lock');
  -- King of the Court has no schedule: an admin partner change is its replace.
  select * into v_r from public.change_team_partner(v_team, v_p[9]);
  perform pg_temp.is(v_r.status, 'changed', 'K2: an admin changes a King of the Court partner after the lock');
  -- Nobody can accept from the lock, so the change counts as accepted (Jon, 1 Dec).
  perform pg_temp.check((select r.accepted_at from public.registrations r
                          where r.team_id = v_team and r.player_id = v_p[9] and r.status = 'registered') is not null,
                        'K2: the new partner is accepted at once');

  perform pg_temp.at(v_e, 'before');
  select * into v_r from public.admin_promote_team(
    (select r.team_id from public.registrations r where r.tournament_id = v_e and r.player_id = v_p[5]));
  perform pg_temp.is(v_r.status, 'tournament_full', 'K3: promote just before the lock reaches capacity');
  select * into v_r from public.admin_cancel_team(
    (select r.team_id from public.registrations r where r.tournament_id = v_e and r.player_id = v_p[3]));
  perform pg_temp.is(v_r.status, 'cancelled', 'K3: an admin cancels a team just before the lock');
  select * into v_r from public.change_team_partner(v_team, v_p[10]);
  perform pg_temp.is(v_r.status, 'changed', 'K3: an admin changes partner just before the lock');
  perform pg_temp.check((select r.accepted_at from public.registrations r
                          where r.team_id = v_team and r.player_id = v_p[10] and r.status = 'registered') is null,
                        'K3: before the lock the new partner still accepts');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.change_team_partner(v_team, v_p[12]);
  perform pg_temp.is(v_r.status, 'changed', 'K3: a captain changes partner just before the lock');
  select * into v_r from public.cancel_my_team(v_team);
  perform pg_temp.is(v_r.status, 'cancelled', 'K3: a captain cancels just before the lock');
  set constraints all immediate;
  set constraints all deferred;
  raise notice 'K1-K3 ok: team signups, cancels and promotions close at the lock';

  -- A partner's answer to an invite, either way, is refused from the lock.
  v_e := pg_temp.event(input_max => 8, input_format => 'king_of_court', input_entry => 'team');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[1], v_p[2]);
  perform pg_temp.act(v_p[3]);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[3], v_p[4]);
  perform pg_temp.act(v_p[5]);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[5], v_p[6]);
  perform pg_temp.at(v_e, 'before');
  perform pg_temp.act(v_p[6]);
  select * into v_r from public.respond_to_team_invite(
    (select r.team_id from public.registrations r where r.tournament_id = v_e and r.player_id = v_p[6]), true);
  perform pg_temp.is(v_r.status, 'accepted', 'K5: a partner accepts just before the lock');
  perform pg_temp.act(v_p[2]);
  perform pg_temp.check(exists (select 1 from public.get_my_team_invites() i where i.tournament_id = v_e),
                        'K5: the invite is offered just before the lock');
  perform pg_temp.at(v_e, 'lock');
  perform pg_temp.check(not exists (select 1 from public.get_my_team_invites() i where i.tournament_id = v_e),
                        'K5: and not from the lock');
  select * into v_r from public.respond_to_team_invite(
    (select r.team_id from public.registrations r where r.tournament_id = v_e and r.player_id = v_p[2]), true);
  perform pg_temp.is(v_r.status, 'registration_closed', 'K5: accepting at the lock');
  perform pg_temp.act(v_p[4]);
  select * into v_r from public.respond_to_team_invite(
    (select r.team_id from public.registrations r where r.tournament_id = v_e and r.player_id = v_p[4]), false);
  perform pg_temp.is(v_r.status, 'registration_closed', 'K5: declining at the lock');
  perform pg_temp.check((select count(*) from public.registrations r
                          where r.tournament_id = v_e and r.status = 'registered') = 6,
                        'K5: every team still in');
  set constraints all immediate;
  set constraints all deferred;
  raise notice 'K5 ok: a partner can''t accept or decline from the lock';

  -- A team Americano has a schedule, so Replace covers it, not a partner change.
  v_e := pg_temp.event(input_max => 4, input_entry => 'team');
  perform pg_temp.act(v_p[1]);
  select * into v_r from public.register_team_for_tournament(v_e, v_p[1], v_p[2]);
  v_team := v_r.team_id;
  perform pg_temp.at(v_e, 'lock');
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.change_team_partner(v_team, v_p[9]);
  perform pg_temp.is(v_r.status, 'change_closed', 'K4: no admin partner change on a team Americano at the lock');
  set constraints all immediate;
  set constraints all deferred;
  raise notice 'K4 ok: a team Americano''s partners are fixed at the lock';

  -- ── No schedule before the lock ─────────────────────────────────────────
  v_e := pg_temp.event();
  perform pg_temp.at(v_e, 'before');
  begin
    insert into public.matches(tournament_id, round, court, team1_ids, team2_ids)
    values (v_e, 1, '1', array[v_p[1], v_p[2]], array[v_p[3], v_p[4]]);
    raise exception 'FAILED: M1: a match was saved before the lock';
  exception when raise_exception then
    perform pg_temp.check(sqlerrm = 'not_locked', 'M1: refused with ' || sqlerrm);
  end;
  perform pg_temp.at(v_e, 'lock');
  insert into public.matches(tournament_id, round, court, team1_ids, team2_ids)
  values (v_e, 1, '1', array[v_p[1], v_p[2]], array[v_p[3], v_p[4]]);
  update public.matches set score1 = 6, score2 = 4, completed = true where tournament_id = v_e;
  -- A save deletes then inserts: before the lock the delete is refused too,
  -- so a refused save can't leave the event with no schedule.
  perform pg_temp.at(v_e, 'before');
  begin
    delete from public.matches where tournament_id = v_e;
    raise exception 'FAILED: M1: a match was deleted before the lock';
  exception when raise_exception then
    perform pg_temp.check(sqlerrm = 'not_locked', 'M1: delete refused with ' || sqlerrm);
  end;
  perform pg_temp.check((select count(*) from public.matches where tournament_id = v_e) = 1,
                        'M1: the schedule is still there');
  delete from public.tournaments where id = v_e;
  perform pg_temp.check(not exists (select 1 from public.matches where tournament_id = v_e),
                        'M1: deleting the event still removes its matches');
  raise notice 'M1 ok: a schedule is saved from the lock, not before';

  -- ── Account deletion waits from the lock (Jon, 1 Dec) ───────────────────
  -- From the lock until the event is over, a member in it can't delete their
  -- account; before the lock they can.
  v_e := pg_temp.event();
  perform pg_temp.register(v_e, v_p[11]);
  perform pg_temp.at(v_e, 'before');
  perform pg_temp.check(not private.in_live_event(v_p[11]), 'D1: just before the lock, deletion is open');
  perform pg_temp.at(v_e, 'lock');
  perform pg_temp.check(private.in_live_event(v_p[11]), 'D1: from the lock, deletion waits');
  perform pg_temp.act(v_p[11]);
  perform pg_temp.is((select status from public.delete_my_account()), 'in_live_event',
                     'D1: delete_my_account refuses from the lock');
  perform pg_temp.act(v_admin, true);
  perform pg_temp.is((select status from public.admin_delete_account(v_p[11])), 'in_live_event',
                     'D1: admin_delete_account refuses from the lock');
  -- A morning event locks the evening before: refused before midnight too.
  -- Only checkable once the clock has passed noon, when such an event can be locked.
  if (now() at time zone 'Europe/Amsterdam')::time >= time '12:00' then
    update public.tournaments
       set date = (now() at time zone 'Europe/Amsterdam')::date + 1, time = '00:00'
     where id = v_e;
    perform pg_temp.check(private.event_locked(v_e) and private.in_live_event(v_p[11]),
                          'D1: an event dated tomorrow, already locked, holds deletion');
  end if;
  update public.tournaments set status = 'completed' where id = v_e;
  perform pg_temp.check(not private.in_live_event(v_p[11]), 'D1: once finished, deletion is open again');
  raise notice 'D1 ok: deletion waits from the lock until the event is over';

  -- ── One name for the lock ───────────────────────────────────────────────
  perform pg_temp.check(to_regprocedure('public.tournament_transfers_closed(uuid)') is null,
                        'N1: tournament_transfers_closed is gone');
  perform pg_temp.check(not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosrc like '%transfers_closed(%'),
    'N1: nothing reads the old name');
  raise notice 'N1 ok: every reader uses private.event_locked';
end $$;

rollback;
