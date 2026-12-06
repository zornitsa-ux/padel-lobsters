-- Admin email edits and "transfer immediately" (#265, #193).
--
-- 1. admin_update_player checks an edited email with private.is_valid_email
--    and stores it lowercased, like the other write paths.
-- 2. admin_transfer_registration cancels the sender's pending offer for the
--    event before moving the spot. If the move is refused, the offer stands.

-- ── 1. admin_update_player ──────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_update_player(input_target_id uuid, input_payload jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
#variable_conflict use_column
declare
  v_updated boolean := false;
  v_old_email text;
  v_new_email text;
  v_old_level numeric;
  v_old_mm numeric;
  v_old_sigma numeric;
  v_new_level numeric;
  v_level_changed boolean;
  v_typed_email text := lower(nullif(btrim(input_payload->>'email'), ''));
begin
  set local statement_timeout = '30s';
  perform public.require_admin();
  if input_target_id is null or input_payload is null then return false; end if;
  if v_typed_email is not null and not private.is_valid_email(v_typed_email) then
    raise exception 'invalid email' using errcode = '22023';
  end if;

  select email, playtomic_level, mm_rating, mm_sigma
    into v_old_email, v_old_level, v_old_mm, v_old_sigma
    from public.players where id = input_target_id for update;

  v_new_level := case when input_payload ? 'playtomic_level'
                      then private.level_to_store(input_payload->>'playtomic_level', 'keep', v_old_level)
                      else v_old_level end;
  v_level_changed := v_new_level is distinct from v_old_level;

  with upd as (
    update public.players p set
      name = case when input_payload ? 'name' then nullif(btrim(input_payload->>'name'), '') else p.name end,
      email = case
        when input_payload ? 'email' then
          case
            when v_typed_email is not null then v_typed_email
            when coalesce((input_payload->>'email_cleared')::boolean, false) then null
            else p.email
          end
        else p.email
      end,
      phone = case when input_payload ? 'phone' then nullif(btrim(input_payload->>'phone'), '') else p.phone end,
      playtomic_level = v_new_level,
      gender = case when input_payload ? 'gender' then nullif(btrim(input_payload->>'gender'), '') else p.gender end,
      status = case when input_payload ? 'status' then nullif(btrim(input_payload->>'status'), '') else p.status end,
      is_left_handed = coalesce((input_payload->>'is_left_handed')::boolean, p.is_left_handed),
      country = case when input_payload ? 'country' then nullif(btrim(input_payload->>'country'), '') else p.country end,
      avatar_url = case when input_payload ? 'avatar_url' then nullif(btrim(input_payload->>'avatar_url'), '') else p.avatar_url end,
      birthday = case when input_payload ? 'birthday' then nullif(input_payload->>'birthday', '')::date else p.birthday end,
      preferred_position = case when input_payload ? 'preferred_position' then nullif(btrim(input_payload->>'preferred_position'), '') else p.preferred_position end,
      playtomic_updated_at = case when (input_payload ? 'playtomic_level') then now() else p.playtomic_updated_at end
    where p.id = input_target_id
    returning p.email
  )
  select email into v_new_email from upd;
  v_updated := found;

  if v_updated then
    insert into public.security_events(player_id, attempt_kind, succeeded)
    values (input_target_id, 'admin_action', true);

    if v_old_email is not null and v_new_email is null then
      insert into public.player_email_clears(player_id, old_email, cleared_by, cleared_via)
      values (input_target_id, v_old_email, auth.uid(), 'admin_update_player');
    end if;

    -- coalesce: rating_events.prior_mu is NOT NULL and mm_rating may be null.
    if v_level_changed
       and private.has_level(v_new_level)
       and not private.levelling_start_stands(input_target_id) then
      perform public.record_mm_reset(
        input_target_id, v_new_level,
        coalesce(v_old_mm, v_old_level, 0), coalesce(v_old_sigma, 0.7), 'admin_edit'
      );
    end if;
  end if;

  return v_updated;
end $function$;

-- ── 2. admin_transfer_registration ──────────────────────────────────────────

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

  -- Only one pending offer per sender (registration_transfers_one_pending_per_from),
  -- so the sender's open offer is cancelled first. A refusal, or the levelling
  -- gate (C-6) raising for a recipient with no level, rolls the block back:
  -- the offer stands and nothing is left behind.
  begin
    update public.registration_transfers x
       set status = 'cancelled', closed_reason = 'admin_transfer', closed_at = now()
     where x.tournament_id = input_tournament_id
       and x.from_player_id = input_from_player_id
       and x.status = 'pending';

    insert into public.registration_transfers (tournament_id, from_player_id, to_player_id, status)
    values (input_tournament_id, input_from_player_id, input_to_player_id, 'pending')
    returning id into v_new_id;

    v_result := public.apply_registration_transfer(v_new_id);
    if v_result <> 'accepted' then
      raise exception 'transfer_refused' using errcode = 'P0001';
    end if;
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_err = message_text;
    if v_err = 'needs_level' then
      return query select 'recipient_needs_level'::text; return;
    end if;
    if v_err <> 'transfer_refused' then raise; end if;
    return query select v_result; return;
  end;

  update public.registration_transfers
     set status = 'accepted', responded_at = now(),
         closed_reason = 'admin_transfer', closed_at = now()
   where id = v_new_id;
  return query select 'accepted'::text;
end
$function$;
