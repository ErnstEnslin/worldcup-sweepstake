// scripts/espn-backfill.ts
//
// One-time cutover helper. Repeatedly runs the poller until every finished
// match has had its rich stats + events fetched. Run:  npm run espn:backfill
//
// (STATS_FETCH_CAP limits each run, so we loop. ESPN has no quota; a small pause
//  between runs keeps things polite.)

import { runPoll } from "../lib/poller";

(async () => {
  for (let i = 1; i <= 40; i++) {
    const r: any = await runPoll();
    console.log(`run ${i}:`, r);

    if (r.polled === false) break; // nothing left to do (activityDue false)
    const noWork =
      (r.detailsProcessed ?? 0) === 0 &&
      (r.matchesUpdated ?? 0) === 0 &&
      (r.matchesInserted ?? 0) === 0;
    if (noWork) break;

    await new Promise((res) => setTimeout(res, 600));
  }
  console.log("\nBackfill complete.");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
