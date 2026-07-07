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

async function getJson(url: string): Promise<any> {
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
export async function getScoreboard(): Promise<any[]> {
  const url = `${ESPN_SCOREBOARD}?limit=300&dates=${TOURNAMENT_FROM}-${TOURNAMENT_TO}`;
  const json = await getJson(url);
  lastNote = `espn scoreboard ok (${json.events?.length ?? 0} events)`;
  return json.events ?? [];
}

// Per-match rich box score (used only for finished matches).
export async function getSummary(espnEventId: number | string): Promise<any> {
  return getJson(`${ESPN_SUMMARY}?event=${espnEventId}`);
}

// ---- status: ESPN state/name  ->  our API-Football-style short code ----
export function espnStatus(status: any): string {
  const state = status?.type?.state as string | undefined;   // "pre" | "in" | "post"
  const name = (status?.type?.name ?? "") as string;         // e.g. STATUS_SECOND_HALF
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
function statMap(arr: any[]): Record<string, number> {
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
export function mapTeamStats(teamStatsArr: any[]): Record<string, string> {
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
export function cardCounts(teamStatsArr: any[]): { y: number; r: number } {
  const s = statMap(teamStatsArr);
  return { y: nz(s.yellowCards), r: nz(s.redCards) };
}

// ESPN details[] (goals + yellows + reds) -> match_events rows.
// `espnToOur` maps ESPN team id -> our (API-Football) team id.
export function mapDetailEvents(
  details: any[],
  matchId: number,
  espnToOur: Map<number, number>,
) {
  const rows: any[] = [];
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
  keyEvents: any[],
  matchId: number,
  espnToOur: Map<number, number>,
) {
  const rows: any[] = [];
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
      .map((p: any) => p?.athlete?.displayName)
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

// Best-effort team xG. ESPN has no dependable team-level xG field, so we try,
// in order: (1) an xG-like stat on the team block, (2) summing per-player xG in
// the boxscore players table, (3) the rosters table. Returns null if xG isn't
// present anywhere — then the row simply won't render. Never fabricates a value.
const XG_RE = /expected.*goal|^xg$/i;
export function teamExpectedGoals(sum: any, espnTeamId: number): string | null {
  const idStr = String(espnTeamId);

  // (1) team-level stat, if this competition ever exposes it
  const teamBlock = (sum?.boxscore?.teams ?? []).find((t: any) => String(t.team?.id) === idStr);
  for (const s of teamBlock?.statistics ?? []) {
    if (XG_RE.test(s.name ?? "")) {
      const v = parseFloat(String(s.displayValue));
      if (!Number.isNaN(v)) return v.toFixed(2);
    }
  }

  // (2) sum per-player xG from the boxscore players table
  const playersTeam = (sum?.boxscore?.players ?? []).find((p: any) => String(p.team?.id) === idStr);
  for (const cat of playersTeam?.statistics ?? []) {
    const keys: string[] = cat.keys ?? cat.names ?? [];
    const idx = keys.findIndex((k) => XG_RE.test(k));
    if (idx === -1) continue;
    let total = 0, any = false;
    for (const at of cat.athletes ?? []) {
      const v = parseFloat(String(at.stats?.[idx]));
      if (!Number.isNaN(v)) { total += v; any = true; }
    }
    if (any) return total.toFixed(2);
  }

  // (3) rosters table (some soccer summaries use this shape instead)
  const roster = (sum?.rosters ?? []).find((r: any) => String(r.team?.id) === idStr);
  let rt = 0, rany = false;
  for (const pl of roster?.roster ?? []) {
    for (const st of pl.stats ?? []) {
      if (XG_RE.test(st.name ?? st.abbreviation ?? "")) {
        const v = parseFloat(String(st.value ?? st.displayValue));
        if (!Number.isNaN(v)) { rt += v; rany = true; }
      }
    }
  }
  return rany ? rt.toFixed(2) : null;
}
