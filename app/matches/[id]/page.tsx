// app/matches/[id]/page.tsx
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import AutoRefresh from "../../auto-refresh";

export const revalidate = 0;

const FIN_SET = new Set(["FT", "AET", "PEN"]);
const LIVE_SET = new Set(["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"]);
const LIVE_LABEL: Record<string, string> = {
  "1H": "1st half", HT: "Half time", "2H": "2nd half", ET: "Extra time",
  BT: "Break", P: "Penalties", SUSP: "Suspended", INT: "Interrupted", LIVE: "Live",
};
const fmtDateTime = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Johannesburg", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);

// Stats grouped into readable sections. "expected_goals" (xG) leads Attack; it
// only renders when the poller managed to derive an xG value from ESPN.
const STAT_GROUPS: { title: string; keys: string[] }[] = [
  { title: "Attack", keys: ["expected_goals", "Total Shots", "Shots on Goal", "Shots off Goal", "Blocked Shots", "Corner Kicks", "Offsides"] },
  { title: "Possession & passing", keys: ["Ball Possession", "Total passes", "Passes accurate", "Passes %", "Crosses", "Long Balls"] },
  { title: "Defence", keys: ["Tackles", "Interceptions", "Clearances", "Goalkeeper Saves"] },
  { title: "Discipline", keys: ["Fouls", "Yellow Cards", "Red Cards"] },
];
const STAT_LABEL: Record<string, string> = {
  "Ball Possession": "Possession",
  "Shots on Goal": "Shots on target",
  "Shots off Goal": "Shots off target",
  "Total passes": "Passes",
  "Passes accurate": "Accurate passes",
  "Passes %": "Pass accuracy",
  "Goalkeeper Saves": "Saves",
  expected_goals: "xG", 
  "Long Balls": "Long balls",
};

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
      <AutoRefresh active={live} seconds={45} />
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
              {live ? (LIVE_LABEL[m.status] ?? "Live") : fin ? (m.status === "PEN" ? "Full time (pens)" : m.status === "AET" ? "After extra time" : "Full time") : "Not started"}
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

// ---------- Match timeline: score-progression rail + event track + event feed ----------
const HOME_C = "#2563eb", AWAY_C = "#d946ef", GOAL_C = "#16a34a", YEL_C = "#eab308", RED_C = "#ef4444", MISS_C = "#9ca3af";

// classify a raw match_events row once, resolving own-goal ownership
function classify(e: any, homeId: number) {
  const isGoal = e.type === "Goal";
  const isCard = e.type === "Card";
  const isSub = e.type === "Substitution";
  const isPenMiss = e.type === "Penalty Miss";
  const isOG = e.detail === "Own Goal";
  const isPen = e.detail === "Penalty";
  const isRed = e.detail === "Red Card" || e.detail === "Second Yellow card";
  const teamIsHome = e.team_id === homeId;      // side the player belongs to
  const scoringHome = isOG ? !teamIsHome : teamIsHome; // side credited with the goal
  const min = (e.minute ?? 0) + (e.extra ?? 0);
  return { ...e, isGoal, isCard, isSub, isPenMiss, isOG, isPen, isRed, teamIsHome, scoringHome, min };
}

