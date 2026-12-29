import type { Leaderboard } from "./archive";
import { STAGE_LADDER as STAGE_RANK } from "./poller/scoring";
import { FINISHED } from "./poller/config";

export function summariseAwards({ matches, picks, teamName }: Pick<Leaderboard, "matches" | "picks" | "teamName">) {
  const teamsByPlayer = new Map<number, { pot: number; name: string }[]>();
  const playerAgg = new Map<number, { name: string; gf: number; ga: number; red: number; yellow: number; played: number }>();
  const teamMap = new Map<number, { team: string; pot: number | null; gf: number; ga: number; red: number; yellow: number; played: number; stage: string; owners: string[] }>();

  for (const p of picks) {
    const t = p.teams;
    const st = t?.team_stats;

    const arr = teamsByPlayer.get(p.player_id) ?? [];
    arr.push({ pot: p.pot ?? 99, name: t?.name ?? "?" });
    teamsByPlayer.set(p.player_id, arr);

    const agg = playerAgg.get(p.player_id) ?? { name: p.players?.name ?? "—", gf: 0, ga: 0, red: 0, yellow: 0, played: 0 };
    agg.gf += st?.goals_for ?? 0;
    agg.ga += st?.goals_against ?? 0;
    agg.red += st?.red_cards ?? 0;
    agg.yellow += st?.yellow_cards ?? 0;
    agg.played += st?.played ?? 0;
    playerAgg.set(p.player_id, agg);

    if (t) {
      const existing = teamMap.get(t.id);
      if (existing) { existing.owners.push(p.players?.name ?? "—"); continue; }
      teamMap.set(t.id, {
        team: t.name ?? "—", pot: t.pot ?? null,
        gf: st?.goals_for ?? 0, ga: st?.goals_against ?? 0,
        red: st?.red_cards ?? 0, yellow: st?.yellow_cards ?? 0,
        played: st?.played ?? 0, stage: st?.furthest_stage ?? "Group Stage",
        owners: [p.players?.name ?? "—"],
      });
    }
  }

  // ---------- player awards (show ALL joint leaders) ----------
  const activePlayers = [...playerAgg.values()].filter((p) => p.played > 0);

  // returns every entry tied at the best value, per the comparator (best sorts first)
  function leaders<T>(arr: T[], cmp: (a: T, b: T) => number): T[] {
    if (!arr.length) return [];
    const sorted = [...arr].sort(cmp);
    return sorted.filter((x) => cmp(x, sorted[0]) === 0);
  }
  function names(list: { name: string }[]): string {
    const ns = list.map((x) => x.name);
    if (ns.length <= 1) return ns[0] ?? "—";
    if (ns.length === 2) return `${ns[0]} & ${ns[1]}`;
    return `${ns.slice(0, -1).join(", ")} & ${ns[ns.length - 1]}`;
  }

  const pBoot = leaders(activePlayers, (a, b) => b.gf - a.gf);
  const pBootVal = pBoot.length && pBoot[0].gf > 0 ? `${names(pBoot)} (${pBoot[0].gf})` : "—";

  const pCurtain = leaders(activePlayers, (a, b) => a.ga - b.ga);
  const pCurtainVal = pCurtain.length ? `${names(pCurtain)} (${pCurtain[0].ga})` : "—";

  const pSieve = leaders(activePlayers, (a, b) => b.ga - a.ga);
  const pSieveVal = pSieve.length && pSieve[0].ga > 0 ? `${names(pSieve)} (${pSieve[0].ga})` : "—";

  const pDirty = leaders(activePlayers, (a, b) => (b.red - a.red) || (b.yellow - a.yellow));
  const pDirtyVal = pDirty.length && (pDirty[0].red > 0 || pDirty[0].yellow > 0)
    ? `${names(pDirty)} (${pDirty[0].red}R / ${pDirty[0].yellow}Y)` : "—";

  // ---------- team awards (show ALL joint leaders) ----------
  const activeTeams = [...teamMap.values()].filter((t) => t.played > 0);

  const tBootL = leaders(activeTeams, (a, b) => b.gf - a.gf);
  const tBoot = { show: tBootL.length > 0 && tBootL[0].gf > 0, winners: tBootL, amount: tBootL[0] ? String(tBootL[0].gf) : null };

  const tCurtainL = leaders(activeTeams, (a, b) => a.ga - b.ga);
  const tCurtain = { show: tCurtainL.length > 0, winners: tCurtainL, amount: tCurtainL[0] ? String(tCurtainL[0].ga) : null };

  const tSieveL = leaders(activeTeams, (a, b) => b.ga - a.ga);
  const tSieve = { show: tSieveL.length > 0 && tSieveL[0].ga > 0, winners: tSieveL, amount: tSieveL[0] ? String(tSieveL[0].ga) : null };

  const tDirtyL = leaders(activeTeams, (a, b) => (b.red - a.red) || (b.yellow - a.yellow));
  const tDirty = { show: tDirtyL.length > 0 && (tDirtyL[0].red > 0 || tDirtyL[0].yellow > 0), winners: tDirtyL, amount: tDirtyL[0] ? `${tDirtyL[0].red}R / ${tDirtyL[0].yellow}Y` : null };

  const pot4 = [...teamMap.values()].filter((o) => o.pot === 4);
  const cindL = leaders(pot4, (a, b) => STAGE_RANK.indexOf(b.stage) - STAGE_RANK.indexOf(a.stage));
  const cinderella = { show: cindL.length > 0 && STAGE_RANK.indexOf(cindL[0].stage) > 0, winners: cindL, amount: cindL[0] ? cindL[0].stage : null };

  const finished = matches.flatMap(m => FINISHED.includes(m.status ?? "") && m.home_goals != null && m.away_goals != null
    ? [{ ...m, home_goals: m.home_goals, away_goals: m.away_goals }] : []);
  const maxDiff = finished.reduce((mx, m) => Math.max(mx, Math.abs(m.home_goals - m.away_goals)), 0);
  const biggestLines = maxDiff > 0
    ? finished.filter((m) => Math.abs(m.home_goals - m.away_goals) === maxDiff)
        .map((m) => `${(m.home_team_id == null ? undefined : teamName.get(m.home_team_id)) ?? "?"} ${m.home_goals}–${m.away_goals} ${(m.away_team_id == null ? undefined : teamName.get(m.away_team_id)) ?? "?"}`)
    : [];
  return { teamsByPlayer, pBootVal, pCurtainVal, pSieveVal, pDirtyVal, tBoot, tCurtain, tSieve, tDirty, cinderella, biggestLines };
}
