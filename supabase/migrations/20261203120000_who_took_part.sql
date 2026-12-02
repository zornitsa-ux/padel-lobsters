-- ============================================================================
-- Who took part in an event (docs/event-system C-15, EV-D22, EV-D23).
-- The raffle and the Oscars read the registrations, so after a Replace the
-- no-show stayed in the draw and the vote, and a sub who played was in
-- neither. One rule now: registered and not a no-show, plus every member in
-- the event's matches. Guests are always out. The raffle draw, its
-- ineligible list, casting a vote and the Oscars admin's voters and turnout
-- read private.event_participants.
-- Grants are unchanged (create or replace keeps them).
-- ============================================================================

create function private.event_participants(input_tournament_id uuid)
returns table(player_id uuid)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select x.player_id
    from (
      select r.player_id
        from public.registrations r
       where r.tournament_id = input_tournament_id
         and r.status = 'registered'
         and r.no_show_at is null
      union
      select unnest(m.team1_ids || m.team2_ids)
        from public.matches m
       where m.tournament_id = input_tournament_id
    ) x
    join public.players p on p.id = x.player_id
   where p.status is distinct from 'guest'
$function$;
revoke all on function private.event_participants(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_draw_raffle_winners(input_tournament_id uuid, input_num_winners integer, input_prizes text[] DEFAULT NULL::text[])
 RETURNS SETOF raffle_winners
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_t_date   date;
  v_t_name   text;
  v_cooldown int;
  v_picked   uuid[];
  v_pid      uuid;
  v_prize    text;
  v_idx      int;
  v_row      public.raffle_winners%rowtype;
  v_n        int;
BEGIN
  SET LOCAL statement_timeout = '15s';
  PERFORM public.require_admin();
  IF input_tournament_id IS NULL THEN RETURN; END IF;

  SELECT date, name INTO v_t_date, v_t_name
    FROM public.tournaments WHERE id = input_tournament_id;
  IF v_t_date IS NULL THEN RETURN; END IF;

  SELECT coalesce(raffle_cooldown_tournaments, 2) INTO v_cooldown
    FROM public.settings WHERE id = 1;
  v_cooldown := coalesce(v_cooldown, 2);
  v_n := greatest(coalesce(input_num_winners, 1), 0);
  IF v_n = 0 THEN RETURN; END IF;

  -- Compute the eligible pool and pick the winners in one shot.
  SELECT array_agg(player_id) INTO v_picked
    FROM (
      SELECT r.player_id
        FROM (
          SELECT r.player_id
            FROM private.event_participants(input_tournament_id) r
           WHERE NOT public.is_deleted_player(r.player_id)
             -- admin removed them from this tournament's draw
             AND NOT EXISTS (
               SELECT 1 FROM public.raffle_exclusions x
                WHERE x.tournament_id = input_tournament_id
                  AND x.player_id = r.player_id
             )
             -- already won this tournament's raffle
             AND NOT EXISTS (
               SELECT 1 FROM public.raffle_winners w
                WHERE w.player_id = r.player_id
                  AND w.tournament_id = input_tournament_id
             )
             -- cooldown: a prior win with fewer than v_cooldown tournaments since
             AND NOT EXISTS (
               SELECT 1 FROM public.raffle_winners w
                WHERE w.player_id = r.player_id
                  AND w.won_at_date < v_t_date
                  AND (
                    SELECT count(*) FROM public.tournaments t
                     WHERE t.date > w.won_at_date AND t.date < v_t_date
                  ) + coalesce(w.cooldown_offset, 0) < v_cooldown
             )
        ) r
       ORDER BY random()
       LIMIT v_n
    ) picked;

  IF v_picked IS NULL THEN RETURN; END IF;

  v_idx := 1;
  FOREACH v_pid IN ARRAY v_picked LOOP
    v_prize := NULL;
    IF input_prizes IS NOT NULL AND v_idx <= array_length(input_prizes, 1) THEN
      v_prize := input_prizes[v_idx];
    END IF;
    v_idx := v_idx + 1;

    INSERT INTO public.raffle_winners
      (player_id, tournament_id, won_at_date, tournament_label, cooldown_offset, prize)
    VALUES
      (v_pid, input_tournament_id, v_t_date, v_t_name, 0, v_prize)
    RETURNING * INTO v_row;
    RETURN NEXT v_row;
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_get_raffle_ineligible(input_tournament_id uuid)
 RETURNS TABLE(player_id uuid, reason text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_t_date   date;
  v_cooldown int;
BEGIN
  SET LOCAL statement_timeout = '15s';
  PERFORM public.require_admin();
  IF input_tournament_id IS NULL THEN RETURN; END IF;

  SELECT date INTO v_t_date FROM public.tournaments WHERE id = input_tournament_id;
  IF v_t_date IS NULL THEN RETURN; END IF;

  SELECT coalesce(raffle_cooldown_tournaments, 2) INTO v_cooldown
    FROM public.settings WHERE id = 1;
  v_cooldown := coalesce(v_cooldown, 2);

  RETURN QUERY
    SELECT DISTINCT r.player_id,
      CASE
        WHEN EXISTS (
          SELECT 1 FROM public.raffle_winners w
           WHERE w.player_id = r.player_id
             AND w.tournament_id = input_tournament_id
        ) THEN 'won_here'
        ELSE 'cooldown'
      END AS reason
      FROM private.event_participants(input_tournament_id) r
     WHERE (
         EXISTS (
           SELECT 1 FROM public.raffle_winners w
            WHERE w.player_id = r.player_id
              AND w.tournament_id = input_tournament_id
         )
         OR EXISTS (
           SELECT 1 FROM public.raffle_winners w
            WHERE w.player_id = r.player_id
              AND w.won_at_date < v_t_date
              AND (
                SELECT count(*) FROM public.tournaments t
                 WHERE t.date > w.won_at_date AND t.date < v_t_date
              ) + coalesce(w.cooldown_offset, 0) < v_cooldown
         )
       );
END $function$
;

CREATE OR REPLACE FUNCTION public.lobster_oscars_cast_vote(input_category_id uuid, input_target_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE
  v_voter_id uuid;
  v_session_id uuid;
  v_tournament_id uuid;
  v_started_at timestamptz;
  v_closed_at timestamptz;
  v_voter_registered boolean;
  v_target_registered boolean;
  v_existed boolean;
BEGIN
  v_voter_id := auth.uid();
  IF v_voter_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING errcode = 'P0001';
  END IF;
  IF v_voter_id = input_target_id THEN RETURN 'self_vote'; END IF;
  SELECT c.session_id, s.tournament_id, s.started_at, s.closed_at
    INTO v_session_id, v_tournament_id, v_started_at, v_closed_at
    FROM public.lobster_oscars_categories c
    JOIN public.lobster_oscars_sessions s ON s.id = c.session_id
   WHERE c.id = input_category_id;
  IF v_session_id IS NULL THEN RETURN 'invalid_category'; END IF;
  IF v_started_at IS NULL THEN RETURN 'not_started'; END IF;
  IF v_closed_at IS NOT NULL THEN RETURN 'closed'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM private.event_participants(v_tournament_id) x WHERE x.player_id = v_voter_id
  ) INTO v_voter_registered;
  IF NOT v_voter_registered THEN RETURN 'voter_not_registered'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM private.event_participants(v_tournament_id) x WHERE x.player_id = input_target_id
  ) AND NOT public.is_deleted_player(input_target_id) INTO v_target_registered;
  IF NOT v_target_registered THEN RETURN 'invalid_target'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.lobster_oscars_votes
     WHERE category_id = input_category_id AND voter_id = v_voter_id
  ) INTO v_existed;
  INSERT INTO public.lobster_oscars_votes (category_id, voter_id, target_id)
  VALUES (input_category_id, v_voter_id, input_target_id)
  ON CONFLICT (category_id, voter_id) DO UPDATE
    SET target_id = EXCLUDED.target_id, updated_at = now();
  RETURN CASE WHEN v_existed THEN 'updated' ELSE 'voted' END;
