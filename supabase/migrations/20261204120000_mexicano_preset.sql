-- Event system EV15: the Mexicano preset (docs/event-system CONTRACTS C-10,
-- DESIGN §9). A solo format drawn one round at a time; this step only lets it
-- be stored. The draw and its save come in EV16.

alter table public.tournaments
  drop constraint tournaments_format_check,
  add constraint tournaments_format_check
    check (format in ('lobster_matching', 'king_of_court', 'signup_only', 'mexicano')),
  add constraint tournaments_mexicano_is_individual
    check (format <> 'mexicano' or entry_mode = 'individual');

-- A preset whose matches the app records: Americano (a null format is
-- Americano, as the client's presetFor reads it) and Mexicano.
create function private.records_matches(input_format text)
returns boolean
language sql
immutable
set search_path to ''
as $$
  select input_format is null or input_format in ('lobster_matching', 'mexicano')
$$;

revoke all on function private.records_matches(text) from public, anon, authenticated;

-- admin_replace_player: Replace works on any preset that records matches.

create or replace function public.admin_replace_player(
  input_tournament_id uuid,
  input_out_player_id uuid,
  input_in_player_id uuid default null,
  input_guest_name text default null
)
returns table(status text, in_player_id uuid, replaced_matches integer, no_show boolean)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_guest_name text := nullif(regexp_replace(btrim(coalesce(input_guest_name, '')), '\s+', ' ', 'g'), '');
  v_tournament public.tournaments%rowtype;
  v_registration_id uuid;
  v_rounds integer[];
  v_in uuid := input_in_player_id;
  v_replaced integer;
  v_no_show boolean;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'admin_replace_player', true);
  perform public.require_admin();

  if input_tournament_id is null or input_out_player_id is null
     or (input_in_player_id is null) = (input_guest_name is null) then
    return query select 'invalid_input'::text, null::uuid, 0, false; return;
  end if;

  -- Orders replaces and transfers in one event. A schedule save takes no lock:
  -- matches_one_place_per_round and the replaced-count check below cover it.
  select * into v_tournament from public.tournaments t where t.id = input_tournament_id for update;
  if not found then
    return query select 'not_found'::text, null::uuid, 0, false; return;
  end if;
  if not private.records_matches(v_tournament.format) then
    return query select 'no_matches'::text, null::uuid, 0, false; return;
  end if;
  if v_tournament.status = 'completed' or exists (
    select 1 from public.rating_events e
     where e.tournament_id = input_tournament_id and e.kind = 'tournament'
  ) then
    return query select 'ratings_applied'::text, null::uuid, 0, false; return;
  end if;
  -- Before the lock, who plays changes on the registration list.
  if not private.event_locked(input_tournament_id) then
    return query select 'not_locked'::text, null::uuid, 0, false; return;
  end if;

  select r.id into v_registration_id
    from public.registrations r
   where r.tournament_id = input_tournament_id
     and r.player_id = input_out_player_id
     and r.status = 'registered'
   for update;
  if v_registration_id is null then
    return query select 'not_registered'::text, null::uuid, 0, false; return;
  end if;

  select array_agg(distinct coalesce(m.round, 1)) into v_rounds
    from public.matches m
   where m.tournament_id = input_tournament_id
     and input_out_player_id = any(coalesce(m.team1_ids, '{}') || coalesce(m.team2_ids, '{}'))
     and not private.match_scored(m.completed, m.score1, m.score2);
  if v_rounds is null then
    return query select 'not_in_unscored_match'::text, null::uuid, 0, false; return;
  end if;

  if v_in is not null then
    if not exists (
      select 1 from public.players p
       where p.id = v_in and coalesce(p.status, 'active') = 'active'
    ) then
      return query select 'invalid_member'::text, null::uuid, 0, false; return;
    end if;
    -- A member sub is rated, so needs a level, as every spot and transfer does.
    if private.needs_levelling(v_in) then
      return query select 'member_needs_level'::text, null::uuid, 0, false; return;
    end if;
    if exists (
      select 1 from public.matches m
       where m.tournament_id = input_tournament_id
         and coalesce(m.round, 1) = any(v_rounds)
         and v_in = any(coalesce(m.team1_ids, '{}') || coalesce(m.team2_ids, '{}'))
    ) then
      return query select 'already_in_round'::text, null::uuid, 0, false; return;
    end if;
  else
    if v_guest_name is null or length(v_guest_name) > 100 or private.is_reserved_name(v_guest_name) then
      return query select 'invalid_name'::text, null::uuid, 0, false; return;
    end if;
    insert into public.players (name, status) values (v_guest_name, 'guest')
    returning id into v_in;
  end if;

  -- The sub's team level is unknown here, so it's cleared rather than left
  -- naming the player out's level; the schedule then shows no average for it.
  update public.matches m
     set team1_ids = array_replace(m.team1_ids, input_out_player_id, v_in),
         team2_ids = array_replace(m.team2_ids, input_out_player_id, v_in),
         team1_level = case when input_out_player_id = any(coalesce(m.team1_ids, '{}')) then null else m.team1_level end,
         team2_level = case when input_out_player_id = any(coalesce(m.team2_ids, '{}')) then null else m.team2_level end
   where m.tournament_id = input_tournament_id
     and input_out_player_id = any(coalesce(m.team1_ids, '{}') || coalesce(m.team2_ids, '{}'))
     and not private.match_scored(m.completed, m.score1, m.score2);
  get diagnostics v_replaced = row_count;
  -- The schedule was redrawn since the checks: undo the guest, change nothing.
  if v_replaced = 0 then
    raise exception 'schedule_changed' using errcode = 'P0001';
  end if;

  v_no_show := not exists (
    select 1 from public.matches m
     where m.tournament_id = input_tournament_id
       and input_out_player_id = any(coalesce(m.team1_ids, '{}') || coalesce(m.team2_ids, '{}'))
  );
  if v_no_show then
    update public.registrations r
       set no_show_at = coalesce(r.no_show_at, now())
     where r.id = v_registration_id;
  end if;

  return query select 'replaced'::text, v_in, v_replaced, v_no_show;
