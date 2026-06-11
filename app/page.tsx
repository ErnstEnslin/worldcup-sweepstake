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

  // Teams column (pot order), per-PLAYER aggregates, and per-TEAM stats
  const teamsByPlayer = new Map<number, { pot: number; name: string }[]>();
  const playerAgg = new Map<number, { name: string; gf: number; ga: number; red: number; yellow: number; played: number }>();
  const teamMap = new Map<number, { team: string; pot: number | null; gf: number; ga: number; red: number; yellow: number; played: number; stage: string; owners: string[] }>();

  for (const p of picks as any[]) {
    const t = p.teams;
    const st = one<any>(t?.team_stats) ?? {};

    const arr = teamsByPlayer.get(p.player_id) ?? [];
    arr.push({ pot: p.pot ?? 99, name: t?.name ?? "?" });
    teamsByPlayer.set(p.player_id, arr);

    const agg = playerAgg.get(p.player_id) ?? { name: p.players?.name ?? "—", gf: 0, ga: 0, red: 0, yellow: 0, played: 0 };
    agg.gf += st.goals_for ?? 0;
    agg.ga += st.goals_against ?? 0;
    agg.red += st.red_cards ?? 0;
    agg.yellow += st.yellow_cards ?? 0;
    agg.played += st.played ?? 0;
    playerAgg.set(p.player_id, agg);

    if (t) {
      const existing = teamMap.get(t.id);
      if (existing) { existing.owners.push(p.players?.name ?? "—"); continue; }
      teamMap.set(t.id, {
        team: t.name ?? "—", pot: t.pot ?? null,
        gf: st.goals_for ?? 0, ga: st.goals_against ?? 0,
        red: st.red_cards ?? 0, yellow: st.yellow_cards ?? 0,
        played: st.played ?? 0, stage: st.furthest_stage ?? "Group Stage",
        owners: [p.players?.name ?? "—"],
      });
    }
  }

  // ---------- player awards ----------
  const players = [...playerAgg.values()];
  const activePlayers = players.filter((p) => p.played > 0);

  const top = <T,>(arr: T[], key: (x: T) => number) =>
    arr.length ? arr.reduce((b, x) => (key(x) > key(b) ? x : b), arr[0]) : null;
  const low = <T,>(arr: T[], key: (x: T) => number) =>
    arr.length ? arr.reduce((b, x) => (key(x) < key(b) ? x : b), arr[0]) : null;

  const pGoldenBoot = top(activePlayers, (x) => x.gf);
  const pIronCurtain = low(activePlayers, (x) => x.ga);
  const pSieve = top(activePlayers, (x) => x.ga);
  const pDirtiest = activePlayers.length
    ? activePlayers.slice().sort((a, b) => b.red - a.red || b.yellow - a.yellow)[0]
    : null;

  // ---------- team awards ----------
  const teams = [...teamMap.values()];
  const activeTeams = teams.filter((t) => t.played > 0);

  const tGoldenBoot = top(activeTeams, (x) => x.gf);
  const tIronCurtain = low(activeTeams, (x) => x.ga);
  const tSieve = top(activeTeams, (x) => x.ga);
  const tDirtiest = activeTeams.length
    ? activeTeams.slice().sort((a, b) => b.red - a.red || b.yellow - a.yellow)[0]
    : null;
  const cinderella = teams
    .filter((o) => o.pot === 4)
    .sort((a, b) => STAGE_RANK.indexOf(b.stage) - STAGE_RANK.indexOf(a.stage))[0] ?? null;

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

        <AwardGroup label="Player Awards" sub="Stats summed across each player's four teams">
          <Award title="🥅 Golden Boot" subtitle="Most goals scored"
            value={pGoldenBoot ? `${pGoldenBoot.name} (${pGoldenBoot.gf})` : "—"} />
          <Award title="🧱 Iron Curtain" subtitle="Fewest goals conceded"
            value={pIronCurtain ? `${pIronCurtain.name} (${pIronCurtain.ga})` : "—"} />
          <Award title="🕳️ The Sieve" subtitle="Most goals conceded"
            value={pSieve ? `${pSieve.name} (${pSieve.ga})` : "—"} />
          <Award title="🟥 Dirtiest Squad" subtitle="Most red cards"
            value={pDirtiest ? `${pDirtiest.name} (${pDirtiest.red}R / ${pDirtiest.yellow}Y)` : "—"} />
        </AwardGroup>

        <AwardGroup label="Team Awards" sub="Individual team performances" className="mt-8">
          <Award title="🥅 Golden Boot" subtitle="Most goals scored"
            value={tGoldenBoot ? `${tGoldenBoot.team} (${tGoldenBoot.gf})` : "—"}
            owner={tGoldenBoot?.owners.join(", ")} />
          <Award title="🧱 Iron Curtain" subtitle="Fewest goals conceded"
            value={tIronCurtain ? `${tIronCurtain.team} (${tIronCurtain.ga})` : "—"}
            owner={tIronCurtain?.owners.join(", ")} />
          <Award title="🕳️ The Sieve" subtitle="Most goals conceded"
            value={tSieve ? `${tSieve.team} (${tSieve.ga})` : "—"}
            owner={tSieve?.owners.join(", ")} />
          <Award title="🟥 Dirtiest Team" subtitle="Most red cards"
            value={tDirtiest ? `${tDirtiest.team} (${tDirtiest.red}R / ${tDirtiest.yellow}Y)` : "—"}
            owner={tDirtiest?.owners.join(", ")} />
          <Award title="✨ Cinderella" subtitle="Pot 4 team gone furthest"
            value={cinderella ? `${cinderella.team} (${cinderella.stage})` : "—"}
            owner={cinderella?.owners.join(", ")} />
          <Award title="💥 Biggest Win" subtitle="Largest winning margin"
            value={biggest ? biggest.line : "—"} />
        </AwardGroup>
      </section>

      <ScoringInfo />
    </div>
  );
}

function AwardGroup({ label, sub, className, children }: { label: string; sub?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <div className="mb-3">
        <div className="font-display text-lg" style={{ color: "var(--accent)" }}>{label}</div>
        {sub && <div className="text-xs" style={{ color: "var(--muted)" }}>{sub}</div>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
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
