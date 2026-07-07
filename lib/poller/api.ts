// lib/poller/api.ts
const LEAGUE_ID = 1;     // FIFA World Cup in API-Football
const SEASON = 2026;

const BASE = "https://v3.football.api-sports.io";
const KEY = process.env.API_FOOTBALL_KEY;
if (!KEY) throw new Error("Missing API_FOOTBALL_KEY");

// Last seen value of the daily remaining-requests header (for logging/safety).
export let lastRemaining: string | null = null;

async function getJson(path: string): Promise<any> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "x-apisports-key": KEY! },
  });
  lastRemaining = res.headers.get("x-ratelimit-requests-remaining");
  if (!res.ok) throw new Error(`API ${path} -> HTTP ${res.status}`);
  const json = await res.json();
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

export const getTeams = () =>
  getJson(`/teams?league=${LEAGUE_ID}&season=${SEASON}`);

export const getStandings = () =>
  getJson(`/standings?league=${LEAGUE_ID}&season=${SEASON}`);

export const getStatistics = (fixtureId: number) =>
  getJson(`/fixtures/statistics?fixture=${fixtureId}`);