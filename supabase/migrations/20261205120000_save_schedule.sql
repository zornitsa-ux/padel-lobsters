-- A schedule save in one transaction (#242). saveMatches deleted the event's
-- matches and then inserted the new ones in two requests, so from the lock a
-- failed insert left the event with no schedule, scored matches included.
-- admin_save_schedule does both, and a refusal leaves the saved schedule as
-- it was.
--
-- A Mexicano is drawn a round at a time and never rewritten whole: its rounds
-- go through admin_save_mexicano_round (event-system C-13).

create function public.admin_save_schedule(input_tournament_id uuid, input_matches jsonb)
returns table(status text, saved integer)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_format text;
  v_saved integer;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'admin_save_schedule', true);
  perform public.require_admin();

  if input_tournament_id is null or jsonb_typeof(input_matches) is distinct from 'array' then
    return query select 'invalid_input'::text, 0; return;
  end if;

  select t.format into v_format from public.tournaments t where t.id = input_tournament_id for update;
  if not found then
    return query select 'not_found'::text, 0; return;
  end if;
  if v_format = 'mexicano' then
    return query select 'drawn_each_round'::text, 0; return;
  end if;
  if not private.event_locked(input_tournament_id) then
    return query select 'not_locked'::text, 0; return;
  end if;

  begin
    delete from public.matches m where m.tournament_id = input_tournament_id;

    insert into public.matches(tournament_id, round, court, team1_ids, team2_ids,
                               team1_level, team2_level, score1, score2, completed)
    select input_tournament_id,
           coalesce((x->>'round')::integer, 1),
           x->>'court',
           coalesce(array(select jsonb_array_elements_text(x->'team1_ids'))::uuid[], '{}'),
           coalesce(array(select jsonb_array_elements_text(x->'team2_ids'))::uuid[], '{}'),
           coalesce((x->>'team1_level')::numeric, 0),
           coalesce((x->>'team2_level')::numeric, 0),
           (x->>'score1')::integer,
           (x->>'score2')::integer,
           coalesce((x->>'completed')::boolean, false)
      from jsonb_array_elements(input_matches) x;
    get diagnostics v_saved = row_count;

    -- Checked here rather than at commit, so a refusal rolls back this block
    -- and returns a status.
    set constraints public.matches_one_place_per_round immediate;
    set constraints public.matches_one_place_per_round deferred;
  exception
    when raise_exception then
      if sqlerrm <> 'player_twice_in_round' then raise; end if;
      return query select 'player_twice_in_round'::text, 0; return;
    when data_exception then
      return query select 'invalid_input'::text, 0; return;
  end;

  return query select 'saved'::text, v_saved;
end;
$function$;

revoke all on function public.admin_save_schedule(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_save_schedule(uuid, jsonb) to authenticated, service_role;
