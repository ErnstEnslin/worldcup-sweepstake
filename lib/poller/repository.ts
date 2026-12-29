import { db } from "./db";
import type { TablesInsert, TablesUpdate } from "../database.types";
import { FINISHED, LIVE, PRE_KICKOFF_MIN, POST_KICKOFF_HRS, STATS_FETCH_CAP } from "./config";

// espn team id -> our (API-Football) team id, from teams.espn_id
export async function loadCrosswalk(): Promise<Map<number, number>> {
  const { data } = await db.from("teams").select("id, espn_id").not("espn_id", "is", null).throwOnError();
  return new Map((data ?? []).map((t) => [Number(t.espn_id), Number(t.id)]));
}

export async function activityDue() {
  const { count } = await db.from("matches").select("id", { count: "exact", head: true }).throwOnError();
  if (count === 0) return true;
  const head = { count: "exact" as const, head: true };

  const pending = await db.from("matches").select("id", head)
    .in("status", FINISHED).eq("stats_fetched", false).throwOnError();
  if ((pending.count ?? 0) > 0) return true;

  const live = await db.from("matches").select("id", head).in("status", LIVE).throwOnError();
  if ((live.count ?? 0) > 0) return true;

  const now = Date.now();
  const from = new Date(now - POST_KICKOFF_HRS * 3600_000).toISOString();
  const to = new Date(now + PRE_KICKOFF_MIN * 60_000).toISOString();
  const near = await db.from("matches").select("id", head)
    .gte("kickoff", from).lte("kickoff", to).throwOnError();
  return (near.count ?? 0) > 0;
}

export async function existingMatches() {
  const { data: existingRows } = await db.from("matches").select(
    "id, home_team_id, away_team_id, kickoff, status, home_goals, away_goals, winner_team_id, espn_event_id",
  ).throwOnError();
  return existingRows;
}

export async function pendingDetails() {
  const { data: todo } = await db.from("matches")
    .select("id, home_team_id, away_team_id, espn_event_id")
    .in("status", FINISHED).eq("stats_fetched", false)
    .not("espn_event_id", "is", null)
    .limit(STATS_FETCH_CAP).throwOnError();
  return todo;
}

export async function updateMatch(id: number, patch: TablesUpdate<"matches">) {
  await db.from("matches").update(patch).eq("id", id).throwOnError();
}

export async function insertMatch(row: TablesInsert<"matches">) {
  await db.from("matches").insert(row).throwOnError();
}

// These are separate PostgREST requests. A failed write must stop the
// caller before it marks the match complete, but cannot undo the delete.
export async function replaceEvents(matchId: number, rows: TablesInsert<"match_events">[]) {
  await db.from("match_events").delete().eq("match_id", matchId).throwOnError();
  if (rows.length) await db.from("match_events").insert(rows).throwOnError();
}

export async function saveStats(rows: TablesInsert<"match_stats">[]) {
  await db.from("match_stats").upsert(rows, { onConflict: "match_id,team_id" }).throwOnError();
}

export async function scoringInputs() {
  const [teams, matches, picks] = await Promise.all([
    db.from("teams").select("id, pot, name").throwOnError(),
    db.from("matches").select(
      "round,status,winner_team_id,home_team_id,away_team_id,home_goals,away_goals,home_yellow,away_yellow,home_red,away_red"
    ).throwOnError(),
    db.from("picks").select("player_id, team_id").throwOnError(),
  ]);
  return { teams: teams.data, matches: matches.data, picks: picks.data };
}

export async function saveResults(
  teams: TablesInsert<"team_stats">[],
  standings: TablesInsert<"standings">[],
) {
  const updated_at = new Date().toISOString();
  await db.from("team_stats").upsert(teams.map(row => ({ ...row, updated_at })), { onConflict: "team_id" }).throwOnError();
  await db.from("standings").upsert(standings.map(row => ({ ...row, updated_at })), { onConflict: "player_id" }).throwOnError();
}
