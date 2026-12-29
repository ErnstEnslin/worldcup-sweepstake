// lib/poller/index.ts
import { db } from "./db";
import {
  getScoreboard, getSummary, espnStatus, mapDetailEvents, mapKeyEvents,
  mapTeamStats, cardCounts, expectedGoalsByTeam, lastNote,
} from "./espn";
import {
  FINISHED, LIVE, STATS_FETCH_CAP, SUMMARY_DELAY_MS,
  PRE_KICKOFF_MIN, POST_KICKOFF_HRS,
} from "./config";
import { normalizeRound, furthestStage, computeTeamPoints, matchResult } from "./scoring";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const utcDay = (iso: string) => iso.slice(0, 10);               // "2026-06-11"
const pairKey = (a: number, b: number) => [a, b].sort((x, y) => x - y).join("-");

type ExistingMatch = {
  id: number;
  home_team_id: number;
  away_team_id: number;
  kickoff: string | null;
  status: string;
  home_goals: number | null;
  away_goals: number | null;
  winner_team_id: number | null;
  espn_event_id: number | null;
};

// espn team id -> our (API-Football) team id, from teams.espn_id
async function loadCrosswalk(): Promise<Map<number, number>> {
  const { data } = await db.from("teams").select("id, espn_id").not("espn_id", "is", null);
  return new Map((data ?? []).map((t: any) => [Number(t.espn_id), Number(t.id)]));
}

// ---- read one scoreboard event into the shape we store ----
function readEvent(ev: any, xw: Map<number, number>) {
  const comp = ev.competitions?.[0];
  if (!comp) return null;
  const cs = comp.competitors ?? [];
  const home = cs.find((c: any) => c.homeAway === "home") ?? cs[0];
  const away = cs.find((c: any) => c.homeAway === "away") ?? cs[1];
  if (!home || !away) return null;

  const homeOur = xw.get(Number(home.team?.id));
  const awayOur = xw.get(Number(away.team?.id));
  if (homeOur == null || awayOur == null) {
    // A team isn't crosswalked yet — run `npm run espn:map`.
    return { skip: true as const };
  }

  const status = espnStatus(comp.status ?? ev.status);
  const played = status !== "NS" && status !== "PST";
  const winner =
    home.winner === true ? homeOur : away.winner === true ? awayOur : null;
  // Trust the SCOREBOARD round label (altGameNote); the summary header's is stale.
  const roundRaw = comp.altGameNote ?? ev.season?.slug ?? null;

  return {
    skip: false as const,
    espnEventId: Number(ev.id),
    date: ev.date as string,
    homeOur,
    awayOur,
    status,
    home_goals: played ? Number(home.score) : null,
    away_goals: played ? Number(away.score) : null,
    winner_team_id: winner,
    round: normalizeRound(roundRaw),
    details: comp.details ?? [],
  };
}

// ---- only spend calls when something is actually happening ----
async function activityDue(): Promise<boolean> {
  const head = { count: "exact" as const, head: true };

  const pending = await db.from("matches").select("id", head)
    .in("status", FINISHED).eq("stats_fetched", false);
  if ((pending.count ?? 0) > 0) return true;

  const live = await db.from("matches").select("id", head).in("status", LIVE);
  if ((live.count ?? 0) > 0) return true;

  const now = Date.now();
  const from = new Date(now - POST_KICKOFF_HRS * 3600_000).toISOString();
  const to = new Date(now + PRE_KICKOFF_MIN * 60_000).toISOString();
  const near = await db.from("matches").select("id", head)
    .gte("kickoff", from).lte("kickoff", to);
  return (near.count ?? 0) > 0;
}

