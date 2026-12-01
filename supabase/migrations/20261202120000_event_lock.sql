-- ============================================================================
-- Event system EV12: the lock (docs/event-system DESIGN Principles, CONTRACTS
-- C-9, EV-D12).
--
-- Until the lock (12 hours before the start) the registration list is in
-- charge; from it, the schedule. Every edit to the list (signups, the
-- waitlist, transfers, cancels, promotions) closes at the lock, for players
-- and admins alike, and no schedule is saved before it. Payments stay open
-- (Principle 6). One name for the line: private.event_locked, from EV11.
-- ============================================================================

-- ── 1. Transfers and team changes: same line, one name ────────────────────

CREATE OR REPLACE FUNCTION public.create_transfer(input_to_player_id uuid, input_tournament_id uuid, input_from_player_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(transfer_id uuid, status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_caller_id uuid;
  v_from_player_id uuid;
  v_target_status text;
  v_existing_pending uuid;
  v_new_id uuid;
begin
  set local statement_timeout = '30s';
  v_caller_id := auth.uid();
  if v_caller_id is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  v_from_player_id := coalesce(input_from_player_id, v_caller_id);

  -- Acting on someone else's registration requires admin. This is the
  -- server-side gate; the client is never trusted to decide it may transfer
  -- another player's spot just because it asked to.
  if v_from_player_id is distinct from v_caller_id then
    perform public.require_admin();
  end if;

  if input_to_player_id is null or input_to_player_id = v_from_player_id then
    return query select null::uuid, 'invalid_target'::text; return;
  end if;
  if not exists (
    select 1 from public.players p
     where p.id = input_to_player_id and coalesce(p.status, 'active') = 'active'
  ) then
    return query select null::uuid, 'invalid_target'::text; return;
  end if;
  if not exists (
    select 1 from public.registrations r
     where r.tournament_id = input_tournament_id
       and r.player_id = v_from_player_id
       and r.status = 'registered'
  ) then
    return query select null::uuid, 'not_registered'::text; return;
  end if;
  -- D-015: a team spot moves only once both players have accepted, and only to
  -- someone who isn't already in the event (a waitlisted player is on a team).
  if exists (
    select 1 from public.tournaments t where t.id = input_tournament_id and t.entry_mode = 'team'
  ) then
    if private.team_spot_transferable(input_tournament_id, v_from_player_id) is not true then
      return query select null::uuid, 'team_not_confirmed'::text; return;
    end if;
    if exists (
      select 1 from public.registrations r
       where r.tournament_id = input_tournament_id
         and r.player_id = input_to_player_id
         and r.status in ('registered', 'waitlist')
    ) then
      return query select null::uuid, 'target_already_registered'::text; return;
    end if;
  end if;
  select r.status into v_target_status
    from public.registrations r
   where r.tournament_id = input_tournament_id
     and r.player_id = input_to_player_id
     and r.status = 'registered'
   limit 1;
  if v_target_status = 'registered' then
    return query select null::uuid, 'target_already_registered'::text; return;
  end if;
  if private.event_locked(input_tournament_id) then
    return query select null::uuid, 'transfers_closed'::text; return;
  end if;
  select rt.id into v_existing_pending
    from public.registration_transfers rt
   where rt.tournament_id = input_tournament_id
     and rt.from_player_id = v_from_player_id
     and rt.status = 'pending'
   limit 1;
  if v_existing_pending is not null then
    return query select v_existing_pending, 'already_pending'::text; return;
  end if;
  insert into public.registration_transfers (tournament_id, from_player_id, to_player_id)
  values (input_tournament_id, v_from_player_id, input_to_player_id)
  returning id into v_new_id;
  return query select v_new_id, 'ok'::text;
end
$function$;

CREATE OR REPLACE FUNCTION public.respond_to_transfer(input_transfer_id uuid, input_accept boolean)
 RETURNS TABLE(status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_to_player_id uuid;
  v_xfer public.registration_transfers%rowtype;
  v_result text;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'respond_to_transfer', true);
  v_to_player_id := auth.uid();
  if v_to_player_id is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select * into v_xfer from public.registration_transfers where id = input_transfer_id for update;
  if not found then return query select 'not_found'::text; return; end if;
  if v_xfer.to_player_id <> v_to_player_id then return query select 'forbidden'::text; return; end if;
  if v_xfer.status <> 'pending' then return query select 'not_pending'::text; return; end if;
  -- From the lock only admins change anything, so a decline is refused too
  -- (Jon, 1 Dec: EV-D12).
  if private.event_locked(v_xfer.tournament_id) then
    update public.registration_transfers
       set status = 'auto_closed', closed_reason = 'transfers_closed', closed_at = now()
     where id = v_xfer.id;
    return query select 'transfers_closed'::text; return;
  end if;

  if input_accept is not true then
    update public.registration_transfers set status = 'declined', responded_at = now() where id = v_xfer.id;

    -- Qualified columns: bare `status` is ambiguous with the output column (42702).
    update public.registrations r
       set status = 'cancelled'
     where r.tournament_id = v_xfer.tournament_id
       and r.player_id = v_to_player_id
       and r.status = 'waitlist'
       and r.team_id is null;

    return query select 'declined'::text; return;
  end if;


  v_result := public.apply_registration_transfer(v_xfer.id);
  if v_result <> 'accepted' then
    if v_result in ('to_already_registered', 'from_not_registered') then
      update public.registration_transfers
         set status = 'auto_closed', closed_reason = v_result, closed_at = now()
       where id = v_xfer.id;
    end if;
    return query select v_result; return;
  end if;

  update public.registration_transfers set status = 'accepted', responded_at = now() where id = v_xfer.id;
  return query select 'accepted'::text;
end
$function$;

CREATE OR REPLACE FUNCTION public.admin_force_accept_transfer(input_transfer_id uuid)
 RETURNS TABLE(status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_xfer public.registration_transfers%rowtype;
  v_result text;
  v_err text;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'admin_force_accept_transfer', true);
  perform public.require_admin();
  select * into v_xfer from public.registration_transfers where id = input_transfer_id for update;
  if not found then return query select 'not_found'::text; return; end if;
  if v_xfer.status <> 'pending' then return query select 'not_pending'::text; return; end if;

  if private.event_locked(v_xfer.tournament_id) then
    update public.registration_transfers
       set status = 'auto_closed', closed_reason = 'transfers_closed', closed_at = now()
     where id = v_xfer.id;
    return query select 'transfers_closed'::text; return;
  end if;

  -- The levelling gate (C-6) raises for a recipient with no level; the offer
  -- stays pending so they can level and accept it themselves.
  begin
    v_result := public.apply_registration_transfer(v_xfer.id);
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_err = message_text;
    if v_err <> 'needs_level' then raise; end if;
    return query select 'recipient_needs_level'::text; return;
  end;
  if v_result <> 'accepted' then
    if v_result in ('to_already_registered', 'from_not_registered') then
      update public.registration_transfers
         set status = 'auto_closed', closed_reason = v_result, closed_at = now()
       where id = v_xfer.id;
    end if;
    return query select v_result; return;
  end if;

  update public.registration_transfers
     set status = 'accepted', responded_at = now(), closed_reason = 'admin_force_accept', closed_at = now()
   where id = v_xfer.id;
  return query select 'accepted'::text;
end
$function$;

CREATE OR REPLACE FUNCTION public.cancel_my_team(input_team_id uuid)
 RETURNS TABLE(status text, promoted_team_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_lock record;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'cancel_my_team', true);

  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select * into v_lock from private.lock_team(input_team_id);
  if v_lock.team is null or (v_lock.team).captain_id is distinct from auth.uid() then
    return query select 'not_found'::text, null::uuid; return;
  end if;
  if (v_lock.partner).id is null then
    return query select 'team_cancelled'::text, null::uuid; return;
  end if;
  if (v_lock.tournament).status = 'completed' then
    return query select 'tournament_completed'::text, null::uuid; return;
  end if;
  if (v_lock.partner).accepted_at is not null then
    return query select 'partner_accepted'::text, null::uuid; return;
  end if;
  if private.event_locked((v_lock.tournament).id) then
    return query select 'cancel_closed'::text, null::uuid; return;
  end if;

  return query select 'cancelled'::text, private.cancel_team_rows(input_team_id, 'captain_cancelled');
end
$function$;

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
     and (not v_admin or coalesce((v_lock.tournament).format, 'lobster_matching') = 'lobster_matching') then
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

drop function public.tournament_transfers_closed(uuid);

-- ── 2. Signups and the waitlist close at the lock ─────────────────────────

CREATE OR REPLACE FUNCTION public.register_for_tournament(input_tournament_id uuid, input_player_id uuid)
 RETURNS TABLE(status text, registration_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_max integer;
  v_entry_mode text;
  v_count integer;
  v_existing public.registrations%rowtype;
  v_status text;
  v_id uuid;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'register_for_tournament', true);

  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if input_player_id is distinct from auth.uid() then
    perform public.require_admin();
  end if;

  select t.max_players, t.entry_mode into v_max, v_entry_mode
    from public.tournaments t where t.id = input_tournament_id
   for update;
  if not found then
    return query select 'not_found'::text, null::uuid; return;
  end if;
  if v_entry_mode = 'team' then
    return query select 'team_event'::text, null::uuid; return;
  end if;

  -- An active row already exists: report it rather than tripping
  -- registrations_tournament_player_active_uniq. A double-tap lands here.
  select * into v_existing
    from public.registrations r
   where r.tournament_id = input_tournament_id
     and r.player_id = input_player_id
     and r.status in ('registered', 'waitlist')
   limit 1;
  if found then
    return query select ('already_' || v_existing.status)::text, v_existing.id; return;
  end if;
  -- After the already_ check, so a retry from someone who is in says so.
  -- Finished covers an event completed ahead of its lock.
  if private.event_locked(input_tournament_id) or private.event_finished(input_tournament_id) then
    return query select 'registration_closed'::text, null::uuid; return;
  end if;
  if private.needs_levelling(input_player_id) then
    return query
      select (case when input_player_id = auth.uid() then 'needs_level' else 'player_needs_level' end)::text,
             null::uuid;
    return;
  end if;

  select count(*) into v_count
    from public.registrations r
   where r.tournament_id = input_tournament_id
     and r.status = 'registered';

  v_status := case when v_count < v_max then 'registered' else 'waitlist' end;

  -- A new row rather than reviving a cancelled one: the cancellation stays in
  -- the record, and registration_status_events shows both.
  insert into public.registrations (tournament_id, player_id, status, payment_status, payment_method)
  values (input_tournament_id, input_player_id, v_status, 'unpaid', '')
  returning id into v_id;

  return query select v_status, v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.register_team_for_tournament(input_tournament_id uuid, input_captain_id uuid, input_partner_id uuid DEFAULT NULL::uuid, input_new_partner jsonb DEFAULT NULL::jsonb, input_partner_consent boolean DEFAULT false)
 RETURNS TABLE(status text, team_id uuid, partner_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_t public.tournaments%rowtype;
  v_existing public.registrations%rowtype;
  v_partner record;
  v_count integer;
  v_status text;
  v_team_id uuid;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'register_team_for_tournament', true);

  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if input_captain_id is distinct from auth.uid() then
    perform public.require_admin();
  end if;

  select * into v_t from public.tournaments t where t.id = input_tournament_id for update;
  if not found then
    return query select 'not_found'::text, null::uuid, null::uuid; return;
  end if;
  if v_t.entry_mode <> 'team' then
    return query select 'not_team_event'::text, null::uuid, null::uuid; return;
  end if;
  if v_t.status = 'completed' then
    return query select 'tournament_completed'::text, null::uuid, null::uuid; return;
  end if;
  if not exists (
    select 1 from public.players p where p.id = input_captain_id and p.status = 'active'
  ) then
    return query select 'captain_not_active'::text, null::uuid, null::uuid; return;
  end if;

  -- A double tap lands here: report the team rather than tripping the
  -- active-row unique index.
  select * into v_existing
    from public.registrations r
   where r.tournament_id = input_tournament_id
     and r.player_id = input_captain_id
     and r.status in ('registered', 'waitlist')
   limit 1;
  if found then
    return query
      select ('already_' || v_existing.status)::text, v_existing.team_id,
             (select r.player_id from public.registrations r
               where r.team_id = v_existing.team_id
                 and r.player_id <> input_captain_id
                 and r.status in ('registered', 'waitlist')
               limit 1);
    return;
  end if;
  -- After the already_ check, so a retry from someone who is in says so.
  if private.event_locked(input_tournament_id) then
    return query select 'registration_closed'::text, null::uuid, null::uuid; return;
  end if;
  -- Before resolve_team_partner, which can create the partner's player row.
  if private.needs_levelling(input_captain_id) then
    return query
      select (case when input_captain_id = auth.uid() then 'needs_level' else 'captain_needs_level' end)::text,
             null::uuid, null::uuid;
    return;
  end if;

  select * into v_partner from private.resolve_team_partner(
    input_tournament_id, input_captain_id, input_partner_id, input_new_partner, input_partner_consent);
  if v_partner.status <> 'ok' then
    return query select v_partner.status, null::uuid, null::uuid; return;
  end if;

  select count(*) into v_count
    from public.registrations r
   where r.tournament_id = input_tournament_id and r.status = 'registered';
  v_status := case when v_count + 2 <= v_t.max_players then 'registered' else 'waitlist' end;

  insert into public.event_teams(tournament_id, captain_id, created_by)
  values (input_tournament_id, input_captain_id, auth.uid())
  returning id into v_team_id;

  insert into public.registrations(tournament_id, player_id, status, payment_status, payment_method, team_id, accepted_at)
  values (input_tournament_id, input_captain_id, v_status, 'unpaid', '', v_team_id, now()),
         (input_tournament_id, v_partner.player_id, v_status, 'covered', '', v_team_id, null);

  return query select v_status, v_team_id, v_partner.player_id;
end
$function$;

-- ── 3. Cancels, promotions and admin transfers close at the lock ──────────

CREATE OR REPLACE FUNCTION public.cancel_registration(input_registration_id uuid)
 RETURNS TABLE(status text, promoted_registration_id uuid, promoted_player_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_tournament_id uuid;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'cancel_registration', true);
  perform public.require_admin();
  -- Account deletion cancels through cancel_registration_row directly; it
  -- waits from the lock itself (in_live_event, section 6).
  select r.tournament_id into v_tournament_id
    from public.registrations r where r.id = input_registration_id;
  if found and private.event_locked(v_tournament_id) then
    return query select 'registration_closed'::text, null::uuid, null::uuid; return;
  end if;
  return query select * from private.cancel_registration_row(input_registration_id);
end
$function$;

CREATE OR REPLACE FUNCTION public.promote_waitlist_registration(input_registration_id uuid)
 RETURNS TABLE(status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_reg public.registrations%rowtype;
  v_max integer;
  v_count integer;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'promote_waitlist_registration', true);
  perform public.require_admin();

  select * into v_reg from public.registrations r where r.id = input_registration_id;
  if not found then
    return query select 'not_found'::text; return;
  end if;
  if v_reg.team_id is not null then
    return query select 'use_promote_team'::text; return;
  end if;
  if private.event_locked(v_reg.tournament_id) then
    return query select 'registration_closed'::text; return;
  end if;
  if v_reg.status = 'registered' then
    return query select 'already_registered'::text; return;
  end if;
  if v_reg.status <> 'waitlist' then
    return query select 'not_waitlisted'::text; return;
  end if;

  select t.max_players into v_max
    from public.tournaments t where t.id = v_reg.tournament_id
   for update;

  select count(*) into v_count
    from public.registrations r
   where r.tournament_id = v_reg.tournament_id
     and r.status = 'registered';

  if v_count >= v_max then
    return query select 'tournament_full'::text; return;
  end if;

  update public.registrations r set status = 'registered' where r.id = v_reg.id;
  return query select 'promoted'::text;
end
$function$;

CREATE OR REPLACE FUNCTION public.admin_promote_team(input_team_id uuid)
 RETURNS TABLE(status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_lock record;
  v_count integer;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'admin_promote_team', true);
  perform public.require_admin();

  select * into v_lock from private.lock_team(input_team_id);
  if v_lock.team is null then
    return query select 'not_found'::text; return;
  end if;
  if private.event_locked((v_lock.tournament).id) then
    return query select 'registration_closed'::text; return;
  end if;
  if (v_lock.partner).id is null then
    return query select 'not_waitlisted'::text; return;
  end if;
  if (v_lock.partner).status = 'registered' then
    return query select 'already_registered'::text; return;
  end if;

  select count(*) into v_count
    from public.registrations r
   where r.tournament_id = (v_lock.tournament).id and r.status = 'registered';
  if v_count + 2 > (v_lock.tournament).max_players then
    return query select 'tournament_full'::text; return;
  end if;

  update public.registrations r set status = 'registered'
   where r.team_id = input_team_id and r.status = 'waitlist';
  return query select 'promoted'::text;
end
$function$;

CREATE OR REPLACE FUNCTION public.admin_cancel_team(input_team_id uuid)
 RETURNS TABLE(status text, promoted_team_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_lock record;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'admin_cancel_team', true);
  perform public.require_admin();

  select * into v_lock from private.lock_team(input_team_id);
  if v_lock.team is null then
    return query select 'not_found'::text, null::uuid; return;
  end if;
  if (v_lock.partner).id is null then
    return query select 'already_cancelled'::text, null::uuid; return;
  end if;
  if private.event_locked((v_lock.tournament).id) then
    return query select 'registration_closed'::text, null::uuid; return;
  end if;

  return query select 'cancelled'::text, private.cancel_team_rows(input_team_id, 'admin_cancelled');
end
$function$;

CREATE OR REPLACE FUNCTION public.admin_transfer_registration(input_tournament_id uuid, input_from_player_id uuid, input_to_player_id uuid)
 RETURNS TABLE(status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_tournament_status text;
  v_new_id uuid;
  v_result text;
  v_err text;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'admin_transfer_registration', true);
  perform public.require_admin();

  if input_from_player_id is null or input_to_player_id is null
     or input_from_player_id = input_to_player_id then
    return query select 'invalid_target'::text; return;
  end if;

  select t.status into v_tournament_status
    from public.tournaments t where t.id = input_tournament_id;
  if v_tournament_status = 'completed' then
    return query select 'tournament_completed'::text; return;
  end if;
  if private.event_locked(input_tournament_id) then
    return query select 'transfers_closed'::text; return;
  end if;

  if not exists (
    select 1 from public.players p
     where p.id = input_to_player_id and coalesce(p.status, 'active') = 'active'
  ) then
    return query select 'invalid_target'::text; return;
  end if;

  if not exists (
    select 1 from public.registrations r
     where r.tournament_id = input_tournament_id
       and r.player_id = input_from_player_id
       and r.status = 'registered'
  ) then
    return query select 'not_registered'::text; return;
  end if;

  -- The levelling gate (C-6) raises for a recipient with no level; the block
  -- rolls back the offer with it, so nothing is left behind.
  begin
    insert into public.registration_transfers (tournament_id, from_player_id, to_player_id, status)
    values (input_tournament_id, input_from_player_id, input_to_player_id, 'pending')
    returning id into v_new_id;

    v_result := public.apply_registration_transfer(v_new_id);
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_err = message_text;
    if v_err <> 'needs_level' then raise; end if;
    return query select 'recipient_needs_level'::text; return;
  end;
  if v_result <> 'accepted' then
    update public.registration_transfers
       set status = 'auto_closed', closed_reason = v_result, closed_at = now()
     where id = v_new_id;
    return query select v_result; return;
  end if;

  update public.registration_transfers
     set status = 'accepted', responded_at = now(),
         closed_reason = 'admin_transfer', closed_at = now()
   where id = v_new_id;
  return query select 'accepted'::text;
end
$function$;


-- ── 4. Players change nothing from the lock (Jon, 1 Dec: EV-D12) ──────────

-- Declining a transfer (above), withdrawing your own offer, and answering a
-- team invite either way. Payments stay open (Principle 6).

CREATE OR REPLACE FUNCTION public.cancel_transfer(input_transfer_id uuid)
 RETURNS TABLE(status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE
  v_player_id uuid;
  v_xfer public.registration_transfers%rowtype;
BEGIN
  SET LOCAL statement_timeout = '30s';
  v_player_id := auth.uid();
  IF v_player_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING errcode = 'P0001';
  END IF;
  SELECT * INTO v_xfer FROM public.registration_transfers WHERE id = input_transfer_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'not_found'::text; RETURN; END IF;
  IF v_xfer.from_player_id <> v_player_id THEN RETURN QUERY SELECT 'forbidden'::text; RETURN; END IF;
  IF v_xfer.status <> 'pending' THEN RETURN QUERY SELECT 'not_pending'::text; RETURN; END IF;
  -- An admin can still cancel it (admin_cancel_transfer).
  IF private.event_locked(v_xfer.tournament_id) THEN
    RETURN QUERY SELECT 'transfers_closed'::text; RETURN;
  END IF;
  UPDATE public.registration_transfers
     SET status = 'cancelled', closed_reason = 'from_player_cancel', closed_at = now()
   WHERE id = v_xfer.id;
  RETURN QUERY SELECT 'cancelled'::text;
END
$function$;

CREATE OR REPLACE FUNCTION public.respond_to_team_invite(input_team_id uuid, input_accept boolean)
 RETURNS TABLE(status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_lock record;
begin
  set local statement_timeout = '30s';
  perform set_config('app.audit_source', 'respond_to_team_invite', true);

  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select * into v_lock from private.lock_team(input_team_id);
  if v_lock.team is null or (v_lock.partner).player_id is distinct from auth.uid() then
    return query select 'not_found'::text; return;
  end if;
  if (v_lock.partner).accepted_at is not null then
    return query select 'not_pending'::text; return;
  end if;
  if private.event_locked((v_lock.tournament).id) then
    return query select 'registration_closed'::text; return;
  end if;
  -- Accepting claims the account (D-021); declining never needs to (D-022).
  if input_accept is true and exists (
    select 1 from public.partner_invites pi
     where pi.player_id = auth.uid() and pi.account_acknowledged_at is null
  ) then
    return query select 'account_not_acknowledged'::text; return;
  end if;
  if (v_lock.tournament).status = 'completed'
     or coalesce(public.tournament_start_ts((v_lock.tournament).id) <= now(), false) then
    return query select 'tournament_started'::text; return;
  end if;
  if input_accept is true and private.needs_levelling(auth.uid()) then
    return query select 'needs_level'::text; return;
  end if;

  if input_accept is true then
    update public.registrations r set accepted_at = now() where r.id = (v_lock.partner).id;
    return query select 'accepted'::text; return;
  end if;

  perform private.cancel_team_rows(input_team_id, 'partner_declined');
  return query select 'declined'::text;
end
$function$;

CREATE OR REPLACE FUNCTION public.get_my_team_invites()
 RETURNS TABLE(team_id uuid, tournament_id uuid, tournament_name text, tournament_date date, tournament_time text, captain_id uuid, captain_name text, team_status text, account_created_by_captain boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
begin
  set local statement_timeout = '30s';
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  return query
    select et.id, t.id, t.name, t.date, t.time, et.captain_id, btrim(p.name), r.status,
           exists (select 1 from public.partner_invites pi
                    where pi.player_id = auth.uid() and pi.tournament_id = t.id)
      from public.registrations r
      join public.event_teams et on et.id = r.team_id
      join public.tournaments t on t.id = et.tournament_id
      join public.players p on p.id = et.captain_id
     where r.player_id = auth.uid()
       and r.player_id <> et.captain_id
       and r.status in ('registered', 'waitlist')
       and r.accepted_at is null
       -- From the lock an invite can't be answered, so it isn't offered.
       and not private.event_locked(t.id)
       and not private.event_finished(t.id)
     order by t.date, t.time;
end
$function$;

-- ── 5. No schedule before the lock ────────────────────────────────────────

-- The schedule is drawn from the final list, so nothing can leave it out of
-- date. Deletes are refused too: a schedule save deletes then inserts, so a
-- refused insert can't leave the event with no schedule. Updates (scores,
-- Replace) stay open. Deleting the event itself still cascades: its row is
-- gone by then, and an unknown event counts as locked.
create function private.matches_refuse_before_lock()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if not private.event_locked(case when tg_op = 'DELETE' then old.tournament_id else new.tournament_id end) then
    raise exception 'not_locked' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$function$;
revoke all on function private.matches_refuse_before_lock() from public, anon, authenticated;

create trigger matches_refuse_before_lock
  before insert or delete on public.matches
  for each row execute function private.matches_refuse_before_lock();

-- ── 6. Account deletion waits from the lock (Jon, 1 Dec: EV-D12) ──────────

-- A member in an event from its lock until it's finished can't delete their
-- account, as a member on the event's day couldn't before: deleting cancels
-- their spot, and from the lock the list is frozen. delete_my_account,
-- admin_delete_account and deletion_summary read this.
CREATE OR REPLACE FUNCTION private.in_live_event(input_player_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select exists (
    select 1
      from public.registrations r
      join public.tournaments t on t.id = r.tournament_id
     where r.player_id = input_player_id
       and r.status in ('registered', 'waitlist')
       and not private.event_finished(t.id)
       and t.date is not null
       and private.event_locked(t.id)
  )
$function$;
