import Link from "next/link";
import { supabase } from "@/lib/supabase";
import AutoRefresh from "../auto-refresh";

export const revalidate = 0;

const FIN_SET = new Set(["FT", "AET", "PEN"]);
const LIVE_SET = new Set(["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"]);
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const dayLabel = (d: Date) => new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "long", day: "numeric", month: "long" }).format(d);
const fmtTime = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" }).format(d);

async function getData() {
  const [matchesRes, teamsRes] = await Promise.all([
    supabase.from("matches").select("id, round, kickoff, status, home_team_id, away_team_id, home_goals, away_goals, winner_team_id"),
    supabase.from("teams").select("id, name, flag"),
  ]);
  const teams = teamsRes.data ?? [];
  return {
    matches: matchesRes.data ?? [],
    teamName: new Map(teams.map((t: any) => [t.id, t.name])),
    teamFlag: new Map(teams.map((t: any) => [t.id, t.flag])),
  };
}

export default async function MatchesPage() {
  const { matches, teamName, teamFlag } = await getData();
  const enriched = (matches as any[]).filter((m) => m.kickoff).map((m) => ({ ...m, dt: new Date(m.kickoff) }));
  const upcoming = enriched.filter((m) => !FIN_SET.has(m.status)).sort((a, b) => a.dt - b.dt);
  const results = enriched.filter((m) => FIN_SET.has(m.status)).sort((a, b) => b.dt - a.dt);

  const hasLive = enriched.some((m) => LIVE_SET.has(m.status));

  return (
    <div className="space-y-12">
      <AutoRefresh active seconds={hasLive ? 45 : 300} />
      <section className="rise">
        <h1 className="section-title text-3xl sm:text-4xl mb-6">Fixtures</h1>
        <MatchList matches={upcoming} teamName={teamName} teamFlag={teamFlag} empty="No upcoming fixtures." />
      </section>
      <section className="rise" style={{ animationDelay: ".08s" }}>
        <h2 className="section-title text-2xl sm:text-3xl mb-6">Results</h2>
        <MatchList matches={results} teamName={teamName} teamFlag={teamFlag} empty="No results yet." />
      </section>
    </div>
  );
}

function MatchList({ matches, teamName, teamFlag, empty }: {
  matches: any[]; teamName: Map<number, string>; teamFlag: Map<number, string>; empty: string;
}) {
  if (!matches.length) return <div className="panel p-6 text-sm" style={{ color: "var(--muted)" }}>{empty}</div>;
  const groups: { key: string; label: string; items: any[] }[] = [];
  for (const m of matches) {
    const k = dayKey(m.dt);
    let g = groups.find((x) => x.key === k);
    if (!g) { g = { key: k, label: dayLabel(m.dt), items: [] }; groups.push(g); }
    g.items.push(m);
  }
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g.key}>
          <div className="text-xs uppercase tracking-wider mb-2" style={{ color: "var(--muted)" }}>{g.label}</div>
          <div className="panel overflow-hidden">
            {g.items.map((m) => {
              const live = LIVE_SET.has(m.status), fin = FIN_SET.has(m.status), played = live || fin;
              const status = live ? "LIVE" : fin ? (m.status === "PEN" ? "FT (pens)" : m.status === "AET" ? "AET" : "FT") : fmtTime(m.dt);
              return (
                <Link key={m.id} href={`/matches/${m.id}`} className="flex items-center gap-3 px-4 py-3 hover:opacity-90" style={{ borderTop: "1px solid var(--border)" }}>
                  <div className="flex-1 min-w-0 space-y-1">
                    <TeamLine flag={teamFlag.get(m.home_team_id)} name={teamName.get(m.home_team_id) ?? "?"} goals={played ? m.home_goals : null} win={m.winner_team_id === m.home_team_id} />
                    <TeamLine flag={teamFlag.get(m.away_team_id)} name={teamName.get(m.away_team_id) ?? "?"} goals={played ? m.away_goals : null} win={m.winner_team_id === m.away_team_id} />
                  </div>
                  <div className="text-xs text-right shrink-0 w-20 flex items-center justify-end gap-1.5" style={{ color: live ? "#ef4444" : "var(--muted)" }}>
                    {live && <span className="w-1.5 h-1.5 rounded-full animate-pulse inline-block" style={{ background: "#ef4444" }} />}
                    {status}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function TeamLine({ flag, name, goals, win }: { flag?: string; name: string; goals: number | null; win: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2 min-w-0">
        {flag && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={flag} alt="" width={20} height={15} style={{ borderRadius: 2 }} />
        )}
        <span className="truncate text-sm" style={{ fontWeight: win ? 700 : 500 }}>{name}</span>
      </span>
      <span className="font-display text-base tnum" style={{ color: goals == null ? "var(--muted)" : "var(--text)" }}>{goals == null ? "" : goals}</span>
    </div>
  );
}