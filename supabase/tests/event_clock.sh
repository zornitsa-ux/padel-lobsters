#!/usr/bin/env bash
# ============================================================================
# The event clock's shared cases (docs/event-system C-4, C-9): when an event
# is finished (event_finished_cases.json, private.event_finished) and when it
# is locked (event_locked_cases.json, private.event_locked). The client's unit
# test reads the same files. Each case is inserted as a tournament and checked
# at its `now`. One transaction, rolled back.
#
#   supabase/tests/event_clock.sh
# ============================================================================
set -euo pipefail

dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

docker exec -i supabase_db_padel-lobsters \
  psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
  -v finished="$(cat "$dir/event_finished_cases.json")" \
  -v locked="$(cat "$dir/event_locked_cases.json")" <<'SQL'
begin;

\o /dev/null
select set_config('test.finished_cases', :'finished', true);
select set_config('test.locked_cases', :'locked', true);
\o

-- Runs one rule's cases; input_rule is 'finished' or 'locked', which is also
-- the key each case's answer is under.
create function pg_temp.run_cases(input_rule text, input_min integer) returns void
language plpgsql as $$
declare
  v_case jsonb;
  v_id uuid;
  v_got boolean;
  v_count int := 0;
begin
  for v_case in
    select jsonb_array_elements(current_setting('test.' || input_rule || '_cases')::jsonb -> 'cases')
  loop
    insert into public.tournaments(name, date, time, duration, status)
    values ('Clock case', (v_case ->> 'date')::date, v_case ->> 'time',
            case when v_case ? 'duration' then (v_case ->> 'duration')::int else 90 end,
            coalesce(v_case ->> 'status', 'upcoming'))
    returning id into v_id;
    v_got := case input_rule
      when 'finished' then private.event_finished(v_id, (v_case ->> 'now')::timestamptz)
      else private.event_locked(v_id, (v_case ->> 'now')::timestamptz)
    end;
    if v_got is distinct from (v_case ->> input_rule)::boolean then
      raise exception 'FAILED: % %: got %, start %, end %', input_rule, v_case ->> 'name', v_got,
        public.tournament_start_ts(v_id), public.tournament_end_ts(v_id);
    end if;
    v_count := v_count + 1;
  end loop;

  if v_count < input_min then
    raise exception 'FAILED: only % % cases ran', v_count, input_rule;
  end if;
  raise notice 'event %: % cases ok', input_rule, v_count;
end $$;

do $$
begin
  perform pg_temp.run_cases('finished', 20);
  perform pg_temp.run_cases('locked', 15);
  if private.event_finished(gen_random_uuid()) is not null then
    raise exception 'FAILED: an unknown event should give null';
  end if;
end $$;

rollback;
SQL
