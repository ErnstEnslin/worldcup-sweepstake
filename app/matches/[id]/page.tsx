import Link from "next/link";
import { supabase } from "@/lib/supabase";

export const revalidate = 0;

const FIN_SET = new Set(["FT", "AET", "PEN"]);
const LIVE_SET = new Set(["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"]);
const fmtDateTime = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Johannesburg", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);

const STAT_ORDER = [
  "Ball Possession", "expected_goals", "Total Shots", "Shots on Goal", "Shots off Goal",
  "Blocked Shots", "Corner Kicks", "Offsides", "Fouls", "Yellow Cards", "Red Cards",
  "Goalkeeper Saves", "Total passes", "Passes accurate", "Passes %",
  // richer ESPN-only rows
  "Tackles", "Interceptions", "Clearances", "Crosses", "Long Balls",
];
const STAT_LABEL: Record<string, string> = {
  "Ball Possession": "Possession",
  "Shots on Goal": "Shots on target",
  "Shots off Goal": "Shots off target",
  "Total passes": "Passes",
  "Passes accurate": "Accurate passes",
  "Passes %": "Pass accuracy",
  expected_goals: "xG",
  "Long Balls": "Long balls",
};

const STAT_HIDE = new Set(["goals_prevented"]);

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const matchId = Number(id);

  const [matchRes, evRes, statRes, teamsRes] = await Promise.all([
    supabase.from("matches").select("*").eq("id", matchId).maybeSingle(),
    supabase.from("match_events").select("*").eq("match_id", matchId).order("minute", { ascending: true }),
    supabase.from("match_stats").select("*").eq("match_id", matchId),
    supabase.from("teams").select("id, name, flag"),
  ]);

  const m: any = matchRes.data;
  if (!m) return <div className="panel p-8 text-center" style={{ color: "var(--muted)" }}>Match not found. <Link href="/matches" className="underline">Back to matches</Link></div>;

  const teams = teamsRes.data ?? [];
  const name = new Map(teams.map((t: any) => [t.id, t.name]));
  const flag = new Map(teams.map((t: any) => [t.id, t.flag]));
  const events: any[] = evRes.data ?? [];
  const stats: any[] = statRes.data ?? [];

  const live = LIVE_SET.has(m.status), fin = FIN_SET.has(m.status), played = live || fin;
  const homeId = m.home_team_id, awayId = m.away_team_id;

  return (
    <div className="space-y-8">
      <Link href="/matches" className="text-sm hover:opacity-80" style={{ color: "var(--muted)" }}>← All matches</Link>

      {/* HEADER */}
      <div className="panel p-6">
        <div className="text-xs uppercase tracking-wider mb-5 text-center" style={{ color: "var(--muted)" }}>
          {m.round} · {m.kickoff ? fmtDateTime(new Date(m.kickoff)) : ""}
        </div>
        <div className="grid grid-cols-3 items-center gap-3">
          <TeamBig flag={flag.get(homeId)} name={name.get(homeId) ?? "?"} />
          <div className="text-center">
            {played
              ? <div className="font-display text-4xl tnum">{m.home_goals ?? 0}<span className="opacity-40 mx-1">–</span>{m.away_goals ?? 0}</div>
              : <div className="font-display text-2xl" style={{ color: "var(--muted)" }}>vs</div>}
            <div className="text-xs mt-2 flex items-center justify-center gap-1.5" style={{ color: live ? "#ef4444" : "var(--muted)" }}>
              {live && <span className="w-1.5 h-1.5 rounded-full animate-pulse inline-block" style={{ background: "#ef4444" }} />}
              {live ? (m.status === "HT" ? "Half time" : "Live") : fin ? (m.status === "PEN" ? "Full time (pens)" : m.status === "AET" ? "After extra time" : "Full time") : "Not started"}
            </div>
          </div>
          <TeamBig flag={flag.get(awayId)} name={name.get(awayId) ?? "?"} />
        </div>
      </div>

      {/* TIMELINE */}
      <section className="rise">
        <h2 className="font-display text-lg mb-3" style={{ color: "var(--accent)" }}>Timeline</h2>
        {played && events.length
          ? <Timeline events={events} homeId={homeId} awayId={awayId} homeName={name.get(homeId) ?? "Home"} awayName={name.get(awayId) ?? "Away"} />
          : <div className="panel p-6 text-sm" style={{ color: "var(--muted)" }}>{played ? "No event data yet — it appears after the next poll." : "Match hasn't started."}</div>}
      </section>

      {/* STATS */}
      {stats.length > 0 && (
        <section className="rise" style={{ animationDelay: ".06s" }}>
          <h2 className="font-display text-lg mb-3" style={{ color: "var(--accent)" }}>Match statistics</h2>
          <StatsPanel stats={stats} homeId={homeId} awayId={awayId} />
        </section>
      )}
    </div>
  );
}

