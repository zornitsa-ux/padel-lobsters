-- ============================================================================
-- The signup-only preset (20261130120000, docs/event-system/ PLAN EV9).
--
-- Invented players only. One transaction, rolled back.
--
--   docker exec -i supabase_db_padel-lobsters \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
--     < supabase/tests/signup_only.sql
-- ============================================================================

begin;

set local client_min_messages = notice;

create function pg_temp.act(input_player uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', input_player, 'role', 'authenticated', 'app_metadata', '{}'::json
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

create function pg_temp.check(input_ok boolean, input_label text) returns void
language plpgsql as $$
begin
  if input_ok is distinct from true then
    raise exception 'FAILED: %', input_label;
  end if;
end $$;

do $$
declare
  v_event uuid;
  v_first uuid := pg_temp.player('Signup Only First');
  v_second uuid := pg_temp.player('Signup Only Second');
  v_r record;
begin
  -- S1: a solo signup-only event saves.
  insert into public.tournaments(name, date, time, duration, max_players, entry_mode, format)
  values ('Signup only test', (now() at time zone 'Europe/Amsterdam')::date + 7, '19:00', 90, 1,
          'individual', 'signup_only')
  returning id into v_event;

  -- S2: a player signs up, and the next one waits, as for an Americano.
  perform pg_temp.act(v_first);
  select * into v_r from public.register_for_tournament(v_event, v_first);
  perform pg_temp.check(v_r.status = 'registered', 'S2: first player registers, got ' || v_r.status);
  perform pg_temp.act(v_second);
  select * into v_r from public.register_for_tournament(v_event, v_second);
  perform pg_temp.check(v_r.status = 'waitlist', 'S2: second player waits, got ' || v_r.status);

  -- S3: a signup-only event can't take team entry.
  begin
    insert into public.tournaments(name, date, max_players, entry_mode, format)
    values ('Signup only team test', (now() at time zone 'Europe/Amsterdam')::date + 7, 16,
            'team', 'signup_only');
    raise exception 'FAILED: S3: a team signup-only event should be refused';
  exception when check_violation then
    perform pg_temp.check(sqlerrm like '%tournaments_signup_only_is_individual%', 'S3: refused by ' || sqlerrm);
  end;

  -- S4: a format outside the presets is still refused.
  begin
    insert into public.tournaments(name, date, max_players, format)
    values ('Unknown format test', (now() at time zone 'Europe/Amsterdam')::date + 7, 16, 'mexicano');
    raise exception 'FAILED: S4: an unknown format should be refused';
  exception when check_violation then
    perform pg_temp.check(sqlerrm like '%tournaments_format_check%', 'S4: refused by ' || sqlerrm);
  end;

  raise notice 'signup_only: all cases passed';
end $$;

rollback;
