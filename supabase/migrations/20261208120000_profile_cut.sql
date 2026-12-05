-- Profile revamp PF1 (docs/profile-revamp, C-8): the War Cry columns go.
-- players.tagline, tagline_label and notes (the lobby prompt answers) are
-- dropped with the unused playtomic_username, and every function naming them
-- is recreated without them. Payload and metadata keys they no longer read are
-- ignored. players_public stops exposing the War Cry and the birthday's day and
-- month; the full birthday stays in players (PF-D12).

drop view public.players_public;

alter table public.players
  drop column tagline,
  drop column tagline_label,
  drop column notes,
  drop column playtomic_username;

create view public.players_public with (security_invoker = false) as
 SELECT id,
    name,
    status,
    gender,
    is_left_handed,
    preferred_position,
    country,
    playtomic_level,
    avatar_url,
    created_at,
    role
   FROM players;

revoke all on public.players_public from anon, authenticated;
grant select on public.players_public to authenticated;

-- ── Writers ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_my_profile(input_payload jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
#variable_conflict use_column
DECLARE
  v_player_id     uuid;
  v_old_level     numeric;
  v_old_mm        numeric;
  v_old_sigma     numeric;
  v_new_level     numeric;
  v_level_changed boolean := false;
BEGIN
  SET LOCAL statement_timeout = '30s';
  v_player_id := auth.uid();
  IF v_player_id IS NULL OR input_payload IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING errcode = 'P0001';
  END IF;

  SELECT playtomic_level, mm_rating, mm_sigma
    INTO v_old_level, v_old_mm, v_old_sigma
    FROM public.players WHERE id = v_player_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  v_new_level := CASE WHEN input_payload ? 'playtomic_level'
                      THEN private.level_to_store(input_payload->>'playtomic_level', 'keep', v_old_level)
                      ELSE v_old_level END;
  v_level_changed := v_new_level IS DISTINCT FROM v_old_level;

  UPDATE public.players p SET
    name               = CASE WHEN input_payload ? 'name'               THEN nullif(btrim(input_payload->>'name'), '')               ELSE p.name END,
    -- email is INTENTIONALLY OMITTED — self-service change routes through supabase.auth.updateUser.
    phone              = CASE WHEN input_payload ? 'phone'              THEN nullif(btrim(input_payload->>'phone'), '')              ELSE p.phone END,
    birthday           = CASE WHEN input_payload ? 'birthday'           THEN nullif(input_payload->>'birthday', '')::date            ELSE p.birthday END,
    country            = CASE WHEN input_payload ? 'country'            THEN nullif(btrim(input_payload->>'country'), '')            ELSE p.country END,
    gender             = CASE WHEN input_payload ? 'gender'             THEN nullif(btrim(input_payload->>'gender'), '')             ELSE p.gender END,
    is_left_handed     = coalesce((input_payload->>'is_left_handed')::boolean, p.is_left_handed),
    preferred_position = CASE WHEN input_payload ? 'preferred_position' THEN nullif(btrim(input_payload->>'preferred_position'), '') ELSE p.preferred_position END,
    playtomic_level    = v_new_level,
    avatar_url         = CASE WHEN input_payload ? 'avatar_url'         THEN nullif(btrim(input_payload->>'avatar_url'), '')         ELSE p.avatar_url END,
    playtomic_updated_at = CASE WHEN (input_payload ? 'playtomic_level') THEN now() ELSE p.playtomic_updated_at END
  WHERE p.id = v_player_id;

  -- coalesce: rating_events.prior_mu is NOT NULL and mm_rating may be null.
  IF v_level_changed
     AND private.has_level(v_new_level)
     AND NOT private.levelling_start_stands(v_player_id) THEN
    PERFORM public.record_mm_reset(
      v_player_id, v_new_level,
      coalesce(v_old_mm, v_old_level, 0), coalesce(v_old_sigma, 0.7), 'self_reset'
    );
  END IF;

  RETURN true;
END
$function$;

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
begin
  set local statement_timeout = '30s';
  perform public.require_admin();
  if input_target_id is null or input_payload is null then return false; end if;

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
            when nullif(btrim(input_payload->>'email'), '') is not null then btrim(input_payload->>'email')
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

CREATE OR REPLACE FUNCTION public.admin_add_player(input_payload jsonb)
 RETURNS SETOF players
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
#variable_conflict use_column
declare
  v_inserted public.players%rowtype;
  v_email    text := nullif(btrim(input_payload->>'email'), '');
  v_level    numeric;
begin
  set local statement_timeout = '30s';
  perform public.require_admin();
  if input_payload is null then return; end if;
  if v_email is not null and not private.is_valid_email(v_email) then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  v_level := private.level_to_store(input_payload->>'playtomic_level', 'optional');

  insert into public.players(name, email, phone, playtomic_level,
    gender, status, is_left_handed, country, avatar_url, birthday, preferred_position)
  values (
    coalesce(input_payload->>'name', ''),
    v_email,
    coalesce(input_payload->>'phone', ''),
    v_level,
    coalesce(input_payload->>'gender', ''),
    coalesce(input_payload->>'status', 'active'),
    coalesce((input_payload->>'is_left_handed')::boolean, false),
    coalesce(input_payload->>'country', ''),
    coalesce(input_payload->>'avatar_url', ''),
    nullif(input_payload->>'birthday', '')::date,
    coalesce(input_payload->>'preferred_position', '')
  ) returning * into v_inserted;

  insert into public.security_events(player_id, attempt_kind, succeeded)
  values (v_inserted.id, 'admin_action', true);

  if v_inserted.email is not null then
    perform private.send_invite_email(v_inserted.id, 'added');
  end if;
  return next v_inserted;
end
$function$;

CREATE OR REPLACE FUNCTION private.create_partner_player(input_requested_by uuid, input_tournament_id uuid, input_new_partner jsonb, input_consent boolean, input_skip_daily_cap boolean)
 RETURNS TABLE(status text, player_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_name text := nullif(regexp_replace(btrim(coalesce(input_new_partner ->> 'name', '')), '\s+', ' ', 'g'), '');
  v_email text := lower(nullif(btrim(coalesce(input_new_partner ->> 'email', '')), ''));
  v_level numeric;
  v_email_problem text;
  v_id uuid;
begin
  if input_consent is not true then
    return query select 'consent_required'::text, null::uuid; return;
  end if;
  if v_name is null or length(v_name) > 100 or private.is_reserved_name(v_name) then
    return query select 'invalid_name'::text, null::uuid; return;
  end if;
  v_email_problem := private.new_partner_email_problem(v_email);
  if v_email_problem = 'invalid_email' then
    return query select 'invalid_email'::text, null::uuid; return;
  end if;
  begin
    v_level := private.level_to_store(input_new_partner ->> 'playtomic_level', 'required');
  exception when raise_exception then
    return query select 'invalid_level'::text, null::uuid; return;
  end;
  if v_email_problem = 'email_in_use' then
    return query select 'email_in_use'::text, null::uuid; return;
  end if;

  if not input_skip_daily_cap then
    perform pg_advisory_xact_lock(hashtextextended('partner_cap:' || input_requested_by::text, 0));
    if (select count(*) from public.partner_invites pi
         where pi.requested_by = input_requested_by
           and pi.created_at > now() - interval '24 hours') >= 3 then
      return query select 'partner_cap_reached'::text, null::uuid; return;
    end if;
  end if;

  begin
    insert into public.players(name, email, phone, playtomic_level,
      gender, status, is_left_handed, country, avatar_url, birthday, preferred_position)
    values (v_name, v_email, '', v_level,
      '', 'active', false, '', '', null, '')
    returning id into v_id;
  exception when unique_violation then
    -- A concurrent signup took the email between the check and the insert.
    return query select 'email_in_use'::text, null::uuid; return;
  end;

  insert into public.partner_invites(player_id, tournament_id, requested_by, consent_confirmed_at)
  values (v_id, input_tournament_id, input_requested_by, now());

  return query select 'ok'::text, v_id;
end
$function$;

CREATE OR REPLACE FUNCTION private.create_player_for_confirmed_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_meta    jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name    text  := nullif(regexp_replace(btrim(coalesce(v_meta ->> 'name', '')), '\s+', ' ', 'g'), '');
  v_level   numeric;
  v_source  text  := nullif(btrim(coalesce(v_meta ->> 'signup_source', '')), '');
  v_created uuid;
begin
  if v_name is null or nullif(btrim(new.email), '') is null then
    return new;
  end if;

  -- The hook refuses a bad level at signup. One that gets here anyway (signed
  -- up before this migration) is stored as no level, so the player levels at
  -- sign-in: failing the email confirmation would lock them out.
  begin
    v_level := private.level_to_store(v_meta ->> 'playtomic_level', 'optional');
  exception when raise_exception then
    v_level := null;
  end;

  -- An email already held by another player (case-insensitive) must not abort
  -- GoTrue's confirmation; the integrity check reports the user instead.
  begin
    insert into public.players(
      id, name, email, phone,
      playtomic_level,
      gender, status, is_left_handed,
      country, birthday, preferred_position
    ) values (
      new.id,
      left(v_name, 100),
      lower(new.email),
      coalesce(nullif(btrim(v_meta ->> 'phone'), ''), ''),
      v_level,
      coalesce(v_meta ->> 'gender', ''),
      'active',
      coalesce(v_meta ->> 'is_left_handed', '') = 'true',
      coalesce(v_meta ->> 'country', ''),
      private.parse_metadata_date(v_meta ->> 'birthday'),
      coalesce(v_meta ->> 'preferred_position', '')
    )
    on conflict (id) do nothing
    returning id into v_created;
  exception
    when unique_violation then
      return new;
    when raise_exception then
      -- A reserved name (players_reserved_name) from a signup made before
      -- the hook refused it: same as above, never fail the confirmation.
      if sqlerrm = 'reserved_name' then
        return new;
      end if;
      raise;
  end;

  -- Only for a player created just now. Losing the answer is acceptable;
  -- failing the email confirmation is not, so any error is swallowed.
  if v_created is not null and v_source is not null then
    begin
      insert into public.player_signup_source(player_id, source, detail)
      values (
        v_created,
        v_source,
        case when v_source in ('lobster', 'other')
             then nullif(btrim(coalesce(v_meta ->> 'signup_source_detail', '')), '')
        end
      );
    exception when others then
      null;
    end;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.delete_account(input_target_id uuid, input_by_admin boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_player public.players%rowtype;
  v_name text;
  v_row record;
  v_other uuid;
  v_other_accepted boolean;
  v_was_captain boolean;
begin
  perform set_config('app.audit_source',
    case when input_by_admin then 'admin_delete_account' else 'delete_my_account' end, true);

  -- No key update: registrations' foreign key takes key share on this row,
  -- and a concurrent registration must not deadlock against the deletion.
  select * into v_player from public.players p where p.id = input_target_id for no key update;
  if not found or v_player.status = 'deleted' then
    return null;
  end if;
  v_name := private.anonymised_name(nextval('private.deleted_player_number'));

  -- 1. Where the name may sit in free text, before it's wiped.
  perform private.record_deletion_followups(input_target_id, v_player.name);

  -- 2. Upcoming individual spots, as an admin cancel: the waitlist moves up.
  for v_row in
    select r.id
      from public.registrations r
      join public.tournaments t on t.id = r.tournament_id
     where r.player_id = input_target_id
       and r.team_id is null
       and r.status in ('registered', 'waitlist')
       and not private.event_finished(t.id)
     order by t.id
  loop
    perform private.cancel_registration_row(v_row.id);
  end loop;

  -- 3. Team spots stay with the pair (D-3): the partner becomes captain. The
  -- team is cancelled instead when the partner is deleted too, or when the
  -- captain goes before the partner ever accepted.
  for v_row in
    select r.team_id
      from public.registrations r
      join public.tournaments t on t.id = r.tournament_id
     where r.player_id = input_target_id
       and r.team_id is not null
       and r.status in ('registered', 'waitlist')
       and not private.event_finished(t.id)
     order by t.id
  loop
    perform private.lock_team(v_row.team_id);
    select r.player_id, r.accepted_at is not null into v_other, v_other_accepted
      from public.registrations r
     where r.team_id = v_row.team_id
       and r.status in ('registered', 'waitlist')
       and r.player_id <> input_target_id;
    select et.captain_id = input_target_id into v_was_captain
      from public.event_teams et where et.id = v_row.team_id;
    if v_other is null or public.is_deleted_player(v_other)
       or (v_was_captain and not v_other_accepted) then
      perform private.cancel_team_rows(v_row.team_id, 'account_deleted');
    else
      update public.event_teams et set captain_id = v_other
       where et.id = v_row.team_id and et.captain_id = input_target_id;
    end if;
  end loop;

  -- 4. Pending spot transfers from or to them.
  update public.registration_transfers x
     set status = 'cancelled', closed_reason = 'account_deleted', closed_at = now()
   where x.status = 'pending'
     and input_target_id in (x.from_player_id, x.to_player_id);

  -- 5. Partner invites for them. Rows they sent keep the uuid.
  delete from public.partner_invites pi where pi.player_id = input_target_id;

  -- 6. Shop: open requests cancelled, every custom name of theirs cleared.
  update public.merch_interests mi
     set status = 'cancelled', cancelled_at = now()
   where mi.player_id = input_target_id::text
     and coalesce(mi.status, '') not in ('cancelled', 'delivered')
     and not coalesce(mi.delivered, false);
  update public.merch_interests mi
     set custom_name = null
   where mi.player_id = input_target_id::text and mi.custom_name is not null;

  -- 7. Rows that only matter while they're a member (D-9).
  delete from public.player_aliases where player_id = input_target_id;
  delete from public.player_email_clears where player_id = input_target_id;
  delete from public.player_levelling where player_id = input_target_id;
  delete from public.player_signup_source where player_id = input_target_id;
  delete from public.league_interests where player_id = input_target_id;
  delete from public.tournament_reminders_sent where player_id = input_target_id;
  delete from public.raffle_exclusions where player_id = input_target_id;
  delete from public.security_events where player_id = input_target_id;

  -- 8. The row: anonymised name, nothing personal. Ratings are kept.
  perform set_config('app.deleting_player', input_target_id::text, true);
  update public.players p
     set name = v_name,
         status = 'deleted',
         email = null,
         phone = '',
         playtomic_level = null,
         playtomic_updated_at = null,
         gender = '',
         country = '',
         birthday = null,
         avatar_url = '',
         preferred_position = '',
         is_left_handed = false
   where p.id = input_target_id;
  perform set_config('app.deleting_player', '', true);

  -- 9. The sign-in account; sessions, refresh tokens and identities cascade.
  delete from auth.users u where u.id = input_target_id;

  -- 10. One line saying it happened, and who started it.
  insert into public.security_events(player_id, attempt_kind, succeeded)
  values (input_target_id,
          case when input_by_admin then 'account_deleted_admin' else 'account_deleted_self' end,
          true);

  return v_name;
end
$function$;

-- ── Admin PII read: no notes ────────────────────────────────────────────────

drop function public.admin_get_player_pii(uuid);

CREATE FUNCTION public.admin_get_player_pii(input_target_id uuid)
 RETURNS TABLE(id uuid, email text, phone text, birthday date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_row record;
begin
  set local statement_timeout = '10s';
  perform public.require_admin();
  if input_target_id is null then
    raise exception 'missing target player' using errcode = '22023';
  end if;

  select p.id, p.email, p.phone, p.birthday
    into v_row
    from public.players p
   where p.id = input_target_id;

  if not found then
    return;
  end if;

  insert into public.security_events(player_id, attempt_kind, succeeded)
  values (input_target_id, 'player_pii_read', true);

  id := v_row.id; email := v_row.email; phone := v_row.phone;
  birthday := v_row.birthday;
  return next;
end;
$function$;

revoke execute on function public.admin_get_player_pii(uuid) from public, anon;
grant execute on function public.admin_get_player_pii(uuid) to authenticated;

-- ── Deletion follow-ups: players.notes is gone ──────────────────────────────

delete from public.account_deletion_followups where ref_table = 'players';

alter table public.account_deletion_followups
  drop constraint account_deletion_followups_ref_table_check,
  add constraint account_deletion_followups_ref_table_check
    check (ref_table in ('league_teams', 'merch_interests', 'tournaments'));

CREATE OR REPLACE FUNCTION private.record_deletion_followups(input_player_id uuid, input_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_full text := regexp_replace(btrim(coalesce(input_name, '')), '\s+', ' ', 'g');
  v_first text := split_part(v_full, ' ', 1);
  v_pattern text;
begin
  if v_full = '' then
    return;
  end if;
  v_pattern := '\m(' || private.regex_escape(v_full)
    || case when length(v_first) >= 3 and v_first <> v_full then '|' || private.regex_escape(v_first) else '' end
    || ')\M';

  insert into public.account_deletion_followups(player_id, ref_table, ref_id, ref_column)
  select input_player_id, 'league_teams', lt.id::text, c.col
    from public.league_teams lt
   cross join lateral (values ('team_name', lt.team_name), ('team_song', lt.team_song),
                              ('spirit_animal', lt.spirit_animal)) c(col, val)
   where c.val ~* v_pattern
  union all
  select input_player_id, 'merch_interests', mi.id::text, 'admin_comment'
    from public.merch_interests mi
   where mi.admin_comment ~* v_pattern
  union all
  select input_player_id, 'tournaments', t.id::text, 'notes'
    from public.tournaments t
   where t.notes ~* v_pattern;
end
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_deletion_followups()
 RETURNS TABLE(kind text, ref_table text, ref_id text, ref_column text, player_name text, followup_id bigint, context_id text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  perform public.require_admin();
  return query
  select 'league_team'::text, 'league_teams'::text, lt.id::text, null::text, p.name, null::bigint, lt.league_id::text
    from public.league_teams lt
    join public.leagues l on l.id = lt.league_id
    join public.players p on p.id in (lt.player1_id, lt.player2_id) and p.status = 'deleted'
   where l.status <> 'completed'
  union all
  select 'event_team', 'event_teams', et.id::text, null, p.name, null, et.tournament_id::text
    from public.event_teams et
    join public.tournaments t on t.id = et.tournament_id
    join public.registrations r on r.team_id = et.id and r.status in ('registered', 'waitlist')
    join public.players p on p.id = r.player_id and p.status = 'deleted'
   where not private.event_finished(t.id) and et.cancelled_at is null
  union all
  select 'free_text', f.ref_table, f.ref_id, f.ref_column, p.name, f.id,
         case f.ref_table
           when 'league_teams' then (select lt.league_id::text from public.league_teams lt where lt.id::text = f.ref_id)
           when 'merch_interests' then (select mi.merch_item_id::text from public.merch_interests mi where mi.id::text = f.ref_id)
           else f.ref_id
         end
    from public.account_deletion_followups f
    join public.players p on p.id = f.player_id
   where f.dismissed_at is null
   order by 1, 5, 3;
end
$function$;
