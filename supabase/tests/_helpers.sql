-- ============================================================================
-- Helpers shared by the SQL tests. scripts/db-tests.sh runs this file before
-- each test in the same session; to run one test on its own:
--
--   cat supabase/tests/_helpers.sql supabase/tests/<test>.sql | docker exec -i \
--     supabase_db_padel-lobsters psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
--
-- pg_temp functions last for the session only, so nothing is left behind.
-- ============================================================================

-- Raises unless the check holds.
create function pg_temp.check(input_ok boolean, input_label text) returns void
language plpgsql as $$
begin
  if input_ok is distinct from true then
    raise exception 'FAILED: %', input_label;
  end if;
end $$;

-- Acts as the player for the rest of the transaction: an authenticated JWT,
-- with the admin role when asked.
create function pg_temp.act(input_player uuid, input_admin boolean default false) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', input_player, 'role', 'authenticated',
    'app_metadata', case when input_admin then json_build_object('role', 'admin') else '{}'::json end
  )::text, true);
end $$;

-- An invented player at level 3, with an email made from the name.
create function pg_temp.player(input_name text, input_role player_role default 'player',
                               input_status text default 'active') returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.players(name, email, playtomic_level, gender, status, role)
  values (input_name, lower(replace(input_name, ' ', '.')) || '@example.test', 3, 'f', input_status, input_role)
  returning id into v_id;
  return v_id;
end $$;
