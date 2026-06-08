// app/picks/page.tsx
import { supabase } from "@/lib/supabase";

export const revalidate = 60;

export default async function PicksPage() {
  const { data } = await supabase
    .from("teams")
    .select("name, grp, pot, team_stats(played, wins, draws, losses, goals_for, goals_against, red_cards, points), picks(players(name))")
    .order("pot", { ascending: true })
    .order("grp", { ascending: true });

  const rows = (data ?? []).map((t: any) => {
    const st = Array.isArray(t.team_stats) ? t.team_stats[0] : t.team_stats;
    const owners = (t.picks ?? []).map((p: any) => p.players?.name).filter(Boolean);
    const owner = owners.length ? owners.join(", ") : "—";
    return { ...t, st: st ?? {}, owner };
  });

  return (
    <section>
      <h1 className="font-display text-2xl mb-4 tracking-wide" style={{ color: "var(--pitch)" }}>
        TEAMS &amp; OWNERS
      </h1>
      <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "rgba(0,0,0,0.08)", background: "white" }}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left" style={{ background: "var(--pitch)", color: "var(--cream)" }}>
              <th className="px-3 py-3">Pot</th>
              <th className="px-3 py-3">Grp</th>
              <th className="px-3 py-3">Team</th>
              <th className="px-3 py-3">Owner(s)</th>
              <th className="px-3 py-3 text-center">P</th>
              <th className="px-3 py-3 text-center">W-D-L</th>
              <th className="px-3 py-3 text-center">GF-GA</th>
              <th className="px-3 py-3 text-center">🟥</th>
              <th className="px-3 py-3 text-right">Pts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r: any, i: number) => (
              <tr key={i} className="border-t" style={{ borderColor: "rgba(0,0,0,0.06)" }}>
                <td className="px-3 py-2">{r.pot ?? "—"}</td>
                <td className="px-3 py-2">{r.grp ?? "—"}</td>
                <td className="px-3 py-2 font-semibold">{r.name}</td>
                <td className="px-3 py-2">{r.owner}</td>
                <td className="px-3 py-2 text-center">{r.st.played ?? 0}</td>
                <td className="px-3 py-2 text-center">{r.st.wins ?? 0}-{r.st.draws ?? 0}-{r.st.losses ?? 0}</td>
                <td className="px-3 py-2 text-center">{r.st.goals_for ?? 0}-{r.st.goals_against ?? 0}</td>
                <td className="px-3 py-2 text-center">{r.st.red_cards ?? 0}</td>
                <td className="px-3 py-2 text-right font-display">{r.st.points ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}