function TeamBig({ flag, name }: { flag?: string; name: string }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      {flag && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={flag} alt="" width={48} height={36} style={{ borderRadius: 3 }} />
      )}
      <div className="font-semibold text-sm sm:text-base leading-tight">{name}</div>
    </div>
  );
}

// ---------- SVG timeline: event markers (top) + cumulative goals (bottom) ----------
function Timeline({ events, homeId, awayId, homeName, awayName }: {
  events: any[]; homeId: number; awayId: number; homeName: string; awayName: string;
}) {
  const W = 1000, PAD = 46;
  const mAbs = (e: any) => (e.minute ?? 0) + (e.extra ?? 0);
  const maxEv = events.length ? Math.max(...events.map(mAbs)) : 90;
  const axisMax = Math.max(90, Math.ceil(maxEv / 15) * 15);
  const x = (min: number) => PAD + (Math.min(min, axisMax) / axisMax) * (W - 2 * PAD);

  const axisY = 92, homeLaneY = 56, awayLaneY = 128;

  const goals = events.filter((e) => e.type === "Goal").map((e) => {
    const scoringHome = e.detail === "Own Goal" ? e.team_id !== homeId : e.team_id === homeId;
    return { min: mAbs(e), home: scoringHome, og: e.detail === "Own Goal", e };
  }).sort((a, b) => a.min - b.min);
  const cards = events.filter((e) => e.type === "Card").map((e) => ({
    min: mAbs(e), home: e.team_id === homeId,
    red: e.detail === "Red Card" || e.detail === "Second Yellow card", e,
  }));

  const homeGoals = goals.filter((g) => g.home), awayGoals = goals.filter((g) => !g.home);
  const cumTop = 200, cumBot = 286, gmax = Math.max(1, homeGoals.length, awayGoals.length);
  const yc = (c: number) => cumBot - (c / gmax) * (cumBot - cumTop);
  const step = (side: { min: number }[]) => {
    let d = `M ${x(0)} ${yc(0)}`, c = 0;
    for (const g of side) { d += ` L ${x(g.min)} ${yc(c)}`; c++; d += ` L ${x(g.min)} ${yc(c)}`; }
    return d + ` L ${x(axisMax)} ${yc(c)}`;
  };

  const ticks: number[] = [];
  for (let t = 0; t <= axisMax; t += 15) ticks.push(t);

  return (
    <div className="panel p-4 overflow-x-auto">
      <svg viewBox="0 0 1000 300" width="100%" style={{ minWidth: 560 }}>
        {/* axis + ticks */}
        <line x1={PAD} y1={axisY} x2={W - PAD} y2={axisY} stroke="var(--border)" strokeWidth={2} />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} y1={axisY - 4} x2={x(t)} y2={axisY + 4} stroke="var(--border)" />
            <text x={x(t)} y={axisY + 20} textAnchor="middle" fontSize="11" fill="var(--muted)">{t}'</text>
          </g>
        ))}
        <line x1={x(45)} y1={36} x2={x(45)} y2={axisY} stroke="var(--border)" strokeDasharray="3 3" />

        {/* lane labels */}
        <text x={PAD} y={homeLaneY - 14} fontSize="11" fill="var(--muted)">{homeName}</text>
        <text x={PAD} y={awayLaneY + 22} fontSize="11" fill="var(--muted)">{awayName}</text>

        {/* goal markers */}
        {goals.map((g, i) => (
          <g key={`g${i}`}>
            <circle cx={x(g.min)} cy={g.home ? homeLaneY : awayLaneY} r={7} fill="#16a34a" stroke="#fff" strokeWidth={1.5}>
              <title>{`${g.min}' Goal${g.og ? " (OG)" : ""} — ${g.e.player ?? ""}`}</title>
            </circle>
          </g>
        ))}
        {/* card markers */}
        {cards.map((c, i) => (
          <rect key={`c${i}`} x={x(c.min) - 4} y={(c.home ? homeLaneY : awayLaneY) - 6} width={8} height={12} rx={1.5}
            fill={c.red ? "#ef4444" : "#eab308"} stroke="#fff" strokeWidth={1}>
            <title>{`${c.min}' ${c.red ? "Red" : "Yellow"} card — ${c.e.player ?? ""}`}</title>
          </rect>
        ))}

        {/* cumulative goals */}
        <text x={PAD} y={186} fontSize="11" fill="var(--muted)">Cumulative goals</text>
        <path d={step(homeGoals)} fill="none" stroke="#2563eb" strokeWidth={2.5} />
        <path d={step(awayGoals)} fill="none" stroke="#d946ef" strokeWidth={2.5} />
        {homeGoals.map((g, i) => <circle key={`hg${i}`} cx={x(g.min)} cy={yc(i + 1)} r={3.5} fill="#2563eb" />)}
        {awayGoals.map((g, i) => <circle key={`ag${i}`} cx={x(g.min)} cy={yc(i + 1)} r={3.5} fill="#d946ef" />)}

        {/* legend */}
        <g fontSize="11" fill="var(--text)">
          <rect x={W - 230} y={180} width={10} height={10} fill="#2563eb" /><text x={W - 215} y={189}>{homeName}</text>
          <rect x={W - 120} y={180} width={10} height={10} fill="#d946ef" /><text x={W - 105} y={189}>{awayName}</text>
        </g>
      </svg>
      <div className="flex gap-4 text-xs mt-2" style={{ color: "var(--muted)" }}>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full" style={{ background: "#16a34a" }} /> Goal</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-2.5 h-3" style={{ background: "#eab308" }} /> Yellow</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-2.5 h-3" style={{ background: "#ef4444" }} /> Red</span>
      </div>
    </div>
  );
}

