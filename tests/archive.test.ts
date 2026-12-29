import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTeamPoints, furthestStage, normalizeRound, matchResult } from "../lib/poller/scoring";
import { competitionRanks } from "../lib/standings";
import { espnStatus, expectedGoalsByTeam, parseClock } from "../lib/poller/espn";
import { GET } from "../app/api/poll/route";

const empty = { wins: 0, draws: 0, losses: 0 };

for (const [stage, bonus] of [
  ["Group Stage", 0], ["Round of 32", 1], ["Round of 16", 3],
  ["Quarter-finals", 6], ["Semi-finals", 10], ["Final", 15],
] as const) {
  test(stage + " adds cumulative progression points", () => {
    assert.equal(computeTeamPoints(empty, stage, false, 1), bonus);
  });
}

test("the championship itself adds no extra bonus", () => {
  assert.equal(computeTeamPoints({ wins: 7, draws: 1, losses: 0 }, "Final", true, 1), 37);
});

test("third-place play-off retains semi-final progression", () => {
  const stages = ["Semi-finals", "3rd Place Final"].map(normalizeRound);
  assert.equal(furthestStage(new Set(stages)), "Semi-finals");
});

test("each team is rounded before its points enter the player's total", () => {
  const points = [1, 2, 3, 4].map((pot) =>
    computeTeamPoints({ wins: 4, draws: 1, losses: 1 }, "Quarter-finals", false, pot)
  );
  assert.deepEqual(points, [19, 24, 29, 38]);
  assert.equal(points.reduce((a, b) => a + b), 110);
});

test("a level score counts as a draw for both sides even after penalties", () => {
  assert.equal(matchResult(0, 0), "draw");
  assert.equal(matchResult(2, 2), "draw");
  assert.equal(matchResult(2, 1), "win");
  assert.equal(matchResult(1, 2), "loss");
  assert.equal(computeTeamPoints({ ...empty, draws: 1 }, "Group Stage", false, 1), 1);
});

test("shared competition ranks skip places after ties", () => {
  assert.deepEqual(competitionRanks([85, 85, 74, 63, 63, 0]), [1, 1, 3, 4, 4, 6]);
  assert.deepEqual(competitionRanks([]), []);
});

test("ESPN full-time, extra time and shootouts remain distinct", () => {
  const status = (detail: string) => espnStatus({ type: { state: "post", completed: true, detail } });
  assert.equal(status("FT"), "FT");
  assert.equal(status("After extra time"), "AET");
  assert.equal(status("Penalties"), "PEN");
});

test("stoppage time and missing clocks", () => {
  assert.deepEqual(parseClock("90'+4"), { minute: 90, extra: 4 });
  assert.deepEqual(parseClock(null), { minute: null, extra: null });
});

test("xG uses the opposing keeper and requires both observations", () => {
  const block = (id: string, summary: string) =>
    ({ team: { id }, leaders: [{ leaders: [{ summary }] }] });
  const first = block("1", "0.00 xGC");
  assert.deepEqual(expectedGoalsByTeam({ leaders: [first, block("2", "1.25 xGC")] }),
    { "1": "1.25", "2": "0.00" });
  assert.deepEqual(expectedGoalsByTeam({ leaders: [first, block("2", "")] }), {});
});

test("polling fails closed without loading privileged configuration", async (t) => {
  const original = process.env.POLL_SECRET;
  t.after(() => {
    if (original === undefined) delete process.env.POLL_SECRET;
    else process.env.POLL_SECRET = original;
  });
  delete process.env.POLL_SECRET;
  for (const secret of [undefined, "   ", "local-test"]) {
    if (secret !== undefined) process.env.POLL_SECRET = secret;
    const response = await GET(new Request("http://localhost/api/poll", {
      headers: { authorization: "Bearer wrong" },
    }));
    assert.equal(response.status, 401);
  }
});
