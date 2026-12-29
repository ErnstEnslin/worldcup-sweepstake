import type { TablesInsert } from "../database.types";
import {
  scoreboard, summary, type Status, type Statistic, type EventDetail,
  type LeaderBlock, type ExpectedGoalsInput,
} from "./contracts";
// lib/poller/espn.ts
//
// The ESPN adapter. It fetches from ESPN's unofficial public API and maps every
// value BACK INTO the shapes the rest of the app already expects:
//   - status  -> API-Football-style short codes ("FT", "1H", ...)
//   - events  -> { type: "Goal"|"Card", detail: "Own Goal"|"Red Card"|... }
//   - stats   -> jsonb keyed to the same strings the detail page renders
// so the frontend needs (almost) no changes.

import {
  ESPN_SCOREBOARD, ESPN_SUMMARY, TOURNAMENT_FROM, TOURNAMENT_TO,
} from "./config";

// ESPN publishes no rate-limit header; this is just a human note for the poll
// response / logs.
export let lastNote: string | null = null;

async function getJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      cache: "no-store",
      headers: {
        // A real UA avoids the occasional bot 403 on the web.api host.
        "User-Agent": "Mozilla/5.0 (compatible; wc-sweepstake/1.0)",
        Accept: "application/json",
      },
    });
    if (!res.ok) throw new Error(`ESPN ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// One call → every fixture (scheduled / live / finished) with inline events.
export async function getScoreboard() {
  const url = `${ESPN_SCOREBOARD}?limit=300&dates=${TOURNAMENT_FROM}-${TOURNAMENT_TO}`;
  const json = scoreboard.parse(await getJson(url));
  lastNote = `espn scoreboard ok (${json.events?.length ?? 0} events)`;
  return json.events ?? [];
}

// Per-match rich box score (used only for finished matches).
export async function getSummary(espnEventId: number | string) {
  return summary.parse(await getJson(`${ESPN_SUMMARY}?event=${espnEventId}`));
}

// ---- status: ESPN state/name  ->  our API-Football-style short code ----
export function espnStatus(status: Status | undefined): string {
  const state = status?.type?.state;   // "pre" | "in" | "post"
  const name = (status?.type?.name ?? "");         // e.g. STATUS_SECOND_HALF
  const detail = ((status?.type?.detail ?? "") as string).toLowerCase();

  if (state === "pre") return "NS";

  if (state === "post") {
    if (!status?.type?.completed) return "PST"; // postponed / abandoned
    if (detail.includes("pen")) return "PEN";
    if (detail.includes("aet") || detail.includes("extra") || name.includes("EXTRATIME")) return "AET";
    return "FT";
  }

  // state === "in"
  const inMap: Record<string, string> = {
    STATUS_FIRST_HALF: "1H",
    STATUS_HALFTIME: "HT",
    STATUS_SECOND_HALF: "2H",
    STATUS_END_OF_REGULATION: "2H",
    STATUS_OVERTIME: "ET",
    STATUS_FIRST_HALF_EXTRA_TIME: "ET",
    STATUS_SECOND_HALF_EXTRA_TIME: "ET",
    STATUS_EXTRA_TIME_HALF_TIME: "BT",
    STATUS_SHOOTOUT: "P",
    STATUS_PENALTIES: "P",
  };
  return inMap[name] ?? "LIVE";
}

// ESPN clock strings: "9'", "45'+4'", "90'+2'"  ->  { minute, extra }
export function parseClock(dv: string | null | undefined): { minute: number | null; extra: number | null } {
  const m = /(\d+)\s*(?:['’])?\s*(?:\+\s*(\d+))?/.exec(dv ?? "");
  if (!m) return { minute: null, extra: null };
  return { minute: Number(m[1]), extra: m[2] ? Number(m[2]) : 0 };
}

// A boxscore team's statistics[] array -> { name: numericValue }
function statMap(arr: Statistic[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of arr ?? []) {
    const v = parseFloat(String(s.displayValue).replace("%", ""));
    if (!Number.isNaN(v)) out[s.name] = v;
  }
  return out;
}
const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "0%");
const nz = (v: number | undefined) => (v == null || Number.isNaN(v) ? 0 : v);

// Build the jsonb stored in match_stats.stats, keyed to the SAME strings the
// detail page already renders (+ the richer ESPN-only rows).
export function mapTeamStats(teamStatsArr: Statistic[]): Record<string, string> {
  const s = statMap(teamStatsArr);
  const totalShots = nz(s.totalShots);
  const onTarget = nz(s.shotsOnTarget);
  const offTarget = Math.max(0, totalShots - onTarget);
  return {
    "Ball Possession": `${Math.round(nz(s.possessionPct))}%`,
    "Total Shots": String(totalShots),
    "Shots on Goal": String(onTarget),
    "Shots off Goal": String(offTarget),
    "Blocked Shots": String(nz(s.blockedShots)),
    "Corner Kicks": String(nz(s.wonCorners)),
    Offsides: String(nz(s.offsides)),
    Fouls: String(nz(s.foulsCommitted)),
    "Yellow Cards": String(nz(s.yellowCards)),
    "Red Cards": String(nz(s.redCards)),
    "Goalkeeper Saves": String(nz(s.saves)),
    "Total passes": String(nz(s.totalPasses)),
    "Passes accurate": String(nz(s.accuratePasses)),
    "Passes %": pct(nz(s.accuratePasses), nz(s.totalPasses)),
    // ---- richer ESPN-only rows ----
    Tackles: String(nz(s.totalTackles)),
    Interceptions: String(nz(s.interceptions)),
    Clearances: String(nz(s.totalClearance)),
    Crosses: String(nz(s.totalCrosses)),
    "Long Balls": String(nz(s.totalLongBalls)),
  };
}

// Per-team yellow/red counts from a boxscore team block (feeds the awards).
export function cardCounts(teamStatsArr: Statistic[]): { y: number; r: number } {
  const s = statMap(teamStatsArr);
  return { y: nz(s.yellowCards), r: nz(s.redCards) };
}

// ESPN details[] (goals + yellows + reds) -> match_events rows.
// `espnToOur` maps ESPN team id -> our (API-Football) team id.
export function mapDetailEvents(
  details: EventDetail[],
  matchId: number,
  espnToOur: Map<number, number>,
) {
  const rows: TablesInsert<"match_events">[] = [];
  for (const d of details ?? []) {
    const text = (d.type?.text ?? "").toLowerCase();
    const isGoal = d.scoringPlay === true || text.includes("goal");
    const isCard = d.yellowCard === true || d.redCard === true || text.includes("card");
    if (!isGoal && !isCard) continue;

    const espnTeam = d.team?.id != null ? Number(d.team.id) : null;
    const ourTeam = espnTeam != null ? espnToOur.get(espnTeam) ?? null : null;
    const { minute, extra } = parseClock(d.clock?.displayValue);
    const ath = d.athletesInvolved ?? [];

    rows.push({
      match_id: matchId,
      team_id: ourTeam,
      minute,
      extra,
      type: isGoal ? "Goal" : "Card",
      detail: isGoal
        ? (d.ownGoal ? "Own Goal" : d.penaltyKick ? "Penalty" : "Normal Goal")
        : (d.redCard ? "Red Card" : "Yellow Card"),
      player: ath[0]?.displayName ?? null,
      assist: isGoal ? (ath[1]?.displayName ?? null) : null,
    });
  }
  return rows;
}

// Substitutions + saved/missed penalties come from the summary's keyEvents
// (they're not in the scoreboard details[]). Shootout penalties are excluded so
// a PEN result doesn't flood the timeline. Used only for finished matches.
export function mapKeyEvents(
  keyEvents: EventDetail[],
  matchId: number,
  espnToOur: Map<number, number>,
) {
  const rows: TablesInsert<"match_events">[] = [];
  for (const k of keyEvents ?? []) {
    const text = (k.type?.text ?? "").toLowerCase();
    const period = (k.period?.type ?? k.period?.displayValue ?? "").toString().toLowerCase();
    const isShootout = text.includes("shootout") || period.includes("shootout") || k.shootout === true;
    if (isShootout) continue;

    const isSub = text.includes("substitution") || k.substitution === true;
    const isPenMiss = text.includes("penalty") &&
      (text.includes("saved") || text.includes("miss")) && k.scoringPlay !== true;
    if (!isSub && !isPenMiss) continue;

    const espnTeam = k.team?.id != null ? Number(k.team.id) : null;
    const ourTeam = espnTeam != null ? espnToOur.get(espnTeam) ?? null : null;
    const { minute, extra } = parseClock(k.clock?.displayValue);
    const parts = (k.participants ?? [])
      .map((p) => p?.athlete?.displayName)
      .filter(Boolean);

    if (isSub) {
      rows.push({
        match_id: matchId, team_id: ourTeam, minute, extra,
        type: "Substitution", detail: null,
        player: parts[0] ?? null, assist: parts[1] ?? null, // rendered as "A ↔ B"
      });
    } else {
      rows.push({
        match_id: matchId, team_id: ourTeam, minute, extra,
        type: "Penalty Miss", detail: text.includes("saved") ? "Saved" : "Missed",
        player: parts[0] ?? null, assist: null,
      });
    }
  }
  return rows;
}

// Team xG, derived correctly from ESPN's data. ESPN exposes no team-level xG;
// under `leaders` each side has its goalkeeper's "expected goals conceded" (xGC)
// — the xG of every shot they faced, i.e. the OPPONENT's total xG. So a team's
// xG = the other team's keeper xGC. Returns { espnTeamId: "1.86" }.
function xgcFromBlock(block: LeaderBlock): number | null {
  for (const cat of block?.leaders ?? []) {
    for (const pl of cat?.leaders ?? []) {
      const m = /([\d.]+)\s*xGC/i.exec(pl?.summary ?? "");
      if (m) return Number(m[1]);
    }
  }
  return null;
}

export function expectedGoalsByTeam(sum: ExpectedGoalsInput): Record<string, string> {
  const blocks = sum?.leaders ?? [];
  if (blocks.length < 2) return {};
  const boxTeams = sum?.boxscore?.teams ?? [];
  const ids = blocks.map((b, i: number) => String(b?.team?.id ?? boxTeams[i]?.team?.id ?? ""));
  const xgc = blocks.map((b) => xgcFromBlock(b));

  // a team's xG == the opponent keeper's xGC. ESPN only lists a keeper's xGC
  // when that keeper is a "leader" (made notable saves), so it's sometimes
  // missing for one side. Report xG ONLY when BOTH sides resolve — otherwise we
  // hide the row rather than print a misleading "0" for the omitted team.
  const xg0 = xgc[1], xg1 = xgc[0]; // team0's xG from opp(1); team1's from opp(0)
  if (!ids[0] || !ids[1] || xg0 == null || xg1 == null) return {};
  return { [ids[0]]: xg0.toFixed(2), [ids[1]]: xg1.toFixed(2) };
}
