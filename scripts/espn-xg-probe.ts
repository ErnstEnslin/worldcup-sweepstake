import { db } from "../lib/poller/db";
import { getSummary } from "../lib/poller/espn";

const XG = /xg|expected.?goal/i;

function walk(node: unknown, path: string, hits: string[]) {
  if (node == null) return;
  if (Array.isArray(node)) { node.forEach((v, i) => walk(v, `${path}[${i}]`, hits)); return; }
  if (typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (XG.test(k)) hits.push(`${path}.${k} = ${JSON.stringify(v)?.slice(0, 100)}`);
      if (typeof v === "string" && XG.test(v)) hits.push(`${path}.${k} (value) = "${v}"`);
      walk(v, `${path}.${k}`, hits);
    }
  }
}

(async () => {
  let eventId: string | number | null | undefined = process.argv[2];
  if (!eventId) {
    const { data } = await db.from("matches").select("espn_event_id, status")
      .in("status", ["FT", "AET", "PEN"]).not("espn_event_id", "is", null).limit(1).throwOnError();
    eventId = data?.[0]?.espn_event_id;
  }
  if (!eventId) { console.log("No finished match found; pass an id: npm run espn:xg-probe <id>"); process.exit(1); }

  console.log("Probing ESPN summary for event", eventId, "\n");
  const sum = await getSummary(eventId);

  const hits: string[] = [];
  walk(sum, "summary", hits);
  console.log(`=== xG matches (${hits.length}) ===`);
  if (!hits.length) console.log("  (none — ESPN is not returning xG for this match)");
  else [...new Set(hits)].slice(0, 100).forEach((h) => console.log("  " + h));

  console.log("\n=== boxscore.teams[0].statistics ===");
  for (const s of sum?.boxscore?.teams?.[0]?.statistics ?? []) console.log(`  ${s.name} = ${s.displayValue}`);

  console.log("\n=== structural hints ===");
  console.log("  boxscore.players:", (sum?.boxscore?.players ?? []).length, "| rosters:", (sum?.rosters ?? []).length, "| leaders:", (sum?.leaders ?? []).length);
  console.log("  leaders categories:", JSON.stringify((sum?.leaders ?? []).map((l) => l.name ?? l.displayName)));
  console.log("  top-level keys:", Object.keys(sum ?? {}).join(", "));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