end
$function$;

-- change_team_partner: after the lock, admins keep partner changes only where
-- the preset records no matches; elsewhere Replace is the way (EV-D11).
CREATE OR REPLACE FUNCTION public.change_team_partner(input_team_id uuid, input_partner_id uuid DEFAULT NULL::uuid, input_new_partner jsonb DEFAULT NULL::jsonb, input_partner_consent boolean DEFAULT false)
 RETURNS TABLE(status text, partner_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_lock record;
  v_partner record;
  v_admin boolean := private.caller_is_admin();
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'change_team_partner', true);

  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select * into v_lock from private.lock_team(input_team_id);
  if v_lock.team is null then
    return query select 'not_found'::text, null::uuid; return;
  end if;
  if (v_lock.team).captain_id is distinct from auth.uid() then
    perform public.require_admin();
  end if;
  if (v_lock.partner).id is null then
    return query select 'team_cancelled'::text, null::uuid; return;
  end if;
  if (v_lock.tournament).status = 'completed' then
    return query select 'tournament_completed'::text, null::uuid; return;
  end if;
  if not v_admin and (v_lock.partner).accepted_at is not null
     and not public.is_deleted_player((v_lock.partner).player_id) then
    return query select 'partner_accepted'::text, null::uuid; return;
  end if;
  -- Admins keep partner changes after the lock only where the preset records
  -- no matches (King of the Court): there it is the replace (EV-D12). Where
  -- a schedule says who plays, Replace is (EV-D11).
  if private.event_locked((v_lock.tournament).id)
     and (not v_admin or private.records_matches((v_lock.tournament).format)) then
    return query select 'change_closed'::text, null::uuid; return;
  end if;
  if input_partner_id = (v_lock.partner).player_id then
    return query select 'same_partner'::text, null::uuid; return;
  end if;

  select * into v_partner from private.resolve_team_partner(
    (v_lock.tournament).id, (v_lock.team).captain_id, input_partner_id, input_new_partner, input_partner_consent);
  if v_partner.status <> 'ok' then
    return query select v_partner.status, null::uuid; return;
  end if;

  update public.registrations r set status = 'cancelled' where r.id = (v_lock.partner).id;
  insert into public.registrations(tournament_id, player_id, status, payment_status, payment_method, team_id, accepted_at)
  -- From the lock nobody can accept (EV-D12), so an admin's change there
  -- counts as accepted (Jon, 1 Dec). Before it, the new partner accepts.
  values ((v_lock.tournament).id, v_partner.player_id, (v_lock.partner).status, 'covered', '', input_team_id,
          case when private.event_locked((v_lock.tournament).id) then now() end);

  return query select 'changed'::text, v_partner.player_id;
end
$function$;
