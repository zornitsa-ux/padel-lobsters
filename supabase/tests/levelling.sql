-- ============================================================================
-- Levelling storage and RPCs (20261112120000, docs/signup-revamp/ S1), the
-- "level recorded" gate (20261116180000, S3b), and the questions for players
-- who have a level (20261118180000, S3c).
--
-- Plain script in one transaction that rolls back. Callers are faked through
-- request.jwt.claims, which auth.uid() and auth.jwt() read. The double-tap
-- race is in levelling_parallel.sh.
--
--   npm run db:test
-- ============================================================================

begin;

set local client_min_messages = notice;

create function pg_temp.act_as(input_player_id uuid, input_role text default 'member')
returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', input_player_id,
                      'app_metadata', json_build_object('role', input_role))::text, true);
$$;

create function pg_temp.answers(input_walls text default 'lets_go', input_level numeric default null)
returns jsonb language sql as $$
  select jsonb_build_object(
    'years_playing', 'under_1y', 'frequency', 'few_per_month', 'lessons', 'none',
    'racket_sports', 'casual', 'walls', input_walls,
    'playtomic_level', input_level);
$$;

create function pg_temp.complete(input_player_id uuid, input_answers jsonb)
returns text language sql as $$
  select pg_temp.act_as(input_player_id);
  select status from public.complete_levelling(input_answers);
$$;

create function pg_temp.check(input_ok boolean, input_label text)
returns void language plpgsql as $$
begin
  if input_ok is distinct from true then
    raise exception 'FAILED: %', input_label;
  end if;
end $$;

do $$
declare
  v_done uuid;      -- completed individual event
  v_team_t uuid;    -- completed team event
  v_p uuid[];
  v_team uuid;
  v_status text;
  v_row record;
  v_err text;
  v_count integer;
