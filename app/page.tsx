// app/page.tsx
import { supabase } from "@/lib/supabase";

// Re-read the database every 60s so the page reflects the latest poll
// without a redeploy.
export const revalidate = 60;

type Standing = { total_points: number; breakdown: Record<string, number>; player: { name: string } | null };

// helper: Supabase returns a 1:1 embed as an object, but be defensive
function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

async function getData() {
  const [standingsRes, picksRes, matchesRes, teamsRes] = await Promise.all([
    supabase.from("standings")
      .select("total_points, breakdown, player:players(name)")
      .order("total_points", { ascending: false }),
    supabase.from("picks")
      .select("players(name), teams(id, name, grp, pot, team_stats(goals_for, goals_against, red_cards, yellow_cards, points, furthest_stage, played))"),
    supabase.from("matches")
      .select("home_team_id, away_team_id, home_goals, away_goals, status")
      .in("status", ["FT", "AET", "PEN"]),
    supabase.from("teams").select("id, name"),
  ]);

  return {
    standings: (standingsRes.data ?? []) as unknown as Standing[],
    picks: picksRes.data ?? [],
    matches: matchesRes.data ?? [],
    teamName: new Map((teamsRes.data ?? []).map((t: any) => [t.id, t.name])),
  };
}

const STAGE_RANK = ["Group Stage", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Final"];

export default async function Page() {
  const { standings, picks, matches, teamName } = await getData();

  // Group picks by team so each team appears once and carries ALL its owners
  // (a team can be drawn by several players).
  const teamMap = new Map<number, {
    team: string; pot: number | null;
    gf: number; ga: number; red: number; yellow: number;
    played: number; stage: string; owners: string[];
  }>();
  for (const p of picks as any[]) {
    const t = p.teams;
    if (!t) continue;
    const ownerName = p.players?.name ?? "—";
    const existing = teamMap.get(t.id);
    if (existing) {
      existing.owners.push(ownerName);
      continue;
    }
    const st = one<any>(t.team_stats) ?? {};
    teamMap.set(t.id, {
      team: t.name ?? "—",
      pot: t.pot ?? null,
      gf: st.goals_for ?? 0,
      ga: st.goals_against ?? 0,
      red: st.red_cards ?? 0,
      yellow: st.yellow_cards ?? 0,
      played: st.played ?? 0,
      stage: st.furthest_stage ?? "Group Stage",
      owners: [ownerName],
    });
  }
  const teams = [...teamMap.values()];

  const max = (arr: any[], key: (x: any) => number) =>
    arr.reduce((b, x) => (key(x) > key(b) ? x : b), arr[0]);
  const min = (arr: any[], key: (x: any) => number) =>
    arr.reduce((b, x) => (key(x) < key(b) ? x : b), arr[0]);

  const playedTeams = teams.filter((o) => o.played > 0);

  const goldenBoot = playedTeams.length ? max(playedTeams, (x) => x.gf) : null;
  const ironCurtain = playedTeams.length ? min(playedTeams, (x) => x.ga) : null;
  const dirtiest = teams.length
    ? teams.slice().sort((a, b) => b.red - a.red || b.yellow - a.yellow)[0]
    : null;
  const cinderella = teams
    .filter((o) => o.pot === 4)
    .sort((a, b) => STAGE_RANK.indexOf(b.stage) - STAGE_RANK.indexOf(a.stage))[0] ?? null;

  // Biggest single win across all finished matches
  let biggest: { line: string; diff: number } | null = null;
  for (const m of matches as any[]) {
    if (m.home_goals == null || m.away_goals == null) continue;
    const diff = Math.abs(m.home_goals - m.away_goals);
    if (!biggest || diff > biggest.diff) {
      biggest = {
        diff,
        line: `${teamName.get(m.home_team_id) ?? "?"} ${m.home_goals}–${m.away_goals} ${teamName.get(m.away_team_id) ?? "?"}`,
      };
    }
  }

  return (
    <div className="space-y-10">
      {/* LEADERBOARD */}
      <section>
        <h1 className="font-display text-2xl mb-4 tracking-wide" style={{ color: "var(--pitch)" }}>
          LEADERBOARD
        </h1>
        <div className="overflow-hidden rounded-xl border" style={{ borderColor: "rgba(0,0,0,0.08)", background: "white" }}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left" style={{ background: "var(--pitch)", color: "var(--cream)" }}>
                <th className="px-4 py-3 w-12">#</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Teams</th>
                <th className="px-4 py-3 text-right">Points</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s, i) => (
                <tr key={i} className="border-t" style={{ borderColor: "rgba(0,0,0,0.06)" }}>
                  <td className="px-4 py-3 font-display text-lg" style={{ color: i === 0 ? "var(--gold)" : "var(--pitch)" }}>
                    {i + 1}
                  </td>
                  <td className="px-4 py-3 font-semibold">{s.player?.name ?? "—"}</td>
                  <td className="px-4 py-3 text-xs opacity-70">
                    {Object.keys(s.breakdown ?? {}).join(" · ")}
                  </td>
                  <td className="px-4 py-3 text-right font-display text-xl">{s.total_points}</td>
                </tr>
              ))}
              {standings.length === 0 && (
                <tr><td className="px-4 py-6 opacity-60" colSpan={4}>No standings yet — seed players and run the poller.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-xs opacity-60 mt-2">Ties are broken by table order; tweak in the SQL/query if you want a tie‑break rule.</p>
      </section>

      {/* AWARDS */}
      <section>
        <h2 className="font-display text-2xl mb-4 tracking-wide" style={{ color: "var(--pitch)" }}>
          FUN AWARDS
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Award title="🥅 Golden Boot" subtitle="Most goals scored"
            value={goldenBoot ? `${goldenBoot.team} (${goldenBoot.gf})` : "—"}
            owner={goldenBoot?.owners.join(", ")} />
          <Award title="🧱 Iron Curtain" subtitle="Fewest goals conceded"
            value={ironCurtain ? `${ironCurtain.team} (${ironCurtain.ga})` : "—"}
            owner={ironCurtain?.owners.join(", ")} />
          <Award title="🟥 Dirtiest Team" subtitle="Most red cards"
            value={dirtiest ? `${dirtiest.team} (${dirtiest.red}R / ${dirtiest.yellow}Y)` : "—"}
            owner={dirtiest?.owners.join(", ")} />
          <Award title="✨ Cinderella" subtitle="Pot 4 team gone furthest"
            value={cinderella ? `${cinderella.team} (${cinderella.stage})` : "—"}
            owner={cinderella?.owners.join(", ")} />
          <Award title="💥 Biggest Win" subtitle="Largest winning margin"
            value={biggest ? biggest.line : "—"} />
        </div>
      </section>
    </div>
  );
}

function Award({ title, subtitle, value, owner }: { title: string; subtitle: string; value: string; owner?: string }) {
  return (
    <div className="rounded-xl border p-4" style={{ borderColor: "rgba(0,0,0,0.08)", background: "white" }}>
      <div className="font-semibold">{title}</div>
      <div className="text-xs opacity-60">{subtitle}</div>
      <div className="font-display text-lg mt-2" style={{ color: "var(--pitch)" }}>{value}</div>
      {owner && <div className="text-xs mt-1">owned by <span className="font-semibold">{owner}</span></div>}
    </div>
  );
}