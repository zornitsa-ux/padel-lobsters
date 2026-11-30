-- Event system EV9: the signup-only preset (docs/event-system DESIGN §4,
-- EV-D9). The app signs players up and runs nothing else. Solo only for now:
-- registrations key on entry_mode, so signup, waitlist, payments, transfers
-- and cancels work as for an Americano.

alter table public.tournaments
  drop constraint tournaments_format_check,
  add constraint tournaments_format_check
    check (format in ('lobster_matching', 'king_of_court', 'signup_only')),
  add constraint tournaments_signup_only_is_individual
    check (format <> 'signup_only' or entry_mode = 'individual');
