// scripts/espn-map.ts
//
// Builds the teams.espn_id crosswalk by matching your DB team names against the
// team names ESPN returns on the scoreboard. Run:  npm run espn:map
// Idempotent — safe to re-run after editing ALIAS / MANUAL below.

import { db } from "../lib/poller/db";
import { getScoreboard } from "../lib/poller/espn";

// Normalize a country name for fuzzy matching across the two providers.
function norm(s: string): string {
  return (s ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // strip accents (Türkiye, Curaçao)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Known label differences: our (API-Football) name  ->  ESPN name.
// Add any stragglers the script reports. Identity entries are harmless.
const ALIAS: Record<string, string> = {
  "czech republic": "czechia",
  "usa": "united states",
  "cape verde islands": "cape verde",
  "bosnia and herzegovina": "bosnia-herzegovina", // ESPN drops the "&"
};

// Last-resort manual overrides: our team id -> ESPN team id.
// Use only for teams the script still can't match, reading the ids it prints.
const MANUAL: Record<number, number> = {
  // 777: 1234,  // Türkiye -> <espn id from the printout>
};

(async () => {
  const events = await getScoreboard();

  // collect every unique ESPN team on the scoreboard
  const espnTeams = new Map<number, { name: string; abbr: string }>();
  for (const ev of events) {
    for (const c of ev.competitions?.[0]?.competitors ?? []) {
      const t = c.team;
      const name = t?.displayName ?? t?.name;
      if (t?.id && name) espnTeams.set(Number(t.id), { name, abbr: t.abbreviation ?? "" });
    }
  }
  const espnByNorm = new Map<string, number>();
  for (const [id, t] of espnTeams) espnByNorm.set(norm(t.name), id);

  const { data: ours } = await db.from("teams").select("id, name").throwOnError();
  const updates: { id: number; espn_id: number }[] = [];
  const unmatched: { id: number; name: string }[] = [];

  for (const t of ours ?? []) {
    if (MANUAL[t.id]) { updates.push({ id: t.id, espn_id: MANUAL[t.id] }); continue; }
    const aliased = ALIAS[norm(t.name)];
    const key = aliased ? norm(aliased) : norm(t.name);
    const espnId = espnByNorm.get(key);
    if (espnId) updates.push({ id: t.id, espn_id: espnId });
    else unmatched.push({ id: t.id, name: t.name });
  }

  for (const u of updates) {
    await db.from("teams").update({ espn_id: u.espn_id }).eq("id", u.id).throwOnError();
  }

  console.log(`\nMatched ${updates.length}/${(ours ?? []).length} teams.`);
  if (unmatched.length) {
    console.log(`\n⚠️  UNMATCHED — add to ALIAS or MANUAL, then re-run:`);
    unmatched.forEach((u) => console.log(`   our #${u.id}  "${u.name}"`));
    console.log(`\nESPN teams on the scoreboard:`);
    [...espnTeams.entries()]
      .sort((a, b) => a[1].name.localeCompare(b[1].name))
      .forEach(([id, t]) => console.log(`   espn ${String(id).padStart(6)}  ${t.name} (${t.abbr})`));
  } else {
    console.log("✅ All teams crosswalked.");
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
