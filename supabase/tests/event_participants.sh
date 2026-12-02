#!/usr/bin/env bash
# ============================================================================
# Who took part in an event (docs/event-system C-15).
# Builds every case in event_participants_cases.json, which the client's unit
# test reads too, as invented players, an event past its lock, registrations
# and matches, and checks private.event_participants(id).
# One transaction, rolled back.
#
#   supabase/tests/event_participants.sh
# ============================================================================
set -euo pipefail

cases_file="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/event_participants_cases.json"

docker exec -i supabase_db_padel-lobsters \
  psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -v cases="$(cat "$cases_file")" <<'SQL'
begin;

\o /dev/null
select set_config('test.participant_cases', :'cases', true);
\o

do $$
declare
  v_case jsonb;
  v_player jsonb;
  v_reg jsonb;
  v_match jsonb;
  v_event uuid;
  v_ids jsonb;
  v_name text;
  v_guest boolean;
  v_id uuid;
  v_got text[];
  v_want text[];
  v_count int := 0;
begin
  for v_case in select jsonb_array_elements(current_setting('test.participant_cases')::jsonb -> 'cases') loop
    insert into public.tournaments(name, date, time, duration, max_players)
    values ('Participants case', (now() at time zone 'Europe/Amsterdam')::date - 1, '19:00', 120, 12)
    returning id into v_event;

    v_ids := '{}'::jsonb;
    for v_player in select jsonb_array_elements(v_case -> 'players') loop
      v_name := coalesce(v_player ->> 'name', v_player #>> '{}');
      v_guest := coalesce((v_player ->> 'guest')::boolean, false);
      if v_guest then
        insert into public.players(name, status) values (v_name, 'guest') returning id into v_id;
      else
        insert into public.players(name, email, playtomic_level, gender, status, role)
        values (v_name, v_name || '.' || v_count || '@example.test', 3, 'f', 'active', 'player')
        returning id into v_id;
      end if;
      v_ids := v_ids || jsonb_build_object(v_name, v_id);
    end loop;

    for v_reg in select jsonb_array_elements(v_case -> 'registrations') loop
      insert into public.registrations(tournament_id, player_id, status, payment_status, no_show_at)
      values (v_event, (v_ids ->> (v_reg ->> 'player'))::uuid, coalesce(v_reg ->> 'status', 'registered'),
              'unpaid', case when (v_reg ->> 'noShow')::boolean then now() end);
    end loop;

    for v_match in select jsonb_array_elements(v_case -> 'matches') loop
      insert into public.matches(tournament_id, round, court, team1_ids, team2_ids, team1_level, team2_level)
      values (v_event, 1, '1',
              array(select (v_ids ->> n)::uuid from jsonb_array_elements_text(v_match -> 'team1') n),
              array(select (v_ids ->> n)::uuid from jsonb_array_elements_text(v_match -> 'team2') n),
              5, 5);
    end loop;

    select coalesce(array_agg(p.name order by p.name), '{}') into v_got
      from private.event_participants(v_event) x
      join public.players p on p.id = x.player_id;
    select coalesce(array_agg(n order by n), '{}') into v_want
      from jsonb_array_elements_text(v_case -> 'participants') n;
    if v_got is distinct from v_want then
      raise exception 'FAILED: % (got %, want %)', v_case ->> 'name', v_got, v_want;
    end if;
    v_count := v_count + 1;
  end loop;

  if v_count < 5 then
    raise exception 'FAILED: only % cases ran', v_count;
  end if;

  raise notice 'event participants: % cases ok', v_count;
end $$;

rollback;
SQL
