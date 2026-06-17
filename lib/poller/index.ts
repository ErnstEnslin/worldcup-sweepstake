// lib/poller/index.ts
import { db } from "./db";
import { getFixtures, getEvents, lastRemaining, getStatistics } from "./api";
import {
  FINISHED, LIVE, STATS_FETCH_CAP, PRE_KICKOFF_MIN, POST_KICKOFF_HRS,
} from "./config";
import {
  normalizeRound, furthestStage, computeTeamPoints,
} from "./scoring";

// --- map one API fixture object to a `matches` row -----------------------
function mapFixture(f: any) {
  const winner =
    f.teams?.home?.winner === true ? f.teams.home.id
    : f.teams?.away?.winner === true ? f.teams.away.id
    : null;
  return {
    id: f.fixture.id,
    round: f.league.round,
    kickoff: f.fixture.date,
    status: f.fixture.status.short,
    home_team_id: f.teams.home.id,
    away_team_id: f.teams.away.id,
    home_goals: f.goals.home,
    away_goals: f.goals.away,
    winner_team_id: winner,
  };
}

// --- only spend API requests when something is actually happening --------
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

// --- fetch events + statistics for finished matches we haven't processed --
async function fetchFinishedDetails() {
  const { data: todo } = await db.from("matches")
    .select("id, home_team_id, away_team_id")
    .in("status", FINISHED).eq("stats_fetched", false)
    .limit(STATS_FETCH_CAP);

  for (const m of todo ?? []) {
    let hy = 0, hr = 0, ay = 0, ar = 0;

    // 1) events -> card tallies + timeline rows
    try {
      const ev = await getEvents(m.id);
      const list = ev.response ?? [];

      for (const e of list) {
        if (e.type !== "Card") continue;
        const isHome = e.team?.id === m.home_team_id;
        const isRed = e.detail === "Red Card" || e.detail === "Second Yellow card";
        if (isRed) isHome ? hr++ : ar++;
        else isHome ? hy++ : ay++;
      }

      const eventRows = list.map((e: any) => ({
        match_id: m.id,
        team_id: e.team?.id ?? null,
        minute: e.time?.elapsed ?? null,
        extra: e.time?.extra ?? null,
        type: e.type ?? null,
        detail: e.detail ?? null,
        player: e.player?.name ?? null,
        assist: e.assist?.name ?? null,
      }));
      // replace prior rows so re-fetches / backfill stay idempotent
      await db.from("match_events").delete().eq("match_id", m.id);
      if (eventRows.length) await db.from("match_events").insert(eventRows);
    } catch (err) {
      console.log(`events fetch failed for ${m.id}:`, err);
    }

    // 2) team statistics -> match_stats
    try {
      const stat = await getStatistics(m.id);
      const statRows = (stat.response ?? [])
        .map((s: any) => ({
          match_id: m.id,
          team_id: s.team?.id,
          stats: Object.fromEntries((s.statistics ?? []).map((x: any) => [x.type, x.value])),
        }))
        .filter((r: any) => r.team_id != null);
      if (statRows.length) {
        await db.from("match_stats").upsert(statRows, { onConflict: "match_id,team_id" });
      }
    } catch (err) {
      console.log(`statistics fetch failed for ${m.id}:`, err);
    }

    // 3) store card tallies + mark processed
    await db.from("matches").update({
      home_yellow: hy, home_red: hr, away_yellow: ay, away_red: ar,
      stats_fetched: true,
    }).eq("id", m.id);

    if (lastRemaining && Number(lastRemaining) < 5) {
      console.log("Low on requests — stopping detail fetch for this run.");
      break;
    }
  }
}

// --- recompute every team's aggregate stats + points (idempotent) --------
async function recomputeTeamStats() {
  const { data: teams } = await db.from("teams").select("id, pot");
  const { data: matches } = await db.from("matches").select("*");
  if (!teams || !matches) return;

  const finalMatch = matches.find(
    (m) => normalizeRound(m.round) === "Final" && FINISHED.includes(m.status)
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

      reached.add(normalizeRound(m.round)); // being drawn into a round = reached it
      if (!FINISHED.includes(m.status)) continue;

      const mine = home ? m.home_goals : m.away_goals;
      const opp = home ? m.away_goals : m.home_goals;
      if (mine == null || opp == null) continue;

      played++; gf += mine; ga += opp;
      if (mine > opp) wins++; else if (mine < opp) losses++; else draws++;
      if (opp === 0) cs++;
      yc += (home ? m.home_yellow : m.away_yellow) ?? 0;
      rc += (home ? m.home_red : m.away_red) ?? 0;
    }

    const furthest = furthestStage(reached);
    const isWinner = championId === t.id;
    // points now depend only on results + round bonuses; gf/ga/cards are still
    // stored below (for the awards), they just don't feed the score.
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

// --- sum each player's four teams into the leaderboard -------------------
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

// --- orchestration -------------------------------------------------------
// Exported so /api/poll and the local scripts can call it. Returns a small
// summary (handy as the HTTP response and in logs).
export async function runPoll() {
  const { count } = await db.from("matches")
    .select("id", { count: "exact", head: true });
  const firstRun = (count ?? 0) === 0;

  if (!firstRun && !(await activityDue())) {
    return { polled: false, reason: "no live/imminent matches", remaining: lastRemaining };
  }

  const fx = await getFixtures();
  const matchRows = (fx.response ?? []).map(mapFixture);
  if (matchRows.length) {
    await db.from("matches").upsert(matchRows, { onConflict: "id" });
  }

  await fetchFinishedDetails();
  await recomputeTeamStats();
  await recomputeStandings();

  return { polled: true, matches: matchRows.length, remaining: lastRemaining };
}