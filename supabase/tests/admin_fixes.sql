-- ============================================================================
-- Admin email edits (#265) and "transfer immediately" over a pending offer
-- (#193), 20261210120000.
--
-- Invented players only. One transaction, rolled back.
--
--   cat supabase/tests/_helpers.sql supabase/tests/admin_fixes.sql | docker exec -i \
--     supabase_db_padel-lobsters psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
-- ============================================================================

begin;

set local client_min_messages = notice;

create function pg_temp.raises(input_sql text, input_message text) returns boolean
language plpgsql as $$
begin
  execute input_sql;
  return false;
exception when others then
  if sqlerrm <> input_message then
    raise exception 'expected %, got %', input_message, sqlerrm;
  end if;
  return true;
end $$;

create function pg_temp.email_of(input_player uuid) returns text
language sql as $$ select email from public.players where id = input_player $$;

do $$
declare
  v_admin uuid := pg_temp.player('Ada Fixtest', 'admin');
  v_p uuid[] := array[]::uuid[];
  v_e uuid;
  v_offer uuid;
  v_r record;
  i int;
begin
  for i in 1..6 loop
    v_p := v_p || pg_temp.player('Fix Player' || i);
  end loop;
  perform pg_temp.act(v_admin, true);

  -- ── E: admin_update_player emails (#265) ────────────────────────────────
  perform pg_temp.check(pg_temp.raises(
    format('select public.admin_update_player(%L, ''{"email": "not-an-email"}'')', v_p[1]),
    'invalid email'), 'E1: a malformed email is refused');
  perform pg_temp.check(pg_temp.email_of(v_p[1]) = 'fix.player1@example.test',
    'E1: the old email is kept');

  perform public.admin_update_player(v_p[1], '{"email": "  New.Address@Example.TEST "}');
  perform pg_temp.check(pg_temp.email_of(v_p[1]) = 'new.address@example.test',
    'E2: an edited email is trimmed and lowercased');

  perform public.admin_update_player(v_p[1], '{"email": "", "phone": "0600000000"}');
  perform pg_temp.check(pg_temp.email_of(v_p[1]) = 'new.address@example.test',
    'E3: a blank email without email_cleared keeps the email');

  perform public.admin_update_player(v_p[1], '{"email": "", "email_cleared": true}');
  perform pg_temp.check(pg_temp.email_of(v_p[1]) is null, 'E4: email_cleared still clears it');
  raise notice 'E ok: admin email edits are checked and lowercased';

  -- ── T: transfer immediately over a pending offer (#193) ─────────────────
  insert into public.tournaments(name, date, time, duration, max_players)
  values ('Fix test', (now() at time zone 'Europe/Amsterdam')::date + 10, '19:00', 90, 8)
  returning id into v_e;
  insert into public.registrations(tournament_id, player_id, status, payment_status)
  values (v_e, v_p[2], 'registered', 'unpaid'), (v_e, v_p[3], 'registered', 'unpaid');

  perform pg_temp.act(v_p[2]);
  select * into v_r from public.create_transfer(v_p[4], v_e);
  perform pg_temp.check(v_r.status = 'ok', 'T1: the player offers their spot');
  v_offer := v_r.transfer_id;

  -- Refused (the recipient already has a spot): the offer stands.
  perform pg_temp.act(v_admin, true);
  select * into v_r from public.admin_transfer_registration(v_e, v_p[2], v_p[3]);
  perform pg_temp.check(v_r.status = 'to_already_registered', 'T2: refused, got ' || v_r.status);
  perform pg_temp.check((select status from public.registration_transfers where id = v_offer) = 'pending',
    'T2: the pending offer stands after a refusal');
  perform pg_temp.check((select count(*) from public.registration_transfers where tournament_id = v_e) = 1,
    'T2: no other row left behind');

  select * into v_r from public.admin_transfer_registration(v_e, v_p[2], v_p[5]);
  perform pg_temp.check(v_r.status = 'accepted', 'T3: transfer immediately, got ' || v_r.status);
  perform pg_temp.check((select status = 'cancelled' and closed_reason = 'admin_transfer'
                           from public.registration_transfers where id = v_offer),
    'T3: the pending offer is cancelled');
  perform pg_temp.check(exists (select 1 from public.registrations
                                 where tournament_id = v_e and player_id = v_p[5] and status = 'registered')
                        and not exists (select 1 from public.registrations
                                 where tournament_id = v_e and player_id = v_p[2] and status = 'registered')
                        and not exists (select 1 from public.registrations
                                 where tournament_id = v_e and player_id = v_p[4]),
    'T3: the spot moved to the admin''s pick, not the offer''s recipient');
  raise notice 'T ok: transfer immediately cancels the sender''s pending offer';
end $$;

rollback;
