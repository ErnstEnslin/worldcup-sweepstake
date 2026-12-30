// app/matches/[id]/page.tsx
import Link from "next/link";
import { getMatch, type MatchDetail } from "@/lib/archive";
type EventRow = MatchDetail["events"][number];
type TimelineEvent = ReturnType<typeof classify>;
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

  const detail = await getMatch(matchId);
  if (!detail) return <div className="panel p-8 text-center" style={{ color: "var(--muted)" }}>Match not found. <Link href="/matches" className="underline">Back to matches</Link></div>;
  const { match: m, events, stats, teamName: name } = detail;
  const live = LIVE_SET.has(m.status ?? ""), fin = FIN_SET.has(m.status ?? ""), played = live || fin;
  const homeId = m.home_team_id, awayId = m.away_team_id;
  const home = name.get(homeId) ?? "Home", away = name.get(awayId) ?? "Away";
  const feed = events.map(e => classify(e, homeId)).sort((a, b) => a.min - b.min);
  const goals = feed.filter(e => e.isGoal);
  const status = live ? LIVE_LABEL[m.status ?? ""] : !fin ? "Not started"
    : m.status === "PEN" ? "Full time (pens)" : m.status === "AET" ? "After extra time" : "Full time";

  return <>
    <AutoRefresh active={live} seconds={45} />
    <div className="stadium report">
      <div className="frame">
        <div className="eyebrow">{m.round} · {m.kickoff && fmtDateTime(new Date(m.kickoff))} SAST</div>
        <h1 className="headline"><span>{home}</span><b>{played ? `${m.home_goals ?? "—"}–${m.away_goals ?? "—"}` : "vs"}</b><span>{away}</span></h1>
        {status}
      </div>
    </div>
    <div className="frame">
      <div className="report-links"><Link href="/matches">← All matches</Link>{stats.length > 0 && <a href="#statistics">Statistics ↓</a>}</div>
      {goals.length > 0 && <>
        <h2 className="eyebrow">Score progression</h2>
        <ol className="rail">{goals.map((g, i) => {
          const count = goals.slice(0, i + 1).filter(goal => goal.scoringHome).length;
          return <li key={g.id}><small>{minute(g)}</small><b>{count}–{i + 1 - count}</b>{g.player ?? "—"}{g.isOG && " (OG)"}</li>;
        })}</ol>
      </>}
      <div className="report-columns">
        <section>
          <h2>Match events</h2>
          {!feed.length && <p>No events recorded.</p>}
          {feed.reverse().map(e => <div key={e.id} className={e.isGoal ? "event goal" : "event"}>
            <b>{minute(e)}</b>
            <div><strong>{e.isSub && "↑ "}{e.player ?? "—"}</strong>
              <small>{eventName(e)}{e.isSub && e.assist && " · ↓ " + e.assist}{e.isGoal && e.assist && " · Assist: " + e.assist}</small>
            </div>
            <small>{e.teamIsHome ? home : away}</small>
          </div>)}
        </section>
        {stats.length > 0 && <section id="statistics">
          <h2>Match statistics</h2>
          <div className="flex justify-between text-sm"><b className="winner">{home}</b><b>{away}</b></div>
          <StatsPanel stats={stats} homeId={homeId} awayId={awayId} />
        </section>}
      </div>
    </div>
  </>;
}

// classify a raw match_events row once, resolving own-goal ownership
function classify(e: EventRow, homeId: number | null) {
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

function minute(e: TimelineEvent) {
  return `${e.minute ?? 0}${e.extra ? `+${e.extra}` : ""}′`;
}

function eventName(e: TimelineEvent): string {
  if (e.isGoal) return `Goal${e.isOG ? " (own goal)" : e.isPen ? " (penalty)" : ""}`;
  if (e.isSub) return `Substitution`;
  if (e.isPenMiss) return `Penalty ${e.detail === "Saved" ? "saved" : "missed"}`;
  return `${e.isRed ? "Red card" : "Yellow card"}`;
}

function StatsPanel({ stats, homeId, awayId }: { stats: MatchDetail["stats"]; homeId: number | null; awayId: number | null }) {
  const home = stats.find((s) => s.team_id === homeId)?.stats ?? {};
  const away = stats.find((s) => s.team_id === awayId)?.stats ?? {};
  const num = (v: unknown) => (v == null ? 0 : parseFloat(String(v).replace("%", "")) || 0);
  const disp = (v: unknown) => (v == null ? "—" : String(v));

  // any stat not assigned to a group falls into a final "Other" section
  const known = new Set(STAT_GROUPS.flatMap((g) => g.keys));
  const extras = Object.keys({ ...home, ...away }).filter((k) => !known.has(k));
  const groups = extras.length ? [...STAT_GROUPS, { title: "Other", keys: extras }] : STAT_GROUPS;

  const StatRow = (k: string) => {
    const hv = num(home[k]), av = num(away[k]), tot = hv + av;
    const showBar = home[k] != null && away[k] != null && hv >= 0 && av >= 0 && tot > 0;
    const hpct = showBar ? (hv / tot) * 100 : 50;
    return (
      <div key={k}>
        <div className="flex justify-between text-sm mb-1">
          <span className="font-semibold tnum">{disp(home[k])}</span>
          <span style={{ color: "var(--muted)" }}>{STAT_LABEL[k] ?? k}</span>
          <span className="font-semibold tnum">{disp(away[k])}</span>
        </div>
        {showBar && (
          <div className="flex h-1 gap-0.5 overflow-hidden" style={{ background: "var(--border)" }}>
            <div style={{ width: `${hpct}%`, background: "var(--accent)" }} />
            <div style={{ flex: 1, background: "#95b6aa" }} />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="pt-5 space-y-6">
      {groups.map((g) => {
        const keys = g.keys.filter((k) => k in home || k in away);
        if (!keys.length) return null;
        return (
          <div key={g.title}>
            <div className="round mb-3">{g.title}</div>
            <div className="space-y-4">{keys.map(StatRow)}</div>
          </div>
        );
      })}
    </div>
  );
}
