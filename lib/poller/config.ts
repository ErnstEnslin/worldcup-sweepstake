// lib/poller/config.ts
export const LEAGUE_ID = 1;        // FIFA World Cup in API-Football
export const SEASON = 2026;

// Polling behaviour
export const STATS_FETCH_CAP = 8;  // max per-match card fetches per ping
                                   // (kept low so each run finishes inside
                                   //  cron-job.org's 30-second limit)
export const PRE_KICKOFF_MIN = 45; // start polling this long before kickoff
export const POST_KICKOFF_HRS = 3; // keep polling this long after kickoff

// API-Football match status codes
export const FINISHED = ["FT", "AET", "PEN"];
export const LIVE = ["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"];