function Timeline({ events, homeId, awayId, homeName, awayName }: {
  events: any[]; homeId: number; awayId: number; homeName: string; awayName: string;
}) {
  const evs = events.map((e) => classify(e, homeId)).sort((a, b) => a.min - b.min);
  const goals = evs.filter((e) => e.isGoal);

  const maxMin = evs.length ? Math.max(90, ...evs.map((e) => e.min)) : 90;
  const axisMax = Math.max(90, Math.ceil(maxMin / 15) * 15);

  // --- shared time axis (left gutter holds the team lane labels) ---
  const W = 1000, PADL = 96, PADR = 28;
  const x = (m: number) => PADL + (Math.min(m, axisMax) / axisMax) * (W - PADL - PADR);
  const railY = 58, axisY = 140, homeY = 110, awayY = 178;

  // --- score progression: running scoreline at each goal ---
  let h = 0, a = 0;
  const rail = goals.map((g) => {
    if (g.scoringHome) h++; else a++;
    return { cx: x(g.min), h, a, home: g.scoringHome, min: g.min, player: g.player, isOG: g.isOG, isPen: g.isPen };
  });
  // lift score labels that would collide with the previous one
  let lastLbl = -Infinity, high = false;
  const railLabelY = rail.map((r) => {
    high = r.cx - lastLbl < 64 ? !high : false;
    lastLbl = r.cx;
    return high ? 28 : 44;
  });

  // --- event track: pack each lane left→right so markers never overlap ---
  const GAP = 22;
  const packLane = (items: any[]) => {
    let prev = -Infinity;
    return items.map((e) => {
      const cx = Math.max(x(e.min), prev + GAP);
      prev = cx;
      return { e, cx };
    });
  };
  const homeLane = packLane(evs.filter((e) => !e.isSub && (e.isGoal ? e.scoringHome : e.teamIsHome)));
  const awayLane = packLane(evs.filter((e) => !e.isSub && (e.isGoal ? !e.scoringHome : !e.teamIsHome)));

  const ticks: number[] = [];
  for (let t = 0; t <= axisMax; t += 15) ticks.push(t);
  const stoppages = [45, 90, 105, 120].filter((t) => t < axisMax);

  const marker = (item: any, laneY: number, keyPrefix: string, i: number) => {
    const { e, cx } = item;
    const title = `${label(e)} — ${e.player ?? "?"}`;
    if (e.isGoal) {
      return (
        <g key={`${keyPrefix}${i}`}>
          <circle cx={cx} cy={laneY} r={8} fill={e.isOG ? "none" : GOAL_C} stroke={e.isOG ? GOAL_C : "#fff"} strokeWidth={e.isOG ? 2 : 1.5} />
          {e.isPen && <circle cx={cx} cy={laneY} r={2.6} fill="#fff" />}
          <title>{title}</title>
        </g>
      );
    }
    if (e.isPenMiss) {
      return (
        <g key={`${keyPrefix}${i}`}>
          <circle cx={cx} cy={laneY} r={7} fill="none" stroke={MISS_C} strokeWidth={1.5} />
          <line x1={cx - 3} y1={laneY - 3} x2={cx + 3} y2={laneY + 3} stroke={MISS_C} strokeWidth={1.5} />
          <line x1={cx - 3} y1={laneY + 3} x2={cx + 3} y2={laneY - 3} stroke={MISS_C} strokeWidth={1.5} />
          <title>{title}</title>
        </g>
      );
    }
    return (
      <rect key={`${keyPrefix}${i}`} x={cx - 5} y={laneY - 7} width={10} height={14} rx={2}
        fill={e.isRed ? RED_C : YEL_C} stroke="#fff" strokeWidth={1}>
        <title>{title}</title>
      </rect>
    );
  };

  return (
    <div className="panel p-4 sm:p-5">
      <div className="overflow-x-auto">
        <svg viewBox="0 0 1000 200" width="100%" style={{ minWidth: 600 }}>
          {/* --- Score progression --- */}
          <text x={8} y={14} fontSize="11" letterSpacing="0.08em" fill="var(--muted)" style={{ textTransform: "uppercase" }}>Score progression</text>
          <line x1={x(0)} y1={railY} x2={x(axisMax)} y2={railY} stroke="var(--border)" strokeWidth={2} />
          {rail.length === 0 && (
            <text x={W / 2} y={railY - 8} textAnchor="middle" fontSize="12" fill="var(--muted)">Goalless so far</text>
          )}
          {rail.map((r, i) => (
            <g key={`r${i}`}>
              <line x1={r.cx} y1={railY} x2={r.cx} y2={railLabelY[i] + 6} stroke="var(--border)" strokeWidth={1} />
              <circle cx={r.cx} cy={railY} r={5} fill={r.home ? HOME_C : AWAY_C} stroke="#fff" strokeWidth={1.5} />
              <text x={r.cx} y={railLabelY[i]} textAnchor="middle" fontSize="13" fontWeight={700} fill="var(--text)" className="tnum">{r.h}–{r.a}</text>
            </g>
          ))}

          {/* --- Event track --- */}
          {/* stoppage / half markers */}
          {stoppages.map((t) => (
            <line key={`s${t}`} x1={x(t)} y1={homeY - 14} x2={x(t)} y2={awayY + 14} stroke="var(--border)" strokeDasharray="3 4" opacity={t === 45 ? 0.9 : 0.5} />
          ))}
          {/* axis + minute ticks */}
          <line x1={x(0)} y1={axisY} x2={x(axisMax)} y2={axisY} stroke="var(--border)" strokeWidth={2} />
          {ticks.map((t) => (
            <g key={`t${t}`}>
              <line x1={x(t)} y1={axisY - 3} x2={x(t)} y2={axisY + 3} stroke="var(--border)" />
              <text x={x(t)} y={157} textAnchor="middle" fontSize="10" fill="var(--muted)">{t}&apos;</text>
            </g>
          ))}
          {/* team lane labels (in the left gutter, clear of markers) */}
          <text x={8} y={homeY + 4} fontSize="11" fill={HOME_C} fontWeight={600}>{homeName}</text>
          <text x={8} y={awayY + 4} fontSize="11" fill={AWAY_C} fontWeight={600}>{awayName}</text>
          {/* markers */}
          {homeLane.map((it, i) => marker(it, homeY, "h", i))}
          {awayLane.map((it, i) => marker(it, awayY, "w", i))}
        </svg>
      </div>

      {/* legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs mt-1" style={{ color: "var(--muted)" }}>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full" style={{ background: GOAL_C }} /> Goal</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full border-2" style={{ borderColor: GOAL_C }} /> Own goal</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-2.5 h-3 rounded-sm" style={{ background: YEL_C }} /> Yellow</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-2.5 h-3 rounded-sm" style={{ background: RED_C }} /> Red</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full border-2" style={{ borderColor: MISS_C }} /> Missed pen</span>
      </div>

      {/* --- Event feed (newest first) --- */}
      <div className="mt-5">
        <div className="text-xs uppercase tracking-wider mb-1" style={{ color: "var(--muted)" }}>Events</div>
        <div>
          {[...evs].reverse().map((e, i) => {
            const teamHome = e.teamIsHome;
            const teamColor = teamHome ? HOME_C : AWAY_C;
            const teamName = teamHome ? homeName : awayName;
            const tag = e.isGoal
              ? (e.isOG ? "own goal" : e.isPen ? "penalty" : e.assist ? `assist: ${e.assist}` : null)
              : e.isPenMiss ? (e.detail === "Saved" ? "penalty saved" : "penalty missed")
              : e.isRed ? "red card" : null;
            return (
              <div key={`f${i}`} className="flex items-center gap-3 py-2" style={{ borderTop: i === 0 ? "none" : "1px solid var(--border)" }}>
                <span className="w-12 shrink-0 text-right font-display text-sm tnum" style={{ color: "var(--muted)" }}>{e.minute ?? 0}{e.extra ? `+${e.extra}` : ""}&apos;</span>
                <span className="text-lg leading-none w-6 text-center" aria-hidden>{icon(e)}</span>
                <span className="flex-1 min-w-0">
                  {e.isSub ? (
                  <span className="text-sm inline-flex items-center flex-wrap gap-x-1.5">
                    {e.player && (
                      <span><span aria-hidden style={{ color: GOAL_C }}>↑</span> <span className="font-semibold">{e.player}</span></span>
                    )}
                    {e.assist && (
                      <span style={{ color: "var(--muted)" }}><span aria-hidden style={{ color: RED_C }}>↓</span> {e.assist}</span>
                    )}
                    {!e.player && !e.assist && <span className="font-semibold">Substitution</span>}
                  </span>
                ) : (
                  <>
                    <span className="font-semibold text-sm">{e.player ?? "—"}</span>
                    {tag && <span className="text-xs ml-1.5" style={{ color: "var(--muted)" }}>· {tag}</span>}
                  </>
                )}
                </span>
                <span className="flex items-center gap-1.5 text-xs shrink-0" style={{ color: teamColor }}>
                  <span className="inline-block w-2 h-2 rounded-full" style={{ background: teamColor }} />
                  <span className="hidden sm:inline">{teamName}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// emoji icon + human label for an event (used by the feed and marker tooltips)
function icon(e: any): string {
  if (e.isGoal) return "⚽";
  if (e.isSub) return "🔄";
  if (e.isPenMiss) return "❌";
  return e.isRed ? "🟥" : "🟨";
}
function label(e: any): string {
  const m = `${e.minute ?? 0}${e.extra ? `+${e.extra}` : ""}'`;
  if (e.isGoal) return `${m} Goal${e.isOG ? " (own goal)" : e.isPen ? " (penalty)" : ""}`;
  if (e.isSub) return `${m} Substitution`;
  if (e.isPenMiss) return `${m} Penalty ${e.detail === "Saved" ? "saved" : "missed"}`;
  return `${m} ${e.isRed ? "Red card" : "Yellow card"}`;
}

function StatsPanel({ stats, homeId, awayId }: { stats: any[]; homeId: number; awayId: number }) {
  const home = stats.find((s) => s.team_id === homeId)?.stats ?? {};
  const away = stats.find((s) => s.team_id === awayId)?.stats ?? {};
  const num = (v: any) => (v == null ? 0 : parseFloat(String(v).replace("%", "")) || 0);
  const disp = (v: any) => (v == null ? "0" : String(v));

  // any stat not assigned to a group falls into a final "Other" section
  const known = new Set(STAT_GROUPS.flatMap((g) => g.keys));
  const extras = Object.keys({ ...home, ...away }).filter((k) => !known.has(k));
  const groups = extras.length ? [...STAT_GROUPS, { title: "Other", keys: extras }] : STAT_GROUPS;

  const StatRow = (k: string) => {
    const hv = num(home[k]), av = num(away[k]), tot = hv + av;
    const showBar = hv >= 0 && av >= 0 && tot > 0;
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
  };

  return (
    <div className="panel p-5 space-y-6">
      {groups.map((g) => {
        const keys = g.keys.filter((k) => k in home || k in away);
        if (!keys.length) return null;
        return (
          <div key={g.title}>
            <div className="text-xs uppercase tracking-wider mb-3" style={{ color: "var(--muted)" }}>{g.title}</div>
            <div className="space-y-4">{keys.map(StatRow)}</div>
          </div>
        );
      })}
    </div>
  );
}
