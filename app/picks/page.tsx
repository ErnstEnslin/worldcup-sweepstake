// app/picks/page.tsx
import { supabase } from "@/lib/supabase";

// Keep participant labels out of pre-rendered build artefacts.
export const revalidate = 0;

type TeamStats = Partial<Record<
  "played" | "wins" | "draws" | "losses" | "goals_for" | "goals_against" | "red_cards" | "points",
  number | null
>>;

// The public player relation exposes only the label needed for this page.
type PublicTeam = {
  name: string;
  flag: string | null;
  grp: string | null;
  pot: number | null;
  team_stats: TeamStats | TeamStats[] | null;
  picks: { players: { name: string } | null }[];
};

export default async function PicksPage() {
  const { data } = await supabase
    .from("teams")
    .select("name, flag, grp, pot, team_stats(played, wins, draws, losses, goals_for, goals_against, red_cards, points), picks(players(name))")
    .overrideTypes<PublicTeam[], { merge: false }>();

  const rows = (data ?? []).map((t) => {
    const st = Array.isArray(t.team_stats) ? t.team_stats[0] : t.team_stats;
    const s = st ?? {};
    const owners = (t.picks ?? []).map((p) => p.players?.name).filter(Boolean);
    return { ...t, st: s, gd: (s.goals_for ?? 0) - (s.goals_against ?? 0), owner: owners.length ? owners.join(", ") : "—" };
  });

  rows.sort((a, b) => {
    const pts = (b.st.points ?? 0) - (a.st.points ?? 0);          // points, high → low
    if (pts !== 0) return pts;
    if (b.gd !== a.gd) return b.gd - a.gd;                         // goal difference, high → low
    const grp = String(a.grp ?? "").localeCompare(String(b.grp ?? "")); // group A → L
    if (grp !== 0) return grp;
    return String(a.pot ?? "").localeCompare(String(b.pot ?? ""));    // stable final tiebreak on pot
  });

  return (
    <section className="rise">
      <h1 className="section-title text-3xl sm:text-4xl mb-6">Teams &amp; Owners</h1>
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left uppercase tracking-wider text-xs" style={{ background: "var(--head-bg)", color: "var(--head-text)" }}>
              <th className="px-3 py-3 text-center">Pot</th>
              <th className="px-3 py-3">Grp</th>
              <th className="px-3 py-3">Team</th>
              <th className="px-3 py-3">Owner(s)</th>
              <th className="px-3 py-3 text-center">P</th>
              <th className="px-3 py-3 text-center">W-D-L</th>
              <th className="px-3 py-3 text-center">GF-GA</th>
              <th className="px-3 py-3 text-center">GD</th>
              <th className="px-3 py-3 text-center">🟥</th>
              <th className="px-3 py-3 text-right">Pts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i: number) => (
              <tr key={i} className="lb-row" style={{ borderTop: "1px solid var(--border)" }}>
                <td className="px-3 py-2 text-center">
                  <span className="inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: "var(--panel-2)", border: "1px solid var(--border)" }}>{r.pot ?? "—"}</span>
                </td>
                <td className="px-3 py-2">{r.grp ?? "—"}</td>
                <td className="px-3 py-2 font-semibold">
                  <span className="inline-flex items-center gap-2">
                    {r.flag && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={r.flag} alt="" width={22} height={16} className="rounded-sm shrink-0" style={{ border: "1px solid var(--border)", objectFit: "cover" }} />
                    )}
                    {r.name}
                  </span>
                </td>
                <td className="px-3 py-2" style={{ color: "var(--muted)" }}>{r.owner}</td>
                <td className="px-3 py-2 text-center tnum">{r.st.played ?? 0}</td>
                <td className="px-3 py-2 text-center tnum">{r.st.wins ?? 0}-{r.st.draws ?? 0}-{r.st.losses ?? 0}</td>
                <td className="px-3 py-2 text-center tnum">{r.st.goals_for ?? 0}-{r.st.goals_against ?? 0}</td>
                <td className="px-3 py-2 text-center tnum font-semibold" style={{ color: r.gd > 0 ? "#2e9e5b" : r.gd < 0 ? "#d9544d" : "var(--muted)" }}>
                  {r.gd > 0 ? `+${r.gd}` : r.gd}
                </td>
                <td className="px-3 py-2 text-center tnum">{r.st.red_cards ?? 0}</td>
                <td className="px-3 py-2 text-right font-display tnum" style={{ color: "var(--accent)" }}>{r.st.points ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
