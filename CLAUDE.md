# CLAUDE.md

## Code Style

- Reserve comments for complex or critical code only. When writing one, be succinct and factual — no narration of what the code does.
- Keep functions short and single-purpose.
- Prefer named arguments (destructured objects) over positional parameters.
- Prefer pure functions and immutability.
- Refactor as you work. If you spot repeated code, create a task to de-duplicate it with a clean extraction rather than leaving it.
- Older bugs found while working or in review, outside the PR's scope: open a GitHub issue (labels `bug`, `found-in-review`) and link it from the PR, rather than noting it only in the PR or a PLAN log. Issues are public: no player names, emails or IDs.

## Tests

- Call data hooks in the page or container and pass the result down as props. Shared list, row and card components take props only: a hook added inside one breaks every screen test that renders it.
- Screen tests mock data hooks with the shared stand-ins in `src/test/` (`vi.mock('<path>/useX', () => import('<path>/test/xMock'))`). A new data hook used on a screen gets a stand-in there, rather than a mock in each test.

## Plans in docs/

- `docs/<project>/` holds how the work is designed and broken down: PLAN (tasks, how to do them), DESIGN, CONTRACTS, DECISIONS.
- Project status is tracked outside the repo. Don't add state columns, "Resume here" sections or progress log entries to a plan. A PR updates a plan only when the design, the task breakdown or a decision changes.

## UI and Design System

See `docs/design-system/` (TOKENS.md for tokens, PLAN.md for what's being built).

- Build UI from `src/components/ui` first. Check what exists before writing markup for an alert, badge, button, empty state, row or card header.
- If a ui component doesn't fit, add the variant or prop to the component. Don't hand-roll a copy in the feature.
- Keep `className` on ui components to layout, and use it sparingly. When the same class keeps appearing on a component across features (`w-full`, `flex-1`, a fixed margin), bring it into the component as a prop or a layout component instead of repeating it.
- Colours come from `lob-*` tokens: `lob-success`, `lob-warning`, `lob-danger`, `lob-info` (with `-light`, `-soft`, `-border`, `-on-dark`, `-solid`, `-strong`), plus `lob-well`, `lob-line`, `lob-line-strong`, and the decorative `lob-gold`, `lob-silver`, `lob-bronze`, `lob-gender-f`, `lob-gender-m`. Never raw Tailwind palette classes (`text-red-600`, `bg-amber-50`) or hex literals (`bg-[#…]`).
- Every `<button>` lives in `src/components/ui`. `npm run design:check` (in CI) fails on any hand-built `<button>` elsewhere, and on any raw palette class or arbitrary colour (`bg-[#…]`) in `src/`. Small secondary text uses `.caption`; the check also fails on `text-xs` with `lob-muted` / `lob-muted-light` outside `src/components/ui`.
- The Tailwind theme only has the `lob-*` colours (plus `white`, `black`, `transparent`, `current`, `inherit`), so a raw palette class renders nothing. `npm run lint` fails on a class Tailwind doesn't generate inside a `className` (`tailwindcss/no-custom-classname`; classes defined in `src/**/*.css` count as known). It doesn't read class strings kept in constants: `design:check` catches raw colours there, but not typos, so keep class constants short and check them in the gallery.
- Ui components don't carry their own spacing. The parent or a layout component (`ActionRow`, `space-y-*`) places them.
- Need a colour or size with no token? Add the token to `tailwind.config.js` and TOKENS.md in the same PR rather than using a raw value.

### Admin actions on behalf of others

- Admins keep the power to act for any player. Wherever an admin picks a player other than themselves (captain, partner, registrant, payer), make it unmistakable who was picked.
- Name the chosen player in the form, and confirm with `useConfirmOnBehalf` (`src/lib/confirmOnBehalf.ts`), restating who and what, before the write. Never default silently to someone else.

## Database Migrations

- Never apply a migration to production before its PR has been code reviewed and merged. This applies to every developer and agent, with no exceptions for urgency.
- Production migrations run only from `main` after merge, via `npm run release` (which runs `npx supabase db push --remote`; see CONTRIBUTING.md, "Releasing to production"). Agents never run it: it needs a person at a terminal.
- Do not write to the production database by any other route either: no `apply_migration` or write SQL through the Supabase MCP, and no SQL in the dashboard. Read-only queries are fine. The one exception is the Jon-run path below.
- Before review, test migrations locally only (`npm run db:reset`, or `npx supabase migration up`, plus any script in `supabase/tests/`).

### One-off data fixes and player information

The repo is public. Anything committed, pushed, or put in a PR title, description or comment is visible to everyone, including edit history, and can't be fully removed afterwards.

- One-off data fixes (merging duplicates, repointing rows, cleaning up a single player or team) are not migrations. Do not write them as migration files.
- Never commit, push, or put in a PR any SQL, comment, test fixture or description that names players or contains their emails or IDs. This applies to migrations too, if they would expose player information.
- For these, draft the SQL in the scratchpad, rehearse it locally in a rolled-back transaction, and hand it to **Jon**, who runs it directly against production. Never run it yourself.
- It must be Jon, not another developer: Jon is the most qualified to review the SQL by hand, and that human review replaces the PR review for these changes.
- Give Jon the SQL with a short summary of what it changes and the checks you ran. Keep names out of anything that gets committed.
