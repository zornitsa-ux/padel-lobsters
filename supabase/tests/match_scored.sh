#!/usr/bin/env bash
# ============================================================================
# When a match holds a result (docs/event-system C-8).
# Runs every case in match_scored_cases.json, which the client's unit test
# reads too, through private.match_scored(completed, score1, score2).
#
#   supabase/tests/match_scored.sh
# ============================================================================
set -euo pipefail

cases_file="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/match_scored_cases.json"

docker exec -i supabase_db_padel-lobsters \
  psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -v cases="$(cat "$cases_file")" <<'SQL'
begin;

\o /dev/null
select set_config('test.scored_cases', :'cases', true);
\o

do $$
declare
  v_case jsonb;
  v_got boolean;
  v_count int := 0;
begin
  for v_case in select jsonb_array_elements(current_setting('test.scored_cases')::jsonb -> 'cases') loop
    v_got := private.match_scored(
      (v_case ->> 'completed')::boolean,
      (v_case ->> 'score1')::integer,
      (v_case ->> 'score2')::integer
    );
    if v_got is distinct from (v_case ->> 'holdsResult')::boolean then
      raise exception 'FAILED: % (got %)', v_case ->> 'name', v_got;
    end if;
    v_count := v_count + 1;
  end loop;

  if v_count < 10 then
    raise exception 'FAILED: only % cases ran', v_count;
  end if;

  raise notice 'match scored: % cases ok', v_count;
end $$;

rollback;
SQL
