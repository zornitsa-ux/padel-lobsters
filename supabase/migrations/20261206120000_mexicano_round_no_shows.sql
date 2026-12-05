-- Event system, step 3b scan G2 (docs/event-system EV-D24, C-8, C-13, DESIGN §9).
-- Saving round 1 of a Mexicano marks every registered player left out of its
-- list as a no-show, as Replace does: they're then out of the standings and
-- out of who took part (C-15), unless they play a later round. Round 1 only.
-- The rest of the function is as 20261205130000_mexicano_round.

create or replace function public.admin_save_mexicano_round(input_tournament_id uuid, input_draw jsonb)
returns table(status text, round integer)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_tournament public.tournaments%rowtype;
  v_round integer;
  v_seed bigint;
  v_in uuid[];
  v_on_court uuid[];
  v_courts jsonb;
  v_sitters uuid[];
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'admin_save_mexicano_round', true);
  perform public.require_admin();

  select * into v_tournament from public.tournaments t where t.id = input_tournament_id for update;
  if not found then
    return query select 'not_found'::text, null::integer; return;
  end if;
  if v_tournament.format is distinct from 'mexicano' then
    return query select 'not_mexicano'::text, null::integer; return;
  end if;
  if not private.event_locked(input_tournament_id) then
    return query select 'not_locked'::text, null::integer; return;
  end if;

  begin
    v_round := (input_draw->>'round')::integer;
    v_seed := coalesce((input_draw->>'seed')::bigint, 0);
    v_in := array(select jsonb_array_elements_text(input_draw->'inPlayerIds'))::uuid[];
    v_courts := input_draw->'courts';
    v_on_court := array(
      select p::uuid
        from jsonb_array_elements(v_courts) c,
             jsonb_array_elements_text(coalesce(c->'team1', '[]') || coalesce(c->'team2', '[]')) p
    );
  exception when data_exception then
    return query select 'invalid_draw'::text, null::integer; return;
  end;

  if v_round is distinct from (
    select coalesce(max(m.round), 0) + 1 from public.matches m where m.tournament_id = input_tournament_id
  ) then
    return query select 'wrong_round'::text, null::integer; return;
  end if;

  if exists (
    select 1 from public.matches m
     where m.tournament_id = input_tournament_id
       and m.round = v_round - 1
       and not private.match_scored(m.completed, m.score1, m.score2)
  ) then
    return query select 'round_unscored'::text, null::integer; return;
  end if;

  if jsonb_typeof(v_courts) is distinct from 'array'
     or jsonb_array_length(v_courts) = 0
     -- Each court: a name, and two sides of two.
     or exists (
       select 1 from jsonb_array_elements(v_courts) c
        where coalesce(btrim(c->>'court'), '') = ''
           or jsonb_typeof(c->'team1') is distinct from 'array'
           or jsonb_typeof(c->'team2') is distinct from 'array'
           or jsonb_array_length(c->'team1') <> 2
           or jsonb_array_length(c->'team2') <> 2
     )
     -- Each court once.
     or jsonb_array_length(v_courts) <> (select count(distinct c->>'court') from jsonb_array_elements(v_courts) c)
     -- Nobody twice, on court or in the list.
     or cardinality(v_on_court) <> (select count(distinct x) from unnest(v_on_court) x)
     or cardinality(v_in) <> (select count(distinct x) from unnest(v_in) x)
     -- Everyone on court is in.
     or not (v_on_court <@ v_in)
     -- Everyone in is registered or already in the event's matches.
     or exists (
       select 1 from unnest(v_in) p
        where not exists (
                select 1 from public.registrations r
                 where r.tournament_id = input_tournament_id and r.player_id = p and r.status = 'registered')
          and not exists (
                select 1 from public.matches m
                 where m.tournament_id = input_tournament_id
                   and p = any(coalesce(m.team1_ids, '{}') || coalesce(m.team2_ids, '{}')))
     )
  then
    return query select 'invalid_draw'::text, null::integer; return;
  end if;

  -- Who sat is worked out here, so a swap with a sitter can't leave it wrong.
  v_sitters := array(select p from unnest(v_in) with ordinality u(p, i) where p <> all(v_on_court) order by i);

  insert into public.matches(tournament_id, round, court, team1_ids, team2_ids, completed)
  select input_tournament_id,
         v_round,
         c->>'court',
         array(select jsonb_array_elements_text(c->'team1'))::uuid[],
         array(select jsonb_array_elements_text(c->'team2'))::uuid[],
         false
    from jsonb_array_elements(v_courts) c;

  insert into public.schedule_runs(tournament_id, config, seed, report)
  values (
    input_tournament_id,
    jsonb_build_object('format', 'mexicano', 'round', v_round),
    v_seed,
    jsonb_build_object(
      'round', v_round,
      'seed', v_seed,
      'inPlayerIds', to_jsonb(v_in),
      'sitters', to_jsonb(v_sitters),
      'courts', v_courts
    )
  );

  -- Round 1 is drawn at the start: a registered player left out of it didn't
  -- come (EV-D24). Later rounds leave out someone who has played, so they don't.
  if v_round = 1 then
    update public.registrations r
       set no_show_at = now()
     where r.tournament_id = input_tournament_id
       and r.status = 'registered'
       and r.no_show_at is null
       and r.player_id <> all(v_in);
  end if;

  return query select 'saved'::text, v_round;
end;
$function$;

revoke all on function public.admin_save_mexicano_round(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_save_mexicano_round(uuid, jsonb) to authenticated, service_role;
