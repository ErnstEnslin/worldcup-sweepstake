// lib/poller/config.ts

// ---- ESPN hidden API (no key required) ----
export const ESPN_LEAGUE = "fifa.world";
export const ESPN_SCOREBOARD =
  `https://site.api.espn.com/apis/site/v2/sports/soccer/${ESPN_LEAGUE}/scoreboard`;
export const ESPN_SUMMARY =
  `https://site.web.api.espn.com/apis/site/v2/sports/soccer/${ESPN_LEAGUE}/summary`;

// The tournament window (YYYYMMDD). ONE scoreboard call over this range returns
// every fixture — scheduled, live and finished — with inline goal/card events.
export const TOURNAMENT_FROM = "20260611";
export const TOURNAMENT_TO   = "20260719";

// ---- Polling behaviour ----
export const STATS_FETCH_CAP  = 8;   // max per-match summary fetches per ping
export const SUMMARY_DELAY_MS = 150; // small pause between summary calls (be polite)
export const PRE_KICKOFF_MIN  = 45;  // start polling this long before kickoff
export const POST_KICKOFF_HRS = 3;   // keep polling this long after kickoff

// Our STORED status codes stay in the API-Football family, so the whole
// frontend (LiveStrip, matches list, detail page) keeps working unchanged.
// The ESPN adapter maps ESPN's states onto these.
export const FINISHED = ["FT", "AET", "PEN"];
export const LIVE = ["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"];
