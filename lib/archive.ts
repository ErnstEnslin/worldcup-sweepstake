import { z } from "zod";
import { supabase } from "./supabase";

const matchFields = "id, round, kickoff, status, home_team_id, away_team_id, home_goals, away_goals, winner_team_id";
const breakdown = z.record(z.string(), z.number());
const stats = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));

async function teamDirectory() {
  const { data } = await supabase.from("teams").select("id, name, flag").throwOnError();
  return {
    teamName: new Map<number | null, string>(data.map(t => [t.id, t.name])),
    teamFlag: new Map<number | null, string | undefined>(data.map(t => [t.id, t.flag ?? undefined])),
  };
}

export async function getMatches() {
  const [directory, { data }] = await Promise.all([
    teamDirectory(),
    supabase.from("matches").select(matchFields).throwOnError(),
  ]);
  return { ...directory, matches: data };
}

export async function getLeaderboard() {
  const [fixtures, standings, picks] = await Promise.all([
    getMatches(),
    supabase.from("standings")
      .select("player_id, total_points, breakdown, player:players(name)")
      .order("total_points", { ascending: false }).throwOnError(),
    supabase.from("picks")
      .select("player_id, pot, players(name), teams(id, name, pot, team_stats(goals_for, goals_against, red_cards, yellow_cards, furthest_stage, played))")
      .throwOnError(),
  ]);
  return {
    ...fixtures,
    standings: standings.data.map(row => {
      if (row.total_points == null) throw new Error("Missing standing points");
      return { ...row, total_points: row.total_points, breakdown: breakdown.parse(row.breakdown ?? {}) };
    }),
    picks: picks.data,
  };
}

export async function getTeams() {
  const { data } = await supabase.from("teams")
    .select("name, flag, grp, pot, team_stats(played, wins, draws, losses, goals_for, goals_against, red_cards, points), picks(players(name))")
    .throwOnError();
  return data;
}

export async function getMatch(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [directory, match, events, boxes] = await Promise.all([
    teamDirectory(),
    supabase.from("matches").select(matchFields).eq("id", id).maybeSingle().throwOnError(),
    supabase.from("match_events")
      .select("id, team_id, minute, extra, type, detail, player, assist")
      .eq("match_id", id).order("minute").throwOnError(),
    supabase.from("match_stats").select("team_id, stats").eq("match_id", id).throwOnError(),
  ]);
  if (!match.data) return null;
  return {
    ...directory, match: match.data, events: events.data,
    stats: boxes.data.map(row => ({ team_id: row.team_id, stats: stats.parse(row.stats ?? {}) })),
  };
}

export type Leaderboard = Awaited<ReturnType<typeof getLeaderboard>>;
export type Match = Leaderboard["matches"][number];
export type MatchDetail = NonNullable<Awaited<ReturnType<typeof getMatch>>>;
