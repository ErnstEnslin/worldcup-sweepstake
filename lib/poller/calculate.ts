import type { Tables } from "../database.types";
import { FINISHED } from "./config";
import { normalizeRound, furthestStage, computeTeamPoints, matchResult } from "./scoring";

type Team = Pick<Tables<"teams">, "id" | "pot">;
type Result = Pick<Tables<"matches">, "round" | "status" | "winner_team_id" |
  "home_team_id" | "away_team_id" | "home_goals" | "away_goals" |
  "home_red" | "away_red" | "home_yellow" | "away_yellow">;

export function calculateTeamStats(teams: Team[], matches: Result[]) {
  const finalMatch = matches.find(
    (m) => normalizeRound(m.round) === "Final" && FINISHED.includes(m.status ?? ""),
  );
  const championId = finalMatch?.winner_team_id ?? null;

  return teams.map((t) => {
    let played = 0, wins = 0, draws = 0, losses = 0;
    let gf = 0, ga = 0, cs = 0, yc = 0, rc = 0;
    const reached = new Set<string>();

    for (const m of matches) {
      const home = m.home_team_id === t.id;
      const away = m.away_team_id === t.id;
      if (!home && !away) continue;

      reached.add(normalizeRound(m.round));
      if (!FINISHED.includes(m.status ?? "")) continue;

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
    };
  });
}

export function calculateStandings(
  picks: Pick<Tables<"picks">, "player_id" | "team_id">[],
  stats: Pick<Tables<"team_stats">, "team_id" | "points">[],
  teams: Pick<Tables<"teams">, "id" | "name">[],
) {
  const pts = new Map(stats.map((r) => [r.team_id, r.points]));
  const nm = new Map(teams.map((r) => [r.id, r.name]));

  const byPlayer = new Map<number, { total: number; breakdown: Record<string, number> }>();
  for (const pk of picks) {
    const e = byPlayer.get(pk.player_id) ?? { total: 0, breakdown: {} };
    const p = pts.get(pk.team_id);
    if (p == null) throw new Error("Missing points for a selected team");
    e.total += p;
    e.breakdown[nm.get(pk.team_id) ?? String(pk.team_id)] = p;
    byPlayer.set(pk.player_id, e);
  }

  return [...byPlayer].map(([player_id, v]) => ({
    player_id, total_points: v.total, breakdown: v.breakdown,
  }));
}
