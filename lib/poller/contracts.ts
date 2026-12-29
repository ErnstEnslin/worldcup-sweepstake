import { z } from "zod";

// Keep provider-specific fields at the HTTP boundary. Reject empty scores rather
// than coercing null or an empty string to a genuine zero.
const integer = z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)]);
const team = z.object({
  id: integer, displayName: z.string().optional(), name: z.string().optional(),
  abbreviation: z.string().optional(),
});
const status = z.object({
  type: z.object({
    state: z.string(), name: z.string().optional(), detail: z.string().optional(),
    completed: z.boolean().optional(),
  }),
});
const athlete = z.object({ displayName: z.string().optional() });
const detail = z.object({
  type: z.object({ text: z.string().optional() }).optional(),
  team: team.nullish(), clock: z.object({ displayValue: z.string() }).optional(),
  scoringPlay: z.boolean().optional(), ownGoal: z.boolean().optional(),
  penaltyKick: z.boolean().optional(), yellowCard: z.boolean().optional(),
  redCard: z.boolean().optional(), substitution: z.boolean().optional(),
  shootout: z.boolean().optional(), athletesInvolved: z.array(athlete).optional(),
  period: z.object({ type: z.unknown(), displayValue: z.string().optional() }).optional(),
  participants: z.array(z.object({ athlete: athlete.optional() })).optional(),
});
const event = z.object({
  id: integer, date: z.union([z.iso.datetime({ offset: true }), z.iso.datetime({ offset: true, precision: -1 })]),
  season: z.object({ slug: z.string().optional() }).optional(),
  status: status.optional(),
  competitions: z.array(z.object({
    status: status.optional(), altGameNote: z.string().nullish(),
    competitors: z.array(z.object({
      team: team.nullish(), homeAway: z.string(), score: integer.nullish(),
      winner: z.boolean().optional(),
    })),
    details: z.array(detail).optional(),
  })),
});
export const scoreboard = z.object({ events: z.array(event) });
const stat = z.object({ name: z.string(), displayValue: z.union([z.string(), z.number()]) });
const leaders = z.looseObject({
  team: team.optional(), name: z.string().optional(), displayName: z.string().optional(),
  leaders: z.array(z.object({
    leaders: z.array(z.object({ summary: z.string().optional() })).optional(),
  })).optional(),
});
export const summary = z.looseObject({
  header: z.object({ competitions: z.array(z.object({ details: z.array(detail).optional() })) }).optional(),
  keyEvents: z.array(detail).optional(),
  boxscore: z.looseObject({
    teams: z.array(z.object({ team, statistics: z.array(stat) })).length(2),
    players: z.array(z.unknown()).optional(),
  }),
  rosters: z.array(z.unknown()).optional(), leaders: z.array(leaders).optional(),
});

export type ScoreboardEvent = z.infer<typeof event>;
export type EventDetail = z.infer<typeof detail>;
export type Statistic = z.infer<typeof stat>;
export type Status = z.infer<typeof status>;
export type LeaderBlock = z.infer<typeof leaders>;
export type ExpectedGoalsInput = {
  leaders?: LeaderBlock[];
  boxscore?: { teams?: { team?: { id: string | number } }[] };
};