// ---- 1) sweep the scoreboard: update existing rows / insert new fixtures ----
// Returns a map of our-match-id -> that game's ESPN details[] so the finished-
// details step can freeze a complete (yellows + reds + goals) timeline.
async function sweepScoreboard(xw: Map<number, number>) {
  const events = await getScoreboard();

  const { data: existingRows } = await db.from("matches").select(
    "id, home_team_id, away_team_id, kickoff, status, home_goals, away_goals, winner_team_id, espn_event_id",
  );
  const existing = (existingRows ?? []) as ExistingMatch[];

  // index existing matches by unordered team-pair (disambiguate by date if >1)
  const byPair = new Map<string, ExistingMatch[]>();
  for (const m of existing) {
    const k = pairKey(m.home_team_id, m.away_team_id);
    const list = byPair.get(k) ?? [];
    list.push(m);
    byPair.set(k, list);
  }

  let updated = 0, inserted = 0, skipped = 0;
  const detailsByMatch = new Map<number, any[]>();
  const liveWrites: number[] = []; // match ids that are live -> refresh events now

  for (const ev of events) {
    const e = readEvent(ev, xw);
    if (!e) continue;
    if (e.skip) { skipped++; continue; }

    // find our match by team-pair
    const candidates = byPair.get(pairKey(e.homeOur, e.awayOur)) ?? [];
    let match: ExistingMatch | undefined;
    if (candidates.length === 1) match = candidates[0];
    else if (candidates.length > 1)
      match = candidates.find((m) => m.kickoff && utcDay(m.kickoff) === utcDay(e.date)) ?? candidates[0];

    if (match) {
      const changed =
        match.status !== e.status ||
        match.home_goals !== e.home_goals ||
        match.away_goals !== e.away_goals ||
        match.winner_team_id !== e.winner_team_id ||
        match.espn_event_id !== e.espnEventId;
      if (changed) {
        await db.from("matches").update({
          status: e.status,
          home_goals: e.home_goals,
          away_goals: e.away_goals,
          winner_team_id: e.winner_team_id,
          round: e.round,
          espn_event_id: e.espnEventId,
        }).eq("id", match.id);
        updated++;
      }
      detailsByMatch.set(match.id, e.details);
      if (LIVE.includes(e.status)) liveWrites.push(match.id);
    } else {
      // brand-new fixture only ESPN knows (e.g. a later knockout tie) — insert
      // it using the ESPN event id as the primary key.
      await db.from("matches").insert({
        id: e.espnEventId,
        espn_event_id: e.espnEventId,
        round: e.round,
        kickoff: e.date,
        status: e.status,
        home_team_id: e.homeOur,
        away_team_id: e.awayOur,
        home_goals: e.home_goals,
        away_goals: e.away_goals,
        winner_team_id: e.winner_team_id,
        stats_fetched: false,
      });
      inserted++;
      detailsByMatch.set(e.espnEventId, e.details);
      if (LIVE.includes(e.status)) liveWrites.push(e.espnEventId);
    }
  }

  // live timeline: refresh events while a match is in play (idempotent)
  for (const matchId of liveWrites) {
    const rows = mapDetailEvents(detailsByMatch.get(matchId) ?? [], matchId, xw);
    await db.from("match_events").delete().eq("match_id", matchId);
    if (rows.length) await db.from("match_events").insert(rows);
  }

  return { updated, inserted, skipped, events: events.length, detailsByMatch };
}

// ---- 2) finished matches: freeze events (scoreboard) + rich stats (summary) --
async function fetchFinishedDetails(
  xw: Map<number, number>,
  detailsByMatch: Map<number, any[]>,
) {
  const { data: todo } = await db.from("matches")
    .select("id, home_team_id, away_team_id, espn_event_id")
    .in("status", FINISHED).eq("stats_fetched", false)
    .not("espn_event_id", "is", null)
    .limit(STATS_FETCH_CAP);

  let processed = 0, failures = 0;

  for (const m of todo ?? []) {
    try {
      // (a) final event timeline — from the SCOREBOARD details (has yellows).
      //     Fall back to the summary header only if the sweep didn't carry them.
      let details = detailsByMatch.get(m.id) ?? null;

      const sum = await getSummary(m.espn_event_id);
      if (!details) details = sum?.header?.competitions?.[0]?.details ?? [];

      // goals + cards from the scoreboard details (complete, incl. yellows);
      // subs + saved/missed penalties from the summary keyEvents.
      const eventRows = [
        ...mapDetailEvents(details ?? [], m.id, xw),
        ...mapKeyEvents(sum?.keyEvents ?? [], m.id, xw),
      ];
      await db.from("match_events").delete().eq("match_id", m.id);
      if (eventRows.length) await db.from("match_events").insert(eventRows);

      // (b) rich per-team stats + card tallies — from the summary boxscore.
      const teams = sum?.boxscore?.teams ?? [];
      const xgByTeam = expectedGoalsByTeam(sum); // { espnTeamId: "1.86" }, empty if absent
      const statRows: any[] = [];
      let hy = 0, hr = 0, ay = 0, ar = 0;
      for (const tb of teams) {
        const ourId = xw.get(Number(tb.team?.id));
        if (ourId == null) continue;
        const stats = mapTeamStats(tb.statistics);
        const xg = xgByTeam[String(tb.team?.id)];
        if (xg != null) stats["expected_goals"] = xg;
        statRows.push({ match_id: m.id, team_id: ourId, stats });
        const { y, r } = cardCounts(tb.statistics);
        if (ourId === m.home_team_id) { hy = y; hr = r; }
        else if (ourId === m.away_team_id) { ay = y; ar = r; }
      }
      if (statRows.length) {
        await db.from("match_stats").upsert(statRows, { onConflict: "match_id,team_id" });
      }

      await db.from("matches").update({
        home_yellow: hy, home_red: hr, away_yellow: ay, away_red: ar,
        stats_fetched: true,
      }).eq("id", m.id);

      processed++;
    } catch (err) {
      failures++;
      console.log(`summary fetch failed for match ${m.id} (espn ${m.espn_event_id}):`, err);
    }
    await sleep(SUMMARY_DELAY_MS);
  }
  return { processed, failures };
}