function StatsPanel({ stats, homeId, awayId }: { stats: any[]; homeId: number; awayId: number }) {
  const home = stats.find((s) => s.team_id === homeId)?.stats ?? {};
  const away = stats.find((s) => s.team_id === awayId)?.stats ?? {};
  const keys = [...STAT_ORDER.filter((k) => k in home || k in away),
    ...Object.keys({ ...home, ...away }).filter((k) => !STAT_ORDER.includes(k))];
  const num = (v: any) => (v == null ? 0 : parseFloat(String(v).replace("%", "")) || 0);
  const disp = (v: any) => (v == null ? "0" : String(v));

  return (
    <div className="panel p-5 space-y-4">
      {keys.map((k) => {
        const hv = num(home[k]), av = num(away[k]), tot = hv + av;
        const showBar = hv >= 0 && av >= 0 && tot > 0; // guard against odd/negative values
        const hpct = showBar ? (hv / tot) * 100 : 50;
        return (
          <div key={k}>
            <div className="flex justify-between text-sm mb-1">
              <span className="font-semibold tnum">{disp(home[k])}</span>
              <span style={{ color: "var(--muted)" }}>{STAT_LABEL[k] ?? k}</span>
              <span className="font-semibold tnum">{disp(away[k])}</span>
            </div>
            {showBar && (
              <div className="flex h-2 rounded overflow-hidden" style={{ background: "var(--border)" }}>
                <div style={{ width: `${hpct}%`, background: "#2563eb" }} />
                <div style={{ flex: 1, background: "#d946ef" }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