begin
  perform set_config('app.audit_source', 'test_fixture', true);

  insert into public.tournaments (name, date, time, max_players, status)
  values ('LEVELLING DONE', current_date - 7, '18:00', 8, 'completed')
  returning id into v_done;
  insert into public.tournaments (name, date, time, max_players, status, entry_mode, format)
  values ('LEVELLING TEAM', current_date - 7, '18:00', 8, 'completed', 'team', 'king_of_court')
  returning id into v_team_t;

  -- 1 none · 2 seed · 3 tournament · 4 self_reset only · 5 team-event captain
  -- 6 team-event partner · 7 cancelled only · 8–11 walls answers
  -- 12 Playtomic 1.0 · 13 Playtomic 6.5 · 14 admin
  with ins as (
    insert into public.players (name, status, playtomic_level)
    select 'Levelling Test P' || lpad(g::text, 2, '0'), 'active',
           case g when 1 then 2.3 when 4 then 2.0 end
      from generate_series(1, 14) g
    returning id, name
  )
  select array_agg(id order by name) into v_p from ins;

  insert into public.rating_events (kind, player_id, prior_mu, prior_sigma, proposed_delta, applied_delta, breakdown)
  values ('seed',       v_p[2], 2, 0.7, 0, 0, '[]'),
         ('tournament', v_p[3], 2, 0.7, 0, 0, '[]'),
         ('self_reset', v_p[4], 1, 0.7, 0, 1, '[]');
  update public.players set mm_rating = 2.0, mm_sigma = 0.7 where id = v_p[4];

  insert into public.event_teams (tournament_id, captain_id) values (v_team_t, v_p[5])
  returning id into v_team;
  insert into public.registrations (tournament_id, player_id, status, team_id)
  values (v_team_t, v_p[5], 'registered', v_team), (v_team_t, v_p[6], 'registered', v_team);
  insert into public.registrations (tournament_id, player_id, status)
  values (v_done, v_p[7], 'cancelled');

  -- ── 1. needs_levelling ────────────────────────────────────────────────────
  -- A level on file is enough; with level 0, playing a night doesn't stand in for one.
  perform pg_temp.check(not private.needs_levelling(v_p[1]), '1a: a level on file needs no levelling');
  perform pg_temp.check(not private.needs_levelling(v_p[4]), '1b: a level on file (self_reset)');
  perform pg_temp.check(private.needs_levelling(v_p[7]), '1c: no level, no history');
  perform pg_temp.check(private.needs_levelling(v_p[2]), '1d: no level, seed row');
  perform pg_temp.check(private.needs_levelling(v_p[3]), '1e: no level, tournament row');
  perform pg_temp.check(private.needs_levelling(v_p[5]), '1f: no level, completed team event');
  raise notice 'CHECK 1 ok: needs_levelling';

  -- ── 2. get_my_levelling ───────────────────────────────────────────────────
  perform pg_temp.act_as(v_p[1]);
  select * into v_row from public.get_my_levelling();
  perform pg_temp.check(
    not v_row.needs_levelling and v_row.playtomic_level = 2.3 and v_row.questions_open, '2a: level on file');
  perform pg_temp.act_as(v_p[8]);
  select * into v_row from public.get_my_levelling();
  perform pg_temp.check(
    v_row.needs_levelling and v_row.playtomic_level is null and not v_row.questions_open,
    '2b: no level, and no prompt');
  perform pg_temp.act_as(v_p[2]);
  select * into v_row from public.get_my_levelling();
  perform pg_temp.check(v_row.needs_levelling, '2c: played night, no level');
  perform pg_temp.act_as(gen_random_uuid());
  select * into v_row from public.get_my_levelling();
  perform pg_temp.check(
    not v_row.needs_levelling and v_row.playtomic_level is null and not v_row.questions_open,
    '2d: no player row');
  raise notice 'CHECK 2 ok: get_my_levelling';

  -- ── 3. Signed out ─────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', '', true);
  foreach v_status in array array['complete', 'get'] loop
    v_err := null;
    begin
      if v_status = 'complete' then
        perform public.complete_levelling(pg_temp.answers());
      else
        perform public.get_my_levelling();
      end if;
    exception when sqlstate 'P0001' then v_err := sqlerrm;
    end;
    perform pg_temp.check(v_err = 'not_authenticated', '3: ' || v_status || ' signed out raises');
  end loop;
  raise notice 'CHECK 3 ok: not_authenticated';

  -- ── 4. invalid_answers writes nothing ─────────────────────────────────────
  perform pg_temp.check(pg_temp.complete(v_p[7], '[]') = 'invalid_answers', '4a: not an object');
  perform pg_temp.check(pg_temp.complete(v_p[7], pg_temp.answers() - 'lessons') = 'invalid_answers', '4b: missing key');
  perform pg_temp.check(pg_temp.complete(v_p[7], pg_temp.answers('sometimes')) = 'invalid_answers', '4c: unknown code');
  perform pg_temp.check(pg_temp.complete(v_p[7], pg_temp.answers(input_level => 0)) = 'invalid_level', '4d: level 0');
  perform pg_temp.check(pg_temp.complete(v_p[7], pg_temp.answers(input_level => 7.5)) = 'invalid_level', '4e: level over 7');
  perform pg_temp.check(pg_temp.complete(v_p[7], pg_temp.answers(input_level => 2.455)) = 'invalid_level', '4e2: three decimals');
  perform pg_temp.check(pg_temp.complete(v_p[7], pg_temp.answers() || '{"playtomic_level": "2"}') = 'invalid_answers', '4f: level as text');
  perform pg_temp.check(pg_temp.complete(v_p[7], pg_temp.answers() || '{"walls": 2}') = 'invalid_answers', '4h: code as number');
  perform pg_temp.check(
    not exists (select 1 from public.player_levelling where player_id = v_p[7])
    and not exists (select 1 from public.rating_events where player_id = v_p[7])
    and (select mm_rating from public.players where id = v_p[7]) is null,
    '4: nothing written');
  raise notice 'CHECK 4 ok: invalid_answers';

  -- ── 5. Walls start: 1.0 / 1.5 / 2.0 / 2.5, σ 1.0, level untouched ─────────
  perform pg_temp.check(pg_temp.complete(v_p[8],  pg_temp.answers('lets_go')) = 'ok', '5a');
  perform pg_temp.check(pg_temp.complete(v_p[9],  pg_temp.answers('slow_back_wall')) = 'ok', '5b');
  perform pg_temp.check(pg_temp.complete(v_p[10], pg_temp.answers('back_wall_not_corners')) = 'ok', '5c');
  perform pg_temp.check(pg_temp.complete(v_p[11], pg_temp.answers('corners')) = 'ok', '5d');
  perform pg_temp.check(
    (select array_agg(p.mm_rating order by p.name) from public.players p where p.id = any(v_p[8:11]))
      = array[1.0, 1.5, 2.0, 2.5]::numeric[],
    '5e: walls starts');
  perform pg_temp.check(
    (select bool_and(p.mm_sigma = 1.0 and p.playtomic_level is null
                     and p.mm_rating_updated_at is not null and p.mm_rating <= 3.0)
       from public.players p where p.id = any(v_p[8:11])),
    '5f: σ 1.0, level unchanged, within the 3.0 cap');
  select * into v_row from public.player_levelling where player_id = v_p[11];
  perform pg_temp.check(
    v_row.start_source = 'walls' and v_row.start_mu = 2.5 and v_row.start_sigma = 1.0
    and v_row.playtomic_level is null and v_row.walls = 'corners' and v_row.years_playing = 'under_1y',
    '5g: stored answers');
  perform pg_temp.check(not private.needs_levelling(v_p[11]), '5i: a walls start counts as a level');
  select * into v_row from public.rating_events where player_id = v_p[11];
  perform pg_temp.check(
    v_row.kind = 'levelling' and v_row.tournament_id is null and v_row.prior_mu = 0
    and v_row.prior_sigma = 0.7 and v_row.proposed_delta = 0 and v_row.applied_delta = 2.5
    and not v_row.flagged and v_row.breakdown = '{"source": "walls"}',
    '5h: audit row');
  raise notice 'CHECK 5 ok: walls starts';

  -- ── 6. Playtomic start: as entered, σ 0.7, no cap ─────────────────────────
  perform pg_temp.check(
    pg_temp.complete(v_p[12], pg_temp.answers('corners', 1.0) || '{"prefilled": "yes"}') = 'ok', '6a');
  perform pg_temp.check(pg_temp.complete(v_p[13], pg_temp.answers('lets_go', 6.5)) = 'ok', '6b');
  select * into v_row from public.players where id = v_p[12];
  perform pg_temp.check(
    v_row.mm_rating = 1.0 and v_row.mm_sigma = 0.7 and v_row.playtomic_level = 1.0
    and v_row.playtomic_updated_at is not null,
    '6c: 1.0 taken as entered, profile level set');
  perform pg_temp.check(
    (select mm_rating = 6.5 from public.players where id = v_p[13]), '6d: no cap on Playtomic');
  select * into v_row from public.player_levelling where player_id = v_p[12];
  perform pg_temp.check(
    v_row.start_source = 'playtomic' and v_row.playtomic_level = 1.0,
    '6e: stored; a prefilled key from an older client is ignored');
  perform pg_temp.check(
    (select breakdown = '{"source": "playtomic"}' from public.rating_events where player_id = v_p[12]),
    '6f: audit source');
  raise notice 'CHECK 6 ok: Playtomic starts';

  -- ── 7. Overwrites a self_reset start; audit keeps the prior ───────────────
  -- p[4]'s level is cleared, so the gate holds them; their self_reset μ stays the prior.
  update public.players set playtomic_level = null where id = v_p[4];
  perform pg_temp.check(pg_temp.complete(v_p[4], pg_temp.answers('slow_back_wall')) = 'ok', '7a');
  select * into v_row from public.rating_events where player_id = v_p[4] and kind = 'levelling';
  perform pg_temp.check(
    v_row.prior_mu = 2.0 and v_row.prior_sigma = 0.7 and v_row.applied_delta = -0.5, '7b: prior kept');
  perform pg_temp.check(
    (select mm_rating = 1.5 and playtomic_level is null from public.players where id = v_p[4]),
    '7c: start overwritten, profile level kept');
  raise notice 'CHECK 7 ok: self_reset overwritten';

  -- ── 8. already_levelled, not_needed ───────────────────────────────────────
  perform pg_temp.check(pg_temp.complete(v_p[8], pg_temp.answers('corners')) = 'already_levelled', '8a');
  perform pg_temp.check(
    (select count(*) from public.rating_events where player_id = v_p[8]) = 1
    and (select mm_rating = 1.0 from public.players where id = v_p[8]),
    '8b: second call writes nothing');
  perform pg_temp.check(pg_temp.complete(gen_random_uuid(), pg_temp.answers()) = 'not_needed', '8c: no player row');
  raise notice 'CHECK 8 ok: already_levelled / not_needed';

  -- ── 8a. A player with a level answers only: no start, no rating change ────
  perform pg_temp.check(pg_temp.complete(v_p[1], pg_temp.answers('corners', 5.0)) = 'ok', '8j: answers stored');
  select * into v_row from public.player_levelling where player_id = v_p[1];
  perform pg_temp.check(
    v_row.start_source = 'none' and v_row.start_mu is null and v_row.start_sigma is null
    and v_row.playtomic_level = 2.3 and v_row.walls = 'corners',
    '8k: answers only, the level on file kept, the value sent ignored');
  perform pg_temp.check(
    (select mm_rating is null and playtomic_level = 2.3 from public.players where id = v_p[1])
    and not exists (select 1 from public.rating_events where player_id = v_p[1]),
    '8l: rating and profile untouched');
  perform pg_temp.act_as(v_p[1]);
  select * into v_row from public.get_my_levelling();
  perform pg_temp.check(not v_row.needs_levelling and not v_row.questions_open, '8m: prompt closed');
  perform pg_temp.check(pg_temp.complete(v_p[1], pg_temp.answers()) = 'already_levelled', '8n: once only');
  perform pg_temp.check(not private.levelling_start_stands(v_p[1]), '8o: answers are not a start');
  raise notice 'CHECK 8a ok: answers only';

  -- ── 8b. No level but played a rated event: keeps the learned rating ───────
  -- has_played_night is "played a rated event" (event-system EV-D8): a spot in
  -- a finished King of the Court writes no rating event, so it gets a start.
  update public.players set mm_rating = 2.2, mm_sigma = 0.4 where id in (v_p[2], v_p[5]);
  perform pg_temp.check(pg_temp.complete(v_p[2], pg_temp.answers('corners', 2.6)) = 'ok', '8f: seed, with level');
  perform pg_temp.check(pg_temp.complete(v_p[5], pg_temp.answers('lets_go')) = 'ok', '8g: team event, walls');
  perform pg_temp.check(
    (select mm_rating = 2.2 and mm_sigma = 0.4 and playtomic_level = 2.6 from public.players where id = v_p[2])
    and not exists (select 1 from public.rating_events where player_id = v_p[2] and kind = 'levelling')
    and (select count(*) from public.player_levelling where player_id in (v_p[2], v_p[5])) = 2,
    '8h: seed: answers and level stored, rating untouched');
  perform pg_temp.check(
    (select mm_rating = 1.0 and mm_sigma = 1.0 and playtomic_level is null from public.players where id = v_p[5])
    and exists (select 1 from public.rating_events where player_id = v_p[5] and kind = 'levelling')
    and (select start_source = 'walls' from public.player_levelling where player_id = v_p[5]),
    '8h2: team event only: not a rated event, the walls start applies');
  perform pg_temp.check(
    not private.needs_levelling(v_p[2]) and not private.needs_levelling(v_p[5]), '8i: through the gate');
  raise notice 'CHECK 8b ok: played without a level';

  -- ── 9. Reset guard in update_my_profile (C-7) ─────────────────────────────
  -- Levelled, no played night: the profile level changes, the start stands.
  perform pg_temp.act_as(v_p[8]);
  perform public.update_my_profile('{"playtomic_level": 3.1}');
  perform pg_temp.check(
    (select playtomic_level = 3.1 and mm_rating = 1.0 from public.players where id = v_p[8])
    and not exists (select 1 from public.rating_events where player_id = v_p[8] and kind = 'self_reset'),
    '9a: levelled start stands');

  -- Answers only, no start (8a): today's reset.
  perform pg_temp.act_as(v_p[1]);
  perform public.update_my_profile('{"playtomic_level": 2.8}');
  perform pg_temp.check(
    (select mm_rating = 2.8 and mm_sigma = 0.7 from public.players where id = v_p[1])
    and exists (select 1 from public.rating_events where player_id = v_p[1] and kind = 'self_reset'),
    '9b: answers only, resets');

  -- A recorded level can't be cleared (C-8 keep): refused, nothing changes.
  begin
    perform public.update_my_profile('{"playtomic_level": 0}');
    v_err := null;
  exception when raise_exception then
    v_err := sqlerrm;
  end;
  perform pg_temp.check(
    v_err = 'level_required'
    and (select playtomic_level = 2.8 and mm_rating = 2.8 from public.players where id = v_p[1])
    and (select count(*) from public.rating_events where player_id = v_p[1] and kind = 'self_reset') = 1,
    '9c: clearing refused');

  -- Cleared after answering (only by a data fix since S7): the answers-only
  -- row is no level, so the gate holds them, and levelling replaces the row
  -- with a start.
  update public.players set playtomic_level = null where id = v_p[1];
  perform pg_temp.check(private.needs_levelling(v_p[1]), '9i: answers only is no level');
  select * into v_row from public.get_my_levelling();
  perform pg_temp.check(v_row.needs_levelling and not v_row.questions_open, '9j: gated, no prompt');
  perform pg_temp.check(pg_temp.complete(v_p[1], pg_temp.answers('slow_back_wall')) = 'ok', '9k: levels');
  select * into v_row from public.player_levelling where player_id = v_p[1];
  perform pg_temp.check(
    v_row.start_source = 'walls' and v_row.start_mu = 1.5 and v_row.walls = 'slow_back_wall'
    and v_row.playtomic_level is null
    and (select mm_rating = 1.5 from public.players where id = v_p[1])
    and (select count(*) = 1 from public.rating_events where player_id = v_p[1] and kind = 'levelling'),
    '9l: row replaced with a start');
  perform pg_temp.check(pg_temp.complete(v_p[1], pg_temp.answers()) = 'already_levelled', '9m: once only');

  -- Levelled with a played night since: today's reset.
  insert into public.rating_events (kind, player_id, prior_mu, prior_sigma, proposed_delta, applied_delta, breakdown)
  values ('tournament', v_p[9], 1.5, 1.0, 0.2, 0.2, '[]');
  perform pg_temp.act_as(v_p[9]);
  perform public.update_my_profile('{"playtomic_level": 2.4}');
  perform pg_temp.check(
    (select mm_rating = 2.4 from public.players where id = v_p[9]),
    '9d: played night resets');
  -- No level and no mm_rating: the prior falls back to 0 (prior_mu is NOT NULL).
  perform pg_temp.act_as(v_p[7]);
  perform public.update_my_profile('{"playtomic_level": 2.0}');
  perform pg_temp.check(
    (select prior_mu = 0 from public.rating_events where player_id = v_p[7] and kind = 'self_reset'),
    '9e: no-level prior');

  -- Levelled, then only a King of the Court: no rated event (event-system
  -- EV-D8), so the start stands.
  insert into public.event_teams (tournament_id, captain_id) values (v_team_t, v_p[10])
  returning id into v_team;
  insert into public.registrations (tournament_id, player_id, status, team_id)
  values (v_team_t, v_p[10], 'registered', v_team);
  perform pg_temp.act_as(v_p[10]);
  perform public.update_my_profile('{"playtomic_level": 3.3}');
  perform pg_temp.check(
    (select playtomic_level = 3.3 and mm_rating = 2.0 from public.players where id = v_p[10])
    and not exists (select 1 from public.rating_events where player_id = v_p[10] and kind = 'self_reset'),
    '9n: King of the Court only: the start stands');

  perform pg_temp.check(private.levelling_start_stands(v_p[8]), '9f: levelled, no night');
  perform pg_temp.check(not private.levelling_start_stands(v_p[9]), '9g: levelled, played since');
  perform pg_temp.check(private.levelling_start_stands(v_p[1]), '9h: levelled after clearing');
  raise notice 'CHECK 9 ok: reset guard';

  -- ── 10. RLS: members read no levelling row, not even their own ───────────
  perform pg_temp.act_as(v_p[8]);
  set local role authenticated;
  select count(*) into v_count from public.player_levelling;
  reset role;
  perform pg_temp.check(v_count = 0, '10a: member reads nothing');

  perform pg_temp.act_as(v_p[14], 'admin');
  set local role authenticated;
  select count(*) into v_count from public.player_levelling where player_id = any(v_p);
  reset role;
  perform pg_temp.check(v_count = 10, '10b: admin reads all (' || v_count || ')');

  v_err := null;
  perform pg_temp.act_as(v_p[1]);
  set local role authenticated;
  begin
    insert into public.player_levelling (player_id, years_playing, frequency, lessons, racket_sports,
                                         walls, start_source, start_mu, start_sigma)
    values (v_p[1], 'under_1y', 'few_per_month', 'none', 'none', 'corners', 'walls', 3, 1);
  exception when insufficient_privilege then v_err := 'denied';
  end;
  reset role;
  perform pg_temp.check(v_err = 'denied', '10c: no direct write');

  set local role authenticated;
  v_err := null;
  begin
    perform private.needs_levelling(v_p[1]);
  exception when insufficient_privilege then v_err := 'denied';
  end;
  reset role;
  perform pg_temp.check(v_err = 'denied', '10d: private helpers closed');
  raise notice 'CHECK 10 ok: RLS and grants';

  -- ── 11. admin_update_player resets like a self edit (C-7, #182) ──────────
  -- 1 no level · 2 levelled, no night · 3 levelled, played since · 4 level 2.0
  with ins as (
    insert into public.players (name, status, playtomic_level)
    select 'Levelling Admin P' || g, 'active', case g when 4 then 2.0 end
      from generate_series(1, 4) g
    returning id, name
  )
  select array_agg(id order by name) into v_p from ins;
  perform pg_temp.check(pg_temp.complete(v_p[2], pg_temp.answers('back_wall_not_corners')) = 'ok', '11 setup: P2 levels');
  perform pg_temp.check(pg_temp.complete(v_p[3], pg_temp.answers('back_wall_not_corners')) = 'ok', '11 setup: P3 levels');
  insert into public.rating_events (kind, player_id, prior_mu, prior_sigma, proposed_delta, applied_delta, breakdown)
  values ('tournament', v_p[3], 2.0, 1.0, 0.2, 0.2, '[]');

  perform pg_temp.act_as(v_p[1]);
  v_err := null;
  begin
    perform public.admin_update_player(v_p[1], '{"playtomic_level": 2.5}');
  exception when others then v_err := sqlerrm;
  end;
  perform pg_temp.check(v_err like 'unauthorized%', '11a: members refused');

  perform pg_temp.act_as(v_p[1], 'admin');
  perform pg_temp.check(public.admin_update_player(v_p[1], '{"playtomic_level": "2.5"}'), '11b: saved');
  select * into v_row from public.rating_events where player_id = v_p[1] and kind = 'admin_edit';
  perform pg_temp.check(
    (select playtomic_level = 2.5 and mm_rating = 2.5 and mm_sigma = 0.7
       from public.players where id = v_p[1])
    and v_row.prior_mu = 0 and v_row.prior_sigma = 0.7 and v_row.applied_delta = 2.5,
    '11c: no level to 2.5 resets, prior 0');
  perform pg_temp.check(not private.needs_levelling(v_p[1]), '11d: through the gate');

  perform public.admin_update_player(v_p[1], '{"playtomic_level": 2.5, "name": "Levelling Admin P1"}');
  perform public.admin_update_player(v_p[1], '{"phone": "0600000000"}');
  perform pg_temp.check(
    (select count(*) = 1 from public.rating_events where player_id = v_p[1] and kind = 'admin_edit'),
    '11e: same level or no level key, no reset');

  -- Admins can't clear a recorded level either (D-21).
  begin
    perform public.admin_update_player(v_p[1], '{"playtomic_level": 0}');
    v_err := null;
  exception when raise_exception then
    v_err := sqlerrm;
  end;
  perform pg_temp.check(
    v_err = 'level_required'
    and (select playtomic_level = 2.5 and mm_rating = 2.5 from public.players where id = v_p[1])
    and (select count(*) = 1 from public.rating_events where player_id = v_p[1] and kind = 'admin_edit'),
    '11f: clearing refused');

  perform public.admin_update_player(v_p[2], '{"playtomic_level": 3.0}');
  perform pg_temp.check(
    (select playtomic_level = 3.0 and mm_rating = 2.0 and mm_sigma = 1.0 from public.players where id = v_p[2])
    and not exists (select 1 from public.rating_events where player_id = v_p[2] and kind = 'admin_edit'),
    '11g: levelled start stands');

  perform public.admin_update_player(v_p[3], '{"playtomic_level": 3.0}');
  perform pg_temp.check(
    (select mm_rating = 3.0 and mm_sigma = 0.7 from public.players where id = v_p[3])
    and exists (select 1 from public.rating_events where player_id = v_p[3] and kind = 'admin_edit'),
    '11h: played night resets');

  perform public.admin_update_player(v_p[4], '{"playtomic_level": 2.2, "adjustment": 1}');
  perform pg_temp.check(
    (select playtomic_level = 2.2 and mm_rating = 2.2 from public.players where id = v_p[4]),
    '11i: a legacy adjustment key is ignored');
  perform public.admin_update_player(v_p[4], '{"phone": "0600000001"}');
  perform pg_temp.check(
    (select playtomic_level = 2.2 from public.players where id = v_p[4]),
    '11j: other edits leave the level');
  raise notice 'CHECK 11 ok: admin level edit';

  raise notice 'levelling: all checks passed';
end $$;

rollback;
