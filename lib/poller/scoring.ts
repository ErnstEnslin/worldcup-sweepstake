// lib/poller/scoring.ts
// ============================================================
//  THE SCORING RULES — edit the numbers, re-run the poller.
// ============================================================
export const SCORING = {
  // ---- Match results: the ONLY base points ----
  win: 3,
  draw: 1,
  loss: 0,   // set negative (e.g. -1) if you ever want to punish defeats

  // ---- Small bonus for *reaching* each knockout round (CUMULATIVE) ----
  // "Reached" = the team has a fixture in that round. A team that reaches
  // the Final collects R32 + R16 + QF + SF + Final = 15 bonus points.
  stageBonus: {
    "Round of 32": 1,
    "Round of 16": 2,
    "Quarter-finals": 3,
    "Semi-finals": 4,
    "Final": 5,
  } as Record<string, number>,

  // Optional extra for winning the tournament. 0 = off (the final win already
  // scores as a normal win). Set e.g. 5 if you decide the champion deserves more.
  winnerBonus: 0,

  // ---- Pot multiplier ----
  // A team's WHOLE score (results + round bonuses) is multiplied by this,
  // based on the pot it was drawn from. Weaker pots are worth MORE, so an
  // underdog doing well pays off and all four of a player's picks stay
  // meaningful. (Pot 1 = strongest.) Set every value to 1 to turn it off.
  potMultiplier: {
    1: 1,     // strongest teams — no boost
    2: 1.25,
    3: 1.5,
    4: 2,     // weakest teams — biggest boost
  } as Record<number, number>,
};

// Ladder used to rank "furthest stage reached" and to sum stage bonuses.
export const STAGE_LADDER = [
  "Group Stage",
  "Round of 32",
  "Round of 16",
  "Quarter-finals",
  "Semi-finals",
  "Final",
];

// ---- Round-label normalisation -----------------------------------------
// IMPORTANT: API-Football's exact round strings for WC 2026 should be
// VERIFIED after your first data pull (see the "Go live" checklist).
// This maps whatever it sends to our canonical ladder names.
// Order matters: check "quarter"/"semi"/"3rd place" BEFORE the generic "final".
export function normalizeRound(raw: string | null): string {
  const r = (raw ?? "").toLowerCase();
  if (r.includes("group")) return "Group Stage";
  if (r.includes("round of 32") || r.includes("1/16")) return "Round of 32";
  if (r.includes("round of 16") || r.includes("1/8") || r.includes("8th finals"))
    return "Round of 16";
  if (r.includes("quarter") || r.includes("1/4")) return "Quarter-finals";
  if (r.includes("3rd place") || r.includes("third place")) return "3rd Place Final";
  if (r.includes("semi") || r.includes("1/2")) return "Semi-finals";
  if (r === "final" || r.includes("final")) return "Final";
  return raw ?? "Group Stage";
}

export function furthestStage(reached: Set<string>): string {
  let best = "Group Stage";
  let bestIdx = -1;
  for (const s of reached) {
    const i = STAGE_LADDER.indexOf(s);
    if (i > bestIdx) {
      bestIdx = i;
      best = STAGE_LADDER[i];
    }
  }
  return bestIdx >= 0 ? best : "Group Stage";
}

export function computeTeamPoints(
  s: { wins: number; draws: number; losses: number },
  furthest: string,
  isWinner: boolean,
  pot: number | null
): number {
  let p = 0;
  p += s.wins * SCORING.win;
  p += s.draws * SCORING.draw;
  p += s.losses * SCORING.loss;

  // small cumulative bonus for each knockout round the team reached
  const fi = STAGE_LADDER.indexOf(furthest);
  for (let i = 1; i <= fi; i++) {
    p += SCORING.stageBonus[STAGE_LADDER[i]] ?? 0;
  }
  if (isWinner) p += SCORING.winnerBonus;

  // multiply the whole total by the pot weighting (default 1 if pot unknown),
  // then round — team_stats.points is an integer column.
  const mult = (pot != null ? SCORING.potMultiplier[pot] : 1) ?? 1;
  return Math.round(p * mult);
}

/** The shootout winner advances but the recorded score determines points. */
export function matchResult(scored: number, conceded: number): "win" | "draw" | "loss" {
  if (scored === conceded) return "draw";
  return scored > conceded ? "win" : "loss";
}
