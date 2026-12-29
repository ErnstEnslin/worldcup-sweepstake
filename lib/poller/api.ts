import { z } from "zod";
// lib/poller/api.ts
const LEAGUE_ID = 1;     // FIFA World Cup in API-Football
const SEASON = 2026;

const BASE = "https://v3.football.api-sports.io";
const KEY = process.env.API_FOOTBALL_KEY;
if (!KEY) throw new Error("Missing API_FOOTBALL_KEY");

// Last seen value of the daily remaining-requests header (for logging/safety).
export let lastRemaining: string | null = null;

async function getJson(path: string): Promise<unknown> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "x-apisports-key": KEY! },
  });
  lastRemaining = res.headers.get("x-ratelimit-requests-remaining");
  if (!res.ok) throw new Error(`API ${path} -> HTTP ${res.status}`);
  const json = z.looseObject({ errors: z.union([z.array(z.unknown()), z.record(z.string(), z.unknown())]).nullish() }).parse(await res.json());
  const errs = json.errors;
  const hasErr = Array.isArray(errs)
    ? errs.length > 0
    : errs && Object.keys(errs).length > 0;
  if (hasErr) throw new Error(`API ${path} errors: ${JSON.stringify(errs)}`);
  return json;
}

export const getFixtures = () =>
  getJson(`/fixtures?league=${LEAGUE_ID}&season=${SEASON}`);

export const getEvents = (fixtureId: number) =>
  getJson(`/fixtures/events?fixture=${fixtureId}`);

const teams = z.object({ response: z.array(z.object({
  team: z.object({ id: z.number(), name: z.string(), code: z.string().nullish(), logo: z.string().nullish() }),
})) });
export const getTeams = async () =>
  teams.parse(await getJson(`/teams?league=${LEAGUE_ID}&season=${SEASON}`));

const standings = z.object({ response: z.array(z.object({
  league: z.object({ standings: z.array(z.array(z.object({
    team: z.object({ id: z.number() }), group: z.string(),
  }))) }),
})) });
export const getStandings = async () =>
  standings.parse(await getJson(`/standings?league=${LEAGUE_ID}&season=${SEASON}`));

export const getStatistics = (fixtureId: number) =>
  getJson(`/fixtures/statistics?fixture=${fixtureId}`);
