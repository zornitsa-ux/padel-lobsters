# Usage analytics: plan

Status is tracked outside the repo; this plan holds the work breakdown and how
to do it.

**Goal.** Know which pages members open and which they don't, and give them a
findable way to say what's missing. Counts only: no member identity, never who
looked at whom.

**Constraints**

- No member IDs, names or emails reach Vercel. IDs in paths are collapsed.
- The G5b signed-out funnel ([growth PLAN, G5b](../growth/PLAN.md)) keeps
  reading the same: signed-out views keep their paths, signed-in views are
  kept apart.
- Invite links stay out of the repo. They live in `settings`, editable in
  Group settings.

---

## Tasks

| #   | Task                    | What ships                                                                                                                                                                                                                             |
| --- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UA1 | Signed-in page views    | `PageAnalytics` (was `GuestAnalytics`) mounts for everyone once the session settles. `beforeSend` sends signed-out funnel views as before, and signed-in views under `/m`, with IDs collapsed and your own profile as `/community/me`. |
| UA2 | "Idea or problem?" link | Migration: `settings.feedback_link`, members only. Group settings gets the field. Account's Help section shows the row when the link is set; it opens the WhatsApp feedback group.                                                     |

One branch, one PR: both are small.

## UA1: what gets sent

`pageView({ url, signedIn, ownId })` (`src/features/growth/pageView.ts`)
returns the URL to send, or null to send nothing:

| Visitor    | Path                                 | Sent                          |
| ---------- | ------------------------------------ | ----------------------------- |
| Signed out | funnel page (G5b)                    | origin + path, as before      |
| Signed out | anything else                        | nothing                       |
| Signed in  | `/auth/*`                            | nothing (tokens)              |
| Signed in  | `/community/<own id>`                | `/m/community/me`             |
| Signed in  | `/community/<other id>`              | `/m/community/:id`            |
| Signed in  | `/events/<id>/results`               | `/m/events/:id/results`       |
| Signed in  | `/league/<id>/manage`                | `/m/league/:id/manage`        |
| Signed in  | `/transfer/<id>`                     | `/m/transfer/:id`             |
| Signed in  | `/community/shop`, `/league/seasons` | unchanged, with `/m` in front |

- **Kept apart by the `/m` prefix.** No route starts with `/m/`, so the funnel
  rows in Vercel (`/home`, `/events`, `/events/:id/info`) stay signed-out only.
- **IDs:** the segment after `/community`, `/events`, `/league` and
  `/transfer` is `:id`, unless it's a fixed child (`shop`, `seasons`). Any
  other segment that looks like a UUID or a number is `:id` too, so a new
  route can't leak one.
- Query string, hash and a trailing slash are dropped, as in G5b.
- The signed-in check and own ID are read through refs set during render, so
  the view right after signing in or out is already sorted correctly.

**Bundle.** The chunk (about 1.5 KB gzip) now loads for members too, after the
session settles, off the first paint.

**Event limit (checked 5 Dec 2026).** Vercel Hobby: 50,000 events a month,
shared across the account's projects (this is the only one). Page views are
events. Over the limit there's a 3-day grace, then collection pauses; nothing
is charged. Signed-out views run at a few hundred a month. Signed-in volume
isn't known yet; about 150 members would need over 300 views each a month to
reach the limit. Check the month's total a week after release; if it's on
course for the limit, sample signed-in views rather than upgrade.

**Reading it.** Vercel → Analytics → Pages, filtered on `/m/` (with the slash: `/merch` is a route). Folded into the
monthly G5b review.

## UA2: the feedback link

- **Migration** `settings.feedback_link text default ''`. Authenticated
  members already read and admins write `settings` (table grant plus
  `settings_admin_write`); anon has column grants only, so the new column
  stays members-only with no grant change. `get_group_link` is unchanged.
- **Read** by its own query (`fetchFeedbackLink`), not in `MEMBER_COLUMNS`:
  Vercel deploys on merge, before the release adds the column, and a missing
  column in the shared settings read would break settings for every member.
  Until then the query errors and the row stays hidden. `saveSettings` takes
  `feedbackLink`.
- **Only `https://` links:** Group settings refuses anything else, and the
  Account row hides it.
- **Group settings:** a "Feedback group" invite link field under WhatsApp
  Community.
- **Account:** in Help, under The Lobster way, a row "Idea or problem?" that
  opens the link in WhatsApp. Hidden when the link is empty or signed out.
- `LinkCard` takes `href` and `external`, so the row is the standard card.

**After release:** an admin pastes the feedback group's invite link into
Group settings.

## Tests

- `pageView.test.ts`: every row of the table above, the funnel cases from
  `funnelPageView.test.ts`, UUID and numeric IDs, own vs other profile.
- Settings: the Account row shows only with a link; Group settings saves
  `feedbackLink` without touching the other fields.
- `npm run db:types`, `db:grants:check` (unchanged expected).
