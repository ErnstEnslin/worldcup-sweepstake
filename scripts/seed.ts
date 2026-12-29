// scripts/seed.ts
import { db } from "../lib/poller/db";
import { getTeams, getStandings } from "../lib/poller/api";

// Pull a real group letter ("A".."L") from API-Football's standings label.
// Skips supplementary tables such as "Ranking of third-placed teams".
function parseGroup(raw: string | null): string | null {
  const s = (raw ?? "").trim();
  const m = s.match(/group\s+([a-z0-9]+)/i); // matches "Group A".."Group L"
  if (m) return m[1].toUpperCase();
  if (/^[a-z]$/i.test(s)) return s.toUpperCase(); // a bare "A"/"H" label
  return null; // anything else (the third-placed ranking table) is ignored
}

// ============================================================
//  STEP B — fill these in AFTER running `npm run seed -- teams`.
// ============================================================

// Pot for each team, keyed by the API-Football team id printed in step A.
// 4 pots; with 48 teams that's 12 per pot. Pot 1 = strongest (your call).
const POTS: Record<number, number> = {
  // 2384: 1,   // example: France -> pot 1
  // 26:   1,   // example: Brazil -> pot 1
     770:  4,  //[A] Czech Republic
      16:  2,  //[A] Mexico
    1531:  3,  //[A] South Africa
    1113:  4,  //[B] Bosnia & Herzegovina
    5529:  2,  //[B] Canada
      15:  2,  //[B] Switzerland
       6:  1,  //[C] Brazil
      31:  2,  //[C] Morocco
    1108:  3,  //[C] Scotland
    2380:  3,  //[D] Paraguay
     777:  4,  //[D] Türkiye
    2384:  2,  //[D] USA
    5530:  4,  //[E] Curaçao
    2382:  2,  //[E] Ecuador
      25:  1,  //[E] Germany
      12:  2,  //[F] Japan
    1118:  1,  //[F] Netherlands
      28:  3,  //[F] Tunisia
       1:  1,  //[G] Belgium
      32:  3,  //[G] Egypt
    4673:  4,  //[G] New Zealand
    1533:  4,  //[H] Cape Verde Islands
       9:  1,  //[H] Spain
       7:  2,  //[H] Uruguay
       2:  1,  //[I] France
    1090:  3,  //[I] Norway
      13:  2,  //[I] Senegal
    1532:  3,  //[J] Algeria
      26:  1,  //[J] Argentina
    1548:  4,  //[J] Jordan
       8:  2,  //[K] Colombia
    1508:  4,  //[K] Congo DR
      27:  1,  //[K] Portugal
       3:  2,  //[L] Croatia
      10:  1,  //[L] England
      11:  3,  //[L] Panama
      20:  2,  //[Ranking of third-placed teams] Australia
     775:  2,  //[Ranking of third-placed teams] Austria
    1504:  4,  //[Ranking of third-placed teams] Ghana
    2386:  4,  //[Ranking of third-placed teams] Haiti
      22:  2,  //[Ranking of third-placed teams] Iran
    1567:  4,  //[Ranking of third-placed teams] Iraq
    1501:  3,  //[Ranking of third-placed teams] Ivory Coast
    1569:  3,  //[Ranking of third-placed teams] Qatar
      23:  3,  //[Ranking of third-placed teams] Saudi Arabia
      17:  2,  //[Ranking of third-placed teams] South Korea
       5:  4,  //[Ranking of third-placed teams] Sweden
    1568:  3  //[Ranking of third-placed teams] Uzbekistan
};

// Each colleague and the four team ids they drew (order = pot 1,2,3,4).
const PLAYERS_AND_PICKS: { name: string; teamIds: [number, number, number, number] }[] = [
  // { name: "JC",     teamIds: [2384, 6, 1118, 25] },
  // { name: "Najmul", teamIds: [26,   2, 770,  21] },
  // ...one entry per player...
];

// ============================================================
//  STEP A — pull teams + groups (run this first; no edits needed)
// ============================================================
async function seedTeams() {
  const teamsResp = await getTeams();
  const teams = (teamsResp.response ?? []).map((r) => ({
    id: r.team.id, name: r.team.name, code: r.team.code, flag: r.team.logo,
  }));

  // Group letters come from the standings endpoint (may be empty pre-tournament).
  const groupOf: Record<number, string> = {};
  try {
    const st = await getStandings();
    const groups = st.response?.[0]?.league?.standings ?? [];
    for (const g of groups) {
      for (const row of g) {
        const grp = parseGroup(row.group);
        if (grp) groupOf[row.team.id] = grp; // ignore "Ranking of third-placed teams" etc.
      }
    }
  } catch {
    console.log("Standings/groups not available yet — you can set `grp` later.");
  }

  // Upsert name/code/flag/grp only — do NOT overwrite pots on re-run.
  const rows = teams.map((t) => ({
    id: t.id, name: t.name, code: t.code, flag: t.flag,
    grp: groupOf[t.id] ?? null,
  }));
  await db.from("teams").upsert(rows, { onConflict: "id" }).throwOnError();

  console.log(`\nSeeded ${rows.length} teams. Copy these IDs into POTS / PLAYERS_AND_PICKS:\n`);
  rows
    .sort((a, b) => (a.grp ?? "").localeCompare(b.grp ?? "") || a.name.localeCompare(b.name))
    .forEach((t) => console.log(`  ${String(t.id).padStart(6)}  ${t.grp ? "[" + t.grp + "] " : ""}${t.name}`));
}

// ============================================================
//  STEP C — apply pots + insert players & picks (run last)
// ============================================================
async function applyAssignments() {
  for (const [idStr, pot] of Object.entries(POTS)) {
    await db.from("teams").update({ pot }).eq("id", Number(idStr)).throwOnError();
  }

  const seen = new Set<string>();
  for (const entry of PLAYERS_AND_PICKS) {
    // Order-independent signature of the four teams. Teams may overlap between
    // players, but the full set of four must be unique.
    const sig = [...entry.teamIds].sort((a, b) => a - b).join("-");
    if (seen.has(sig)) {
      throw new Error(`"${entry.name}" has the same four teams as an earlier player. Overlaps are fine, but not all four.`);
    }
    seen.add(sig);

    const { data: player, error } = await db
      .from("players")
      .insert({ name: entry.name, combo_signature: sig })
      .select("id").single();
    // 23505 = unique_violation: this exact combo already exists from a previous run.
    if (error || !player) {
      throw new Error(`Could not add "${entry.name}": ${error?.message ?? "insert failed"}`);
    }
    const rows = entry.teamIds.map((team_id, i) => ({
      player_id: player.id, team_id, pot: i + 1,
    }));
    const { error: pErr } = await db.from("picks").insert(rows).throwOnError();
    if (pErr) throw pErr;
    console.log(`Added ${entry.name} with ${rows.length} picks.`);
  }
  console.log("Assignments applied.");
}

const mode = process.argv[2];
(async () => {
  if (mode === "teams") await seedTeams();
  else if (mode === "assign") await applyAssignments();
  else console.log('Usage: npm run seed -- teams   |   npm run seed -- assign');
})().catch((e) => { console.error(e); process.exit(1); });
