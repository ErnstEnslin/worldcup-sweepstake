# World Cup 2026 Office Sweepstake

[![CI](https://github.com/ErnstEnslin/worldcup-sweepstake/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ErnstEnslin/worldcup-sweepstake/actions/workflows/ci.yml)

[View the leaderboard](https://worldcup-sweepstake-ecru-one.vercel.app/) · [Browse matches](https://worldcup-sweepstake-ecru-one.vercel.app/matches) · [Explore teams](https://worldcup-sweepstake-ecru-one.vercel.app/picks)

A read-only archive of a 22-player office sweepstake covering 48 teams and 104 matches.
Each participant drafted four teams, one per pot. The leaderboard breaks down each
score by team, using football aliases to protect participant identities.

![Final standings with The Overlap on 85 points, The Anchor on 74 and The Enforcer on 66](docs/images/standings.jpg)

## From match results to points

The original ESPN integration collected results and match events during the tournament.
The [scoring rules](lib/poller/scoring.ts) award points for results and knockout progress,
then apply a pot multiplier. Penalty shoot-outs count as draws and winning the final
earns no separate championship bonus. The [calculations](lib/poller/calculate.ts)
run independently of database access.

The [final report](https://worldcup-sweepstake-ecru-one.vercel.app/matches/760517)
shows the winning goal in extra time alongside the teams’ attacking statistics.

![Spain’s 1–0 win over Argentina with the score progression, event feed and shot comparison](docs/images/final.jpg)

## Production Lighthouse snapshot

| Page | Device | Performance | Accessibility | Best practices | SEO |
| --- | --- | ---: | ---: | ---: | ---: |
| Leaderboard | Mobile | 98 | 100 | 100 | 100 |
| Matches | Mobile | 96 | 100 | 100 | 100 |
| Teams | Mobile | 98 | 100 | 100 | 100 |
| Final report | Mobile | 100 | 100 | 100 | 100 |
| Leaderboard | Desktop | 100 | 100 | 100 | 100 |

One Lighthouse 13.9.1 lab run per page and device on 30 December 2026, using
Edge against production commit [9fcaa71](https://github.com/ErnstEnslin/worldcup-sweepstake/commit/9fcaa7170d2ff8e533193233bb01f4b25910728f).
Scores vary by run. Automated checks cover only part of accessibility and do
not measure real-user performance.

**Stack** · Next.js App Router · TypeScript · Supabase (PostgreSQL) · Vercel · ESPN's unofficial API.

## How it works

```
External scheduler (retired) ──> GET /api/poll (Bearer POLL_SECRET)
                   │ lib/poller/index.ts
                   │  1. sweep ESPN scoreboard (one call, whole tournament window)
                   │  2. per finished match: summary fetch → events, box-score stats, xG
                   │  3. recompute team_stats (results, cards, furthest stage, points)
                   │  4. recompute standings (sum of each player's four teams + breakdown)
                   ▼
                Supabase ──> server components (read-only anon key, RLS)
```

- `lib/poller/espn.ts` maps ESPN's shapes back onto API-Football-style codes
  (`FT`, `1H`, …) so the frontend stayed unchanged through the API migration.
- xG is derived from each keeper's xGC (= the opponent's xG) and only stored when
  both sides resolve — see `expectedGoalsByTeam`.
- The scoring panel and calculations share the rules in `lib/poller/scoring.ts`.

### Data boundaries

Server components read through [the archive queries](lib/archive.ts) using
explicit columns and the anonymous client. A missing match returns a 404.
Query failures reach the retry screen. Regenerate [database types](lib/database.types.ts)
from the public schema with Supabase after schema changes. Zod validates JSON
breakdowns and match statistics at runtime. [Awards](lib/awards.ts) are derived
without database access.

The retired poller validates provider payloads in [contracts](lib/poller/contracts.ts).
Its coordinator maps teams and passes data to [pure calculations](lib/poller/calculate.ts).
The [repository](lib/poller/repository.ts) handles privileged database operations.
Errors stop the workflow. Separate API calls can commit independently, so a failed
cycle may leave partial updates. Keep polling and write scripts disabled on the archive.

## Environment variables

| Variable | Used by | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | frontend + poller | project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | frontend | read-only via RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | poller/scripts | write access, server-only |
| `POLL_SECRET` | `/api/poll` | historical scheduler token, leave unset for the archive |
| `API_FOOTBALL_KEY` | `scripts/seed.ts` only | legacy — one-time seeding, not needed at runtime |

## Archive privacy

The external scheduler is retired. The poll endpoint requires a non-empty
server-side secret. Leave it unset for the archive. Public reads need only
the project URL and anonymous key. Never put privileged credentials in a
preview or browser bundle.

[Archive privacy migration](supabase/migrations/20261229000100_archive_privacy.sql)
is a separate database operation. Merging this branch does not run it.

1. Verify a restricted, encrypted backup of the original results and its recovery key.
   Keep both outside Git. Confirm 22 participants, 88 picks and 22 standings.
2. After owner approval, apply the migration once in the sweepstake project.
   The transaction randomly replaces names with football aliases. It leaves IDs,
   scores, selections and RLS policies intact. Replaying preserves existing aliases.
3. Check the leaderboard, awards and Teams page against the original totals.
   Confirm anonymous and authenticated roles can read player IDs and aliases
   but cannot read combination signatures or creation times. Check write and
   sequence privileges through the catalogue. Never test mutations on the archive.
4. Review cached pages and historical deployments separately. Picks and ranks
   can identify participants to people who know the competition. Treat the
   archive as pseudonymised. A code rollback cannot restore original names.

Grants are scoped to existing archive tables and sequences. Review privileges
explicitly for future objects because default grants can be broader.

## Archive integrity

The [integrity migration](supabase/migrations/20261229172228_archive_integrity.sql) targets the existing 2026 schema.
It requires the original picks foreign key, player/pot uniqueness and ESPN event
index. The migrations in this repository are incremental and do not create a
fresh database.

- Assigned pots range from 1 to 4. Each player can pick a team only once.
  The composite foreign key keeps each selection in its team's assigned pot.
  A team without a pot cannot be picked. Deleting a team still cascades to its picks.
- Known opponents must differ. A recorded winner must be one of them, including
  when a shootout follows a draw. Recorded goals and cards cannot be negative.
- ESPN event IDs are unique when present. The unique constraint replaces the
  existing lookup index. Unknown IDs and unrecorded statistics may stay null.

Run `npm ci` and `npm run test:db` with Node 24. The [local tests](tests/archive-integrity.test.mjs)
use PGlite, a synthetic subset of the original schema and no hosted credentials.
They cover valid history, invalid writes, cascading deletes and transaction rollback.

### Applying the migration

Merging or previewing the app does not apply SQL. Before an approved rollout,
verify a fresh private backup and run the [read-only preflight](supabase/checks/archive-integrity.sql).
Expect 48 teams, 88 picks and 104 matches with zero discrepancies. Review any
difference before continuing. Apply the integrity migration once in a quiet
window because constraint validation locks tables. It performs no data updates.
If any step fails, PostgreSQL rolls back the entire statement. After success,
repeat the preflight and compare the leaderboard and match totals with the backup.
Reverting the app does not revert constraints.

## Continuous integration

[CI](.github/workflows/ci.yml) runs on pull requests targeting main and pushes
to main. The Ubuntu runner has read-only repository access. It caches npm
downloads and installs the lockfile with Node 24. Reproduce the checks with:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run test:db
npm run build
```

[Regression tests](tests/archive.test.ts) exercise scoring and shared ranks,
ESPN transformations and rejection of unauthorised polling requests. The
database tests use an isolated in-memory PostgreSQL instance. CI uses no
hosted credentials, never polls ESPN and never applies migrations. Only the
build receives placeholder public configuration. Use the environment variables
above for a working local dashboard.

[Backend tests](tests/backend.test.ts) cover calculations, awards, provider
validation and mocked archive reads. ESLint checks application code and
scripts without a suppression file.

## Scripts

```bash
npm run dev            # local dev
npm run poll           # run one poll cycle locally (uses .env.local)
npm run seed           # one-time: seed teams/players/picks (legacy API-Football)
npm run espn:map       # build the ESPN ↔ team-id crosswalk (teams.espn_id)
npm run espn:backfill  # re-fetch summaries for finished matches
npm run espn:xg-probe  # inspect ESPN's xG/leaders payload for a match
```

The poller is quiet outside match windows: it only spends calls when a match is
live, imminent (45 min before kickoff), recent (3 h after), or has unfetched stats.

## Pages

- `/` shows the final standings, individual team contributions, awards and scoring rules. The podium only appears after a completed final with three unambiguous podium places. The table retains shared ranks.
- `/matches` features the final and groups remaining results by stage. Dates use South African Standard Time.
- `/matches/[id]` shows score progression, events and side-by-side statistics. The Statistics link jumps past the event feed on smaller screens.
- `/picks` lists teams, owners and records in sweepstake order. The champions banner uses the final winner independently of the points ranking.

The archive uses dynamic server rendering. Four AI-generated WebP stadium illustrations in `public/` are decorative and do not identify actual venues. The theme defaults to dark and remembers an explicit choice.

## Visual checks

Use the public read configuration above and run `npm run dev`. Check desktop and narrow mobile layouts in both themes. The podium plays once per tab session. Replay during the reveal should restart cleanly. Reduced motion shows the final scores immediately and hides Replay.

Check 22 standings, 104 matches including the featured final, and 48 teams. Compare the extra-time final with the ten-goal third-place match. Verify the statistics jump, return link, long owner lists and keyboard navigation. These checks need no polling credentials or database writes.

## Licence

The original software is available under the [MIT licence](LICENSE). Tournament and ESPN-derived data, participant records and aliases, stadium imagery, screenshots and third-party material are outside the grant. See [licence scope](LICENSE-SCOPE.md) for details.
