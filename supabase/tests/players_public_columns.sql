-- ============================================================================
-- players_public leaves out the birthday and the War Cry (profile-revamp C-8,
-- PF-D12), so a later rebuild of the view can't bring them back.
--
--   npm run db:test
-- ============================================================================

begin;

do $$
declare
  v_found text;
begin
  select string_agg(a.attname, ', ' order by a.attname) into v_found
    from pg_attribute a
   where a.attrelid = 'public.players_public'::regclass
     and a.attnum > 0
     and not a.attisdropped
     and a.attname in ('birthday', 'birthday_md', 'birthday_month', 'birthday_day',
                       'tagline', 'tagline_label');
  if v_found is not null then
    raise exception 'players_public exposes removed columns: %', v_found;
  end if;
end $$;

rollback;
