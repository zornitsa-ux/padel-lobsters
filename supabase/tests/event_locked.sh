#!/usr/bin/env bash
# ============================================================================
# When an event is locked (docs/event-system C-9).
# Inserts every case in event_locked_cases.json, which the client's unit test
# reads too, as a tournament and checks private.event_locked(id, now).
# One transaction, rolled back.
#
#   supabase/tests/event_locked.sh
# ============================================================================
set -euo pipefail

cases_file="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/event_locked_cases.json"

docker exec -i supabase_db_padel-lobsters \
  psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -v cases="$(cat "$cases_file")" <<'SQL'
begin;

\o /dev/null
select set_config('test.locked_cases', :'cases', true);
\o

do $$
declare
  v_case jsonb;
  v_id uuid;
  v_got boolean;
  v_count int := 0;
begin
  for v_case in select jsonb_array_elements(current_setting('test.locked_cases')::jsonb -> 'cases') loop
    insert into public.tournaments(name, date, time)
    values ('Locked case', (v_case ->> 'date')::date, v_case ->> 'time')
    returning id into v_id;
    v_got := private.event_locked(v_id, (v_case ->> 'now')::timestamptz);
    if v_got is distinct from (v_case ->> 'locked')::boolean then
      raise exception 'FAILED: % (got %, start %)', v_case ->> 'name', v_got, public.tournament_start_ts(v_id);
    end if;
    v_count := v_count + 1;
  end loop;

  if v_count < 15 then
    raise exception 'FAILED: only % cases ran', v_count;
  end if;

  raise notice 'event locked: % cases ok', v_count;
end $$;

rollback;
SQL
