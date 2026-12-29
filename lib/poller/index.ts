import type { Tables, TablesInsert } from "../database.types";
import type { EventDetail, ScoreboardEvent } from "./contracts";
import { calculateTeamStats, calculateStandings } from "./calculate";
import * as repository from "./repository";
import {
  getScoreboard, getSummary, espnStatus, mapDetailEvents, mapKeyEvents,
  mapTeamStats, cardCounts, expectedGoalsByTeam, lastNote,
} from "./espn";
import { LIVE, SUMMARY_DELAY_MS } from "./config";
import { normalizeRound } from "./scoring";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const utcDay = (iso: string) => iso.slice(0, 10);               // "2026-06-11"
const pairKey = (a: number, b: number) => [a, b].sort((x, y) => x - y).join("-");

type ExistingMatch = Pick<Tables<"matches">, "id" | "home_team_id" | "away_team_id" |
  "kickoff" | "status" | "home_goals" | "away_goals" | "winner_team_id" | "espn_event_id">;

// ---- read one scoreboard event into the shape we store ----
function readEvent(ev: ScoreboardEvent, xw: Map<number, number>) {
  const comp = ev.competitions?.[0];
  if (!comp) return null;
  const cs = comp.competitors ?? [];
  const home = cs.find((c) => c.homeAway === "home") ?? cs[0];
  const away = cs.find((c) => c.homeAway === "away") ?? cs[1];
  if (!home || !away) return null;

  const homeOur = xw.get(Number(home.team?.id));
  const awayOur = xw.get(Number(away.team?.id));
  if (homeOur == null || awayOur == null) {
    // A team isn't crosswalked yet — run `npm run espn:map`.
    return { skip: true as const };
  }

  const status = espnStatus(comp.status ?? ev.status);
  const played = status !== "NS" && status !== "PST";
  if (played && (home.score == null || away.score == null)) return { skip: true as const };
  const winner =
    home.winner === true ? homeOur : away.winner === true ? awayOur : null;
  // Trust the SCOREBOARD round label (altGameNote); the summary header's is stale.
  const roundRaw = comp.altGameNote ?? ev.season?.slug ?? null;

  return {
    skip: false as const,
    espnEventId: Number(ev.id),
    date: ev.date,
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

// ---- 1) sweep the scoreboard: update existing rows / insert new fixtures ----
// Returns a map of our-match-id -> that game's ESPN details[] so the finished-
// details step can freeze a complete (yellows + reds + goals) timeline.
async function sweepScoreboard(xw: Map<number, number>) {
  const events = await getScoreboard();

  const existing = await repository.existingMatches();

  // index existing matches by unordered team-pair (disambiguate by date if >1)
  const byPair = new Map<string, ExistingMatch[]>();
  for (const m of existing) {
    if (m.home_team_id == null || m.away_team_id == null) continue;
    const k = pairKey(m.home_team_id, m.away_team_id);
    const list = byPair.get(k) ?? [];
    list.push(m);
    byPair.set(k, list);
  }

  let updated = 0, inserted = 0, skipped = 0;
  const detailsByMatch = new Map<number, EventDetail[]>();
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
        await repository.updateMatch(match.id, {
          status: e.status,
          home_goals: e.home_goals,
          away_goals: e.away_goals,
          winner_team_id: e.winner_team_id,
          round: e.round,
          espn_event_id: e.espnEventId,
        });
        updated++;
      }
      detailsByMatch.set(match.id, e.details);
      if (LIVE.includes(e.status)) liveWrites.push(match.id);
    } else {
      // brand-new fixture only ESPN knows (e.g. a later knockout tie) — insert
      // it using the ESPN event id as the primary key.
      await repository.insertMatch({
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
    await repository.replaceEvents(matchId, rows);
  }

  return { updated, inserted, skipped, events: events.length, detailsByMatch };
}

// ---- 2) finished matches: freeze events (scoreboard) + rich stats (summary) --
async function fetchFinishedDetails(
  xw: Map<number, number>,
  detailsByMatch: Map<number, EventDetail[]>,
) {
  const todo = await repository.pendingDetails();

  let processed = 0, failures = 0;

  for (const m of todo ?? []) {
    try {
      // (a) final event timeline — from the SCOREBOARD details (has yellows).
      //     Fall back to the summary header only if the sweep didn't carry them.
      let details = detailsByMatch.get(m.id) ?? null;

      if (m.espn_event_id == null) continue;
      const sum = await getSummary(m.espn_event_id);
      if (!details) details = sum?.header?.competitions?.[0]?.details ?? [];

      // goals + cards from the scoreboard details (complete, incl. yellows);
      // subs + saved/missed penalties from the summary keyEvents.
      const eventRows = [
        ...mapDetailEvents(details ?? [], m.id, xw),
        ...mapKeyEvents(sum?.keyEvents ?? [], m.id, xw),
      ];

      // (b) rich per-team stats + card tallies — from the summary boxscore.
      const teams = sum?.boxscore?.teams ?? [];
      const xgByTeam = expectedGoalsByTeam(sum); // { espnTeamId: "1.86" }, empty if absent
      const statRows: TablesInsert<"match_stats">[] = [];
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
      const mapped = new Set(statRows.map(row => row.team_id));
      if (m.home_team_id == null || m.away_team_id == null ||
          !mapped.has(m.home_team_id) || !mapped.has(m.away_team_id)) {
        throw new Error("Match summary does not cover both teams");
      }
      await repository.replaceEvents(m.id, eventRows);
      await repository.saveStats(statRows);
      await repository.updateMatch(m.id, {
        home_yellow: hy, home_red: hr, away_yellow: ay, away_red: ar,
        stats_fetched: true,
      });

      processed++;
    } catch (err) {
      failures++;
      console.log(`summary fetch failed for match ${m.id} (espn ${m.espn_event_id}):`, err);
    }
    await sleep(SUMMARY_DELAY_MS);
  }
  return { processed, failures };
}

// ---- orchestration ----
export async function runPoll() {
  if (!(await repository.activityDue())) {
    return { polled: false, reason: "no live/imminent matches", note: lastNote };
  }

  const xw = await repository.loadCrosswalk();
  if (xw.size === 0) {
    return { polled: false, error: "empty team crosswalk — run `npm run espn:map` first" };
  }

  const sweep = await sweepScoreboard(xw);
  const details = await fetchFinishedDetails(xw, sweep.detailsByMatch);
  const { teams, matches, picks } = await repository.scoringInputs();
  const stats = calculateTeamStats(teams, matches);
  const standings = calculateStandings(picks, stats, teams);
  await repository.saveResults(stats, standings);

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
