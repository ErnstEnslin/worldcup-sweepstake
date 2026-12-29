import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateStandings, calculateTeamStats } from "../lib/poller/calculate";
import { scoreboard, summary } from "../lib/poller/contracts";
import { summariseAwards } from "../lib/awards";

const teams = [{ id: 1, name: "North", pot: 1 }, { id: 2, name: "South", pot: 4 }];
const final = {
  round: "Final", status: "PEN", home_team_id: 1, away_team_id: 2,
  winner_team_id: 2, home_goals: 0, away_goals: 0, home_red: 0,
  away_red: 0, home_yellow: 2, away_yellow: 0,
};

test("the shootout winner still earns draw points, with no additional bonus", () => {
  const stats = calculateTeamStats(teams, [final]);
  assert.deepEqual(stats.map(s => [s.points, s.draws, s.is_winner, s.yellow_cards]),
    [[16, 1, false, 2], [32, 1, true, 0]]);
});

test("incomplete scores do not create draws or clean sheets", () => {
  for (const s of calculateTeamStats(teams, [{ ...final, away_goals: null }])) {
    assert.equal(s.played, 0);
    assert.equal(s.clean_sheets, 0);
    assert.equal(s.draws, 0);
  }
});

test("standings preserve a real zero and reject missing totals", () => {
  const picks = [{ player_id: 10, team_id: 1 }, { player_id: 10, team_id: 2 }];
  const stats = [{ team_id: 1, points: 0 }, { team_id: 2, points: 32 }];
  assert.deepEqual(calculateStandings(picks, stats, teams), [
    { player_id: 10, total_points: 32, breakdown: { North: 0, South: 32 } },
  ]);
  assert.throws(() => calculateStandings(picks, stats.slice(1), teams), /Missing points/);
});

test("largest winning margins include ties and exclude unfinished matches", () => {
  const match = { ...final, id: 1, kickoff: null, status: "FT", home_goals: 2, winner_team_id: 1 };
  const result = summariseAwards({
    teamName: new Map([[1, "North"], [2, "South"]]), picks: [],
    matches: [match, { ...match, id: 2, home_goals: 3, away_goals: 1 },
      { ...match, id: 3, status: "1H", home_goals: 9 }],
  });
  assert.deepEqual(result.biggestLines, ["North 2–0 South", "North 3–1 South"]);
});

test("provider validation distinguishes absent, blank and recorded scores", () => {
  const feed = (score: unknown) => ({ events: [{
    id: "1", date: "2026-07-19T19:00Z",
    competitions: [{ competitors: [{ homeAway: "home", score }] }],
  }] });
  for (const score of ["0", 0, null]) assert.ok(scoreboard.safeParse(feed(score)).success);
  for (const score of ["", " ", -1, 0.2]) assert.ok(!scoreboard.safeParse(feed(score)).success);
  assert.ok(!summary.safeParse({ boxscore: { teams: [] } }).success);
});

test("public reads distinguish an empty archive, missing match and query errors", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:1";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-placeholder";
  const request = t.mock.method(globalThis, "fetch", async () => Response.json([]));
  const { getTeams, getMatch, getLeaderboard } = await import("../lib/archive");
  assert.equal(await getMatch(NaN), null);
  assert.equal(request.mock.callCount(), 0);
  assert.deepEqual(await getTeams(), []);
  assert.equal(await getMatch(42), null);
  request.mock.mockImplementation(async () => Response.json({ message: "Unavailable" }, { status: 403 }));
  await assert.rejects(getTeams(), /Unavailable/);
  await assert.rejects(getLeaderboard(), /Unavailable/);
  await assert.rejects(getMatch(42), /Unavailable/);
});