// ---- recompute every team's aggregate stats + points (UNCHANGED) ----
async function recomputeTeamStats() {
  const { data: teams } = await db.from("teams").select("id, pot");
  const { data: matches } = await db.from("matches").select("*");
  if (!teams || !matches) return;

  const finalMatch = matches.find(
    (m) => normalizeRound(m.round) === "Final" && FINISHED.includes(m.status),
  );
  const championId = finalMatch?.winner_team_id ?? null;

  const rows = teams.map((t) => {
    let played = 0, wins = 0, draws = 0, losses = 0;
    let gf = 0, ga = 0, cs = 0, yc = 0, rc = 0;
    const reached = new Set<string>();

    for (const m of matches) {
      const home = m.home_team_id === t.id;
      const away = m.away_team_id === t.id;
      if (!home && !away) continue;

      reached.add(normalizeRound(m.round));
      if (!FINISHED.includes(m.status)) continue;

      const mine = home ? m.home_goals : m.away_goals;
      const opp = home ? m.away_goals : m.home_goals;
      if (mine == null || opp == null) continue;

      played++; gf += mine; ga += opp;
      const result = matchResult(mine, opp);
      if (result === "win") wins++;
      else if (result === "loss") losses++;
      else draws++;
      if (opp === 0) cs++;
      yc += (home ? m.home_yellow : m.away_yellow) ?? 0;
      rc += (home ? m.home_red : m.away_red) ?? 0;
    }

    const furthest = furthestStage(reached);
    const isWinner = championId === t.id;
    const stats = { wins, draws, losses };
    return {
      team_id: t.id, played, wins, draws, losses,
      goals_for: gf, goals_against: ga, clean_sheets: cs,
      yellow_cards: yc, red_cards: rc,
      furthest_stage: furthest, is_winner: isWinner,
      points: computeTeamPoints(stats, furthest, isWinner, t.pot),
      updated_at: new Date().toISOString(),
    };
  });

  await db.from("team_stats").upsert(rows, { onConflict: "team_id" });
}

// ---- sum each player's four teams into the leaderboard (UNCHANGED) ----
async function recomputeStandings() {
  const { data: picks } = await db.from("picks").select("player_id, team_id");
  const { data: stats } = await db.from("team_stats").select("team_id, points");
  const { data: teams } = await db.from("teams").select("id, name");
  if (!picks || !stats || !teams) return;

  const pts = new Map(stats.map((r) => [r.team_id, r.points]));
  const nm = new Map(teams.map((r) => [r.id, r.name]));

  const byPlayer = new Map<number, { total: number; breakdown: Record<string, number> }>();
  for (const pk of picks) {
    const e = byPlayer.get(pk.player_id) ?? { total: 0, breakdown: {} };
    const p = pts.get(pk.team_id) ?? 0;
    e.total += p;
    e.breakdown[nm.get(pk.team_id) ?? String(pk.team_id)] = p;
    byPlayer.set(pk.player_id, e);
  }

  const rows = [...byPlayer].map(([player_id, v]) => ({
    player_id, total_points: v.total, breakdown: v.breakdown,
    updated_at: new Date().toISOString(),
  }));
  await db.from("standings").upsert(rows, { onConflict: "player_id" });
}

// ---- orchestration ----
export async function runPoll() {
  const { count } = await db.from("matches").select("id", { count: "exact", head: true });
  const firstRun = (count ?? 0) === 0;

  if (!firstRun && !(await activityDue())) {
    return { polled: false, reason: "no live/imminent matches", note: lastNote };
  }

  const xw = await loadCrosswalk();
  if (xw.size === 0) {
    return { polled: false, error: "empty team crosswalk — run `npm run espn:map` first" };
  }

  const sweep = await sweepScoreboard(xw);
  const details = await fetchFinishedDetails(xw, sweep.detailsByMatch);
  await recomputeTeamStats();
  await recomputeStandings();

  return {
    polled: true,
    events: sweep.events,
    matchesUpdated: sweep.updated,
    matchesInserted: sweep.inserted,
    teamsUnmatched: sweep.skipped,     // > 0 means a team still needs crosswalking
    detailsProcessed: details.processed,
    detailFailures: details.failures,  // > 0 surfaces summary/write failures
    note: lastNote,
  };
}