END
$function$;

CREATE OR REPLACE FUNCTION public.lobster_oscars_admin_get_category_voters(input_category_id uuid)
 RETURNS TABLE(player_id uuid, player_name text, voted boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE v_tournament_id UUID;
BEGIN
  PERFORM public.require_admin();
  SELECT s.tournament_id INTO v_tournament_id
    FROM public.lobster_oscars_categories c
    JOIN public.lobster_oscars_sessions s ON s.id = c.session_id
   WHERE c.id = input_category_id;
  IF v_tournament_id IS NULL THEN RETURN; END IF;
  RETURN QUERY
    SELECT p.id, p.name,
           EXISTS(SELECT 1 FROM public.lobster_oscars_votes v WHERE v.category_id = input_category_id AND v.voter_id = p.id) AS voted
      FROM public.players p
      JOIN private.event_participants(v_tournament_id) x ON x.player_id = p.id
     ORDER BY EXISTS(SELECT 1 FROM public.lobster_oscars_votes v
                      WHERE v.category_id = input_category_id AND v.voter_id = p.id) DESC, p.name ASC;
END; $function$
;

CREATE OR REPLACE FUNCTION public.lobster_oscars_admin_get_stats(input_tournament_id uuid)
 RETURNS TABLE(category_id uuid, category_name text, category_icon text, display_order integer, votes_count bigint, total_participants bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE v_session_id UUID; v_total_participants BIGINT;
BEGIN
  PERFORM public.require_admin();
  SELECT s.id INTO v_session_id FROM public.lobster_oscars_sessions s WHERE s.tournament_id = input_tournament_id;
  IF v_session_id IS NULL THEN RETURN; END IF;
  SELECT count(*) INTO v_total_participants FROM private.event_participants(input_tournament_id);
  RETURN QUERY
    SELECT c.id, c.name, c.icon, c.display_order, COALESCE(vc.cnt, 0::BIGINT), v_total_participants
      FROM public.lobster_oscars_categories c
      LEFT JOIN (SELECT v.category_id, count(*) AS cnt FROM public.lobster_oscars_votes v GROUP BY v.category_id) vc
        ON vc.category_id = c.id
     WHERE c.session_id = v_session_id ORDER BY c.display_order;
END; $function$
;
