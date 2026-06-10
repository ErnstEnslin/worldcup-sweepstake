// app/page.tsx
import { supabase } from "@/lib/supabase";
import ScoringInfo from "./scoring-info";

export const revalidate = 60;

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

const STAGE_RANK = ["Group Stage", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Final"];

async function getData() {
  const [standingsRes, picksRes, matchesRes, teamsRes] = await Promise.all([
    supabase.from("standings")
      .select("player_id, total_points, player:players(name)")
      .order("total_points", { ascending: false }),
    supabase.from("picks")
      .select("player_id, pot, players(name), teams(id, name, grp, pot, team_stats(goals_for, goals_against, red_cards, yellow_cards, points, furthest_stage, played))"),
    supabase.from("matches")
      .select("home_team_id, away_team_id, home_goals, away_goals, status")
      .in("status", ["FT", "AET", "PEN"]),
    supabase.from("teams").select("id, name"),
  ]);

  return {
    standings: standingsRes.data ?? [],
    picks: picksRes.data ?? [],
    matches: matchesRes.data ?? [],
    teamName: new Map((teamsRes.data ?? []).map((t: any) => [t.id, t.name])),
  };
}

export default async function Page() {
  const { standings, picks, matches, teamName } = await getData();

  // each player's teams in pot order (for the "Teams" column)
  const teamsByPlayer = new Map<number, { pot: number; name: string }[]>();
  // team -> stats + owners (for the awards)
  const teamMap = new Map<number, { team: string; pot: number | null; gf: number; ga: number; red: number; yellow: number; played: number; stage: string; owners: string[] }>();

  for (const p of picks as any[]) {
    const t = p.teams;
    const arr = teamsByPlayer.get(p.player_id) ?? [];
    arr.push({ pot: p.pot ?? 99, name: t?.name ?? "?" });
    teamsByPlayer.set(p.player_id, arr);

    if (!t) continue;
    const ownerName = p.players?.name ?? "—";
    const existing = teamMap.get(t.id);
    if (existing) { existing.owners.push(ownerName); continue; }
    const st = one<any>(t.team_stats) ?? {};
    teamMap.set(t.id, {
      team: t.name ?? "—", pot: t.pot ?? null,
      gf: st.goals_for ?? 0, ga: st.goals_against ?? 0,
      red: st.red_cards ?? 0, yellow: st.yellow_cards ?? 0,
      played: st.played ?? 0, stage: st.furthest_stage ?? "Group Stage",
      owners: [ownerName],
    });
  }
  const teams = [...teamMap.values()];

  const max = (arr: any[], key: (x: any) => number) => arr.reduce((b, x) => (key(x) > key(b) ? x : b), arr[0]);
  const min = (arr: any[], key: (x: any) => number) => arr.reduce((b, x) => (key(x) < key(b) ? x : b), arr[0]);
  const playedTeams = teams.filter((o) => o.played > 0);

  const goldenBoot = playedTeams.length ? max(playedTeams, (x) => x.gf) : null;
  const ironCurtain = playedTeams.length ? min(playedTeams, (x) => x.ga) : null;
  const dirtiest = teams.length ? teams.slice().sort((a, b) => b.red - a.red || b.yellow - a.yellow)[0] : null;
  const cinderella = teams.filter((o) => o.pot === 4).sort((a, b) => STAGE_RANK.indexOf(b.stage) - STAGE_RANK.indexOf(a.stage))[0] ?? null;

  let biggest: { line: string; diff: number } | null = null;
  for (const m of matches as any[]) {
    if (m.home_goals == null || m.away_goals == null) continue;
    const diff = Math.abs(m.home_goals - m.away_goals);
    if (!biggest || diff > biggest.diff) {
      biggest = { diff, line: `${teamName.get(m.home_team_id) ?? "?"} ${m.home_goals}–${m.away_goals} ${teamName.get(m.away_team_id) ?? "?"}` };
    }
  }

  const rankColor = (i: number) =>
    i === 0 ? "var(--gold-bright)" : i === 1 ? "var(--silver)" : i === 2 ? "var(--bronze)" : "var(--muted)";

  return (
    <div className="space-y-12">
      {/* LEADERBOARD */}
      <section className="rise">
        <h1 className="section-title text-3xl sm:text-4xl mb-6">Leaderboard</h1>
        <div className="panel overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left uppercase tracking-wider text-xs" style={{ background: "var(--head-bg)", color: "var(--head-text)" }}>
                <th className="px-4 py-3 w-14 text-center">#</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3 hidden sm:table-cell">Teams</th>
                <th className="px-4 py-3 text-right">Pts</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s: any, i: number) => {
                const list = (teamsByPlayer.get(s.player_id) ?? []).slice().sort((a, b) => a.pot - b.pot);
                const teamsStr = list.map((x) => x.name).join(" · ");
                return (
                  <tr key={s.player_id} className="lb-row" style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="px-4 py-3 text-center font-display text-xl" style={{ color: rankColor(i) }}>{i + 1}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{s.player?.name ?? "—"}</div>
                      <div className="text-xs sm:hidden mt-0.5" style={{ color: "var(--muted)" }}>{teamsStr}</div>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell text-sm" style={{ color: "var(--muted)" }}>{teamsStr}</td>
                    <td className="px-4 py-3 text-right font-display text-2xl tnum">{s.total_points}</td>
                  </tr>
                );
              })}
              {standings.length === 0 && (
                <tr><td className="px-4 py-8 text-center" style={{ color: "var(--muted)" }} colSpan={4}>No standings yet — seed players and run the poller.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* AWARDS */}
      <section className="rise" style={{ animationDelay: ".08s" }}>
        <h2 className="section-title text-2xl sm:text-3xl mb-6">Fun Awards</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Award title="🥅 Golden Boot" subtitle="Most goals scored" value={goldenBoot ? `${goldenBoot.team} (${goldenBoot.gf})` : "—"} owner={goldenBoot?.owners.join(", ")} />
          <Award title="🧱 Iron Curtain" subtitle="Fewest goals conceded" value={ironCurtain ? `${ironCurtain.team} (${ironCurtain.ga})` : "—"} owner={ironCurtain?.owners.join(", ")} />
          <Award title="🟥 Dirtiest Team" subtitle="Most red cards" value={dirtiest ? `${dirtiest.team} (${dirtiest.red}R / ${dirtiest.yellow}Y)` : "—"} owner={dirtiest?.owners.join(", ")} />
          <Award title="✨ Cinderella" subtitle="Pot 4 team gone furthest" value={cinderella ? `${cinderella.team} (${cinderella.stage})` : "—"} owner={cinderella?.owners.join(", ")} />
          <Award title="💥 Biggest Win" subtitle="Largest winning margin" value={biggest ? biggest.line : "—"} />
        </div>
      </section>
      <ScoringInfo />
    </div>
  );
}

function Award({ title, subtitle, value, owner }: { title: string; subtitle: string; value: string; owner?: string }) {
  return (
    <div className="panel p-5 transition hover:-translate-y-0.5">
      <div className="font-semibold">{title}</div>
      <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>{subtitle}</div>
      <div className="font-display text-lg mt-3" style={{ color: "var(--accent)" }}>{value}</div>
      {owner && (
        <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>
          owned by <span className="font-semibold" style={{ color: "var(--text)" }}>{owner}</span>
        </div>
      )}
    </div>
  );
}
