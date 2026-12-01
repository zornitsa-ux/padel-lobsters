-- ============================================================================
-- Event system EV11: replace a no-show (docs/event-system DESIGN §8,
-- CONTRACTS C-8, EV-D11).
--
-- From the lock (12 hours before the start, EV-D12), an admin swaps a player
-- out of the event's unscored matches for a member or a guest; before it, a
-- spot moves on the registration list. Not a transfer: the player out keeps their registration and its
-- payment status, the player in gets no registration, so capacity and
-- charges don't move. Scored matches stay with the player out. The
-- registration is marked a no-show when the player out has no scored match.
--
-- A guest is a players row with status 'guest': a first name, no email, no
-- auth user, never registered.
-- ============================================================================

-- ── 1. No-show mark ────────────────────────────────────────────────────────

alter table public.registrations add column no_show_at timestamptz;

comment on column public.registrations.no_show_at is
  'When admin_replace_player replaced this player in every unscored match and they had no scored match: they didn''t play. The row stays registered and keeps its payment status.';

-- ── 2. The lock (C-9) and a saved score (C-8) ─────────────────────────────

-- Until the lock the registration list is in charge; from it, the schedule.
-- Same line as tournament_transfers_closed: no start time counts as locked.
create function private.event_locked(input_tournament_id uuid, input_now timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select coalesce(public.tournament_start_ts(input_tournament_id) - interval '12 hours' <= input_now, true)
$function$;
revoke all on function private.event_locked(uuid, timestamptz) from public, anon, authenticated;


-- Scores are saved with completed = true. Any of the three counts, so a
-- match any reader treats as played stays with whoever played it.
create function private.match_scored(input_completed boolean, input_score1 integer, input_score2 integer)
returns boolean
language sql
immutable
set search_path to 'pg_catalog'
as $function$
  select coalesce(input_completed, false) or input_score1 is not null or input_score2 is not null
$function$;
revoke all on function private.match_scored(boolean, integer, integer) from public, anon, authenticated;

-- ── 3. Guests have no account and no registration ─────────────────────────

create or replace function public.ensure_auth_user_for_player()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_email text;
begin
  if NEW.status = 'guest' then
    return NEW;
  end if;

  v_email := coalesce(
    nullif(btrim(NEW.email), ''),
    format('player-%s@padelobsters.internal', NEW.id::text)
  );

  insert into auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    email_confirmed_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  ) values (
    NEW.id,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    v_email,
    now(),
    '',
    '',
    '',
    '',
    '{}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  )
  on conflict (id) do nothing;

  perform private.sync_email_identity(NEW.id);

  return NEW;
end;
$function$;

create function private.registrations_refuse_guest()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if new.status is distinct from 'cancelled'
     and exists (select 1 from public.players p where p.id = new.player_id and p.status = 'guest') then
    raise exception 'player_is_guest' using errcode = 'P0001';
  end if;
  return new;
end
$function$;
revoke all on function private.registrations_refuse_guest() from public, anon, authenticated;

create trigger registrations_refuse_guest
  before insert or update of player_id, status on public.registrations
  for each row execute function private.registrations_refuse_guest();

-- Until a guest can be linked to an account (PLAN, step 3a "Later"), a guest
-- stays a guest: made active, they would have no auth user to sign in with.
create function private.players_guest_status_fixed()
returns trigger
language plpgsql
set search_path to 'pg_catalog'
as $function$
begin
  if (old.status = 'guest') is distinct from (new.status = 'guest')
     and new.status is distinct from 'deleted' then
    raise exception 'guest_status_fixed' using errcode = 'P0001';
  end if;
  return new;
end
$function$;
revoke all on function private.players_guest_status_fixed() from public, anon, authenticated;

create trigger players_guest_status_fixed
  before update of status on public.players
  for each row execute function private.players_guest_status_fixed();

-- ── 4. Nobody plays twice in a round ───────────────────────────────────────

-- Subs hold no registration, so a transfer's registration check can't see
-- them; this guards every writer (transfers, replaces, saved schedules).
-- Deferred: checked at commit, once every row of a statement is written.
create function private.matches_one_place_per_round()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if exists (
    select 1
      from public.matches m
     cross join unnest(coalesce(m.team1_ids, '{}') || coalesce(m.team2_ids, '{}')) as x(id)
     where m.tournament_id = new.tournament_id
       and coalesce(m.round, 1) = coalesce(new.round, 1)
       and x.id = any(coalesce(new.team1_ids, '{}') || coalesce(new.team2_ids, '{}'))
     group by x.id
    having count(*) > 1
  ) then
    raise exception 'player_twice_in_round' using errcode = 'P0001';
  end if;
  return null;
end
$function$;
revoke all on function private.matches_one_place_per_round() from public, anon, authenticated;

create constraint trigger matches_one_place_per_round
  after insert or update of team1_ids, team2_ids, round on public.matches
  deferrable initially deferred
  for each row execute function private.matches_one_place_per_round();

-- ── 5. A guest's first name doesn't block a signup ────────────────────────

create or replace function public.signup_name_match(input_name text)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  with typed as (
    select lower(regexp_replace(btrim(coalesce(input_name, '')), '\s+', ' ', 'g')) as name
  )
  select case
    when position(' ' in t.name) = 0 then 'none'
    when exists (
      select 1 from public.players p
       where p.status = 'placeholder'
         and lower(regexp_replace(btrim(p.name), '\s+', ' ', 'g')) = t.name
    ) then 'placeholder'
    when exists (
      select 1 from public.players p
       where p.status is distinct from 'guest'
         and lower(regexp_replace(btrim(p.name), '\s+', ' ', 'g')) = t.name
    ) then 'member'
    else 'none'
  end
  from typed t
$function$;

revoke all on function public.signup_name_match(text) from public, anon, authenticated;
grant execute on function public.signup_name_match(text) to anon, authenticated, service_role;

-- ── 6. admin_replace_player (C-8) ──────────────────────────────────────────

create function public.admin_replace_player(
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
  if v_tournament.format is distinct from 'lobster_matching' then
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

comment on function public.admin_replace_player(uuid, uuid, uuid, text) is
  'Admin: puts a member (input_in_player_id) or a new guest (input_guest_name) in the player''s place in the event''s unscored matches. No registration, payment or capacity change. Marks the registration a no-show when the player out has no scored match. docs/event-system CONTRACTS C-8.';

revoke all on function public.admin_replace_player(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_replace_player(uuid, uuid, uuid, text) to authenticated, service_role;
