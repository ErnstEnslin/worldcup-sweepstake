// app/picks/page.tsx
import { getMatches, getTeams } from "@/lib/archive";

// Keep participant labels out of pre-rendered build artefacts.
export const revalidate = 0;

export default async function PicksPage() {
  const [data, { matches }] = await Promise.all([getTeams(), getMatches()]);
  const rows = data.map(t => {
    const s = t.team_stats;
    const owners = (t.picks ?? []).map((p) => p.players?.name).filter(Boolean);
    return { ...t, st: s, gd: (s?.goals_for ?? 0) - (s?.goals_against ?? 0), owner: owners.length ? owners.join(", ") : "—" };
  });

  rows.sort((a, b) => {
    const pts = (b.st?.points ?? 0) - (a.st?.points ?? 0);          // points, high → low
    if (pts !== 0) return pts;
    if (b.gd !== a.gd) return b.gd - a.gd;                         // goal difference, high → low
    const grp = String(a.grp ?? "").localeCompare(String(b.grp ?? "")); // group A → L
    if (grp !== 0) return grp;
    return String(a.pot ?? "").localeCompare(String(b.pot ?? ""));    // stable final tiebreak on pot
  });

  // Championship depends on the final, independently of sweepstake points.
  const winner = matches.find(m => m.round === "Final")?.winner_team_id;
  const champion = rows.find(t => t.id === winner);
  const players = new Set(data.flatMap(t => t.picks.map(p => p.players?.name)).filter(Boolean));
  const columns = ["Team", "Owners", "Pot", "Grp", "P", "W-D-L", "GF-GA", "GD", "Red", "Pts"];
  return <>
    {champion?.st && <div className="stadium champions">
      <div className="frame">
        <div className="eyebrow">World champions / 2026</div>
        <div className="headline">{champion.name} <b>{champion.st.points} pts</b></div>
        {champion.st.played} played · {champion.st.wins} wins · {champion.st.draws} {champion.st.draws === 1 ? "draw" : "draws"} · {champion.st.losses} losses
      </div>
    </div>}
    <div className="frame">
      <div className="section-heading"><h1>Teams &amp; owners</h1><span>{rows.length} teams · {players.size} players</span></div>
      <table className="teams" aria-label="Team results">
        <thead><tr>{columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{rows.map(r => {
          const s = r.st;
          const values = [r.pot, r.grp, s?.played, s && [s.wins, s.draws, s.losses].join("-"),
            s && [s.goals_for, s.goals_against].join("-"), s && (r.gd > 0 ? "+" + r.gd : r.gd), s?.red_cards];
          return <tr key={r.id}>
            <th scope="row">{r.name}</th><td>{r.owner}</td>
            {values.map((value, i) => <td key={columns[i + 2]} data-label={columns[i + 2]}>{value ?? "—"}</td>)}
            <td>{s?.points ?? "—"}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </>;
}
