import Podium from "./podium";
// app/page.tsx
import { competitionRanks } from "@/lib/standings";
import type { ReactNode } from "react";
import { getLeaderboard, type Match } from "@/lib/archive";
import { summariseAwards } from "@/lib/awards";
import ScoringInfo from "./scoring-info";
import AutoRefresh from "./auto-refresh";
import Link from "next/link";

export const revalidate = 0; // was 60 — render fresh each request so live scores aren't stale

const FIN_SET = new Set(["FT", "AET", "PEN"]);
const LIVE_SET = new Set(["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"]);
export default async function Page() {
  const data = await getLeaderboard();
  const { standings, matches, teamName, teamFlag } = data;
  const { teamsByPlayer, pBootVal, pCurtainVal, pSieveVal, pDirtyVal, tBoot, tCurtain, tSieve, tDirty, cinderella, biggestLines } = summariseAwards(data);
  const now = new Date();
  const hasLive = matches.some((m) => LIVE_SET.has(m.status ?? ""));
  const rankColor = (i: number) =>
    i === 0 ? "var(--gold-bright)" : i === 1 ? "var(--silver)" : i === 2 ? "var(--bronze)" : "var(--muted)";

  const ranks = competitionRanks(standings.map((row) => row.total_points));

  const final = matches.find(m => m.round === "Final" && FIN_SET.has(m.status ?? ""));
  // A three-step podium cannot represent shared places without excluding someone.
  const showPodium = final && ranks[2] === 3 && ranks[1] === 2 && ranks[3] !== 3;
  return <>
    {showPodium && <Podium leaders={standings.slice(0, 3).map(s => ({
      name: s.player?.name ?? "—", points: s.total_points,
    }))} />}
    <div className="frame space-y-12">
      <AutoRefresh active seconds={hasLive ? 45 : 300} />

      <LiveStrip matches={matches} teamName={teamName} teamFlag={teamFlag} now={now} />

      {/* LEADERBOARD */}
      <section>
        <div className="section-heading">
          <h1>{final ? "Final standings" : "Leaderboard"}</h1>
          {final && <Link href={`/matches/${final.id}`}>
            {teamName.get(final.home_team_id)} <b>{final.home_goals}–{final.away_goals}</b> {teamName.get(final.away_team_id)}
            {final.status === "AET" && " · After extra time"}{final.status === "PEN" && " · Penalties"}
          </Link>}
        </div>
        <div>
          <table className="w-full text-sm board">
            <thead>
              <tr className="text-left uppercase tracking-wider text-xs" style={{ background: "var(--head-bg)", color: "var(--head-text)" }}>
                <th className="px-4 py-3 w-14 text-center">#</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3 hidden sm:table-cell">Teams</th>
                <th className="px-4 py-3 text-right">Pts</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s, i) => {
                const rank = ranks[i];
                const list = (teamsByPlayer.get(s.player_id) ?? []).slice().sort((a, b) => a.pot - b.pot);
                const bd: Record<string, number> = s.breakdown ?? {};
                return (
                  <tr key={s.player_id} className="lb-row" style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="px-4 py-3 text-center font-display text-xl" style={{ color: rankColor(rank - 1) }}>{rank}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{s.player?.name ?? "—"}</div>
                      <div className="sm:hidden mt-1"><TeamChips list={list} breakdown={bd} /></div>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell"><TeamChips list={list} breakdown={bd} /></td>
                    <td className="px-4 py-3 text-right font-display text-2xl tnum">{s.total_points}</td>
                  </tr>
                );
              })}
              {standings.length === 0 && (
                <tr><td className="px-4 py-8 text-center" style={{ color: "var(--muted)" }} colSpan={4}>No standings available.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* AWARDS */}
      <section className="rise" style={{ animationDelay: ".08s" }}>
        <h2 className="section-title text-2xl sm:text-3xl mb-6">Fun Awards</h2>

        <AwardGroup label="Player Awards" sub="Stats summed across each player's four teams · ties shared">
          <Award title="🥅 Golden Boot" subtitle="Most goals scored" value={pBootVal} />
          <Award title="🧱 Iron Curtain" subtitle="Fewest goals conceded" value={pCurtainVal} />
          <Award title="🕳️ The Sieve" subtitle="Most goals conceded" value={pSieveVal} />
          <Award title="🟥 Dirtiest Squad" subtitle="Most red cards" value={pDirtyVal} />
        </AwardGroup>

        <AwardGroup label="Team Awards" sub="Individual team performances · ties shared" className="mt-8">
          <TeamAward title="🥅 Golden Boot" subtitle="Most goals scored"
            winners={tBoot.show ? tBoot.winners : []} amount={tBoot.show ? tBoot.amount : null} />
          <TeamAward title="🧱 Iron Curtain" subtitle="Fewest goals conceded"
            winners={tCurtain.show ? tCurtain.winners : []} amount={tCurtain.show ? tCurtain.amount : null} />
          <TeamAward title="🕳️ The Sieve" subtitle="Most goals conceded"
            winners={tSieve.show ? tSieve.winners : []} amount={tSieve.show ? tSieve.amount : null} />
          <TeamAward title="🟥 Dirtiest Team" subtitle="Most red cards"
            winners={tDirty.show ? tDirty.winners : []} amount={tDirty.show ? tDirty.amount : null} />
          <TeamAward title="✨ Cinderella" subtitle="Pot 4 team gone furthest"
            winners={cinderella.show ? cinderella.winners : []} amount={cinderella.show ? cinderella.amount : null} />
          <Award title="💥 Biggest Win" subtitle="Largest winning margin"
            value={biggestLines.length ? biggestLines.join(" · ") : "—"} />
        </AwardGroup>
      </section>

      <ScoringInfo />
    </div>
  </>;
}

// ---------- Live score strip ----------
function LiveStrip({ matches, teamName, teamFlag, now }: {
  matches: Match[]; teamName: Map<number | null, string>; teamFlag: Map<number | null, string | undefined>; now: Date;
}) {
  const sastDay = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const fmtTime = (d: Date) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" }).format(d);

  const LIVE_LABEL: Record<string, string> = {
    "1H": "1st half", HT: "Half time", "2H": "2nd half", ET: "Extra time",
    BT: "Break", P: "Penalties", SUSP: "Suspended", INT: "Interrupted", LIVE: "Live",
  };

  const enriched = matches
    .filter((m): m is Match & { kickoff: string } => !!m.kickoff)
    .map((m) => ({ ...m, dt: new Date(m.kickoff) }));

  const today = sastDay(now);
  const isLive = (m: Match) => LIVE_SET.has(m.status ?? "");
  const isFin = (m: Match) => FIN_SET.has(m.status ?? "");

  let show = enriched.filter((m) => isLive(m) || sastDay(m.dt) === today);
  let heading = enriched.some(isLive) ? "Live now" : "Today's matches";

  if (!show.length) {
    const next = enriched.filter((m) => m.dt.getTime() > now.getTime()).sort((a, b) => a.dt.getTime() - b.dt.getTime())[0];
    if (next) { show = [next]; heading = "Next up"; }
  }
  if (!show.length) return null;

  const rank = (m: Match) => (isLive(m) ? 0 : isFin(m) ? 2 : 1);
  show.sort((a, b) => rank(a) - rank(b) || a.dt.getTime() - b.dt.getTime());

  const anyLive = show.some(isLive);

  return (
    <section className="rise">
      <div className="flex items-center gap-2 mb-3">
        {anyLive && <span className="inline-block w-2.5 h-2.5 rounded-full animate-pulse" style={{ background: "#ef4444" }} />}
        <h2 className="font-display text-lg" style={{ color: "var(--accent)" }}>{heading}</h2>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1">
        {show.map((m) => {
          const live = isLive(m);
          const played = live || isFin(m);
          const status = live ? (LIVE_LABEL[m.status ?? ""] ?? "Live")
            : isFin(m) ? (m.status === "PEN" ? "FT (pens)" : m.status === "AET" ? "AET" : "Full time")
            : fmtTime(m.dt);
          return (
            <Link key={m.id} href={`/matches/${m.id}`} className="panel shrink-0 p-3 block hover:-translate-y-0.5 transition" style={{ minWidth: 210 }}>
              <Row flag={teamFlag.get(m.home_team_id)} name={teamName.get(m.home_team_id) ?? "?"}
                goals={played ? m.home_goals : null}
                win={m.winner_team_id === m.home_team_id} />
              <Row flag={teamFlag.get(m.away_team_id)} name={teamName.get(m.away_team_id) ?? "?"}
                goals={played ? m.away_goals : null}
                win={m.winner_team_id === m.away_team_id} />
              <div className="mt-2 pt-2 text-xs flex items-center gap-1.5" style={{ borderTop: "1px solid var(--border)", color: live ? "#ef4444" : "var(--muted)" }}>
                {live && <span className="inline-block w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "#ef4444" }} />}
                {status}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

// Per-team contribution chips: name + points, ordered pot 1 → 4.
// Points come from standings.breakdown (written by the poller each recompute).
function TeamChips({ list, breakdown }: { list: { pot: number; name: string }[]; breakdown: Record<string, number> }) {
  return (
    <span className="draft">
      {list.map((t) => {
        const pts = breakdown[t.name];
        return (
          <span key={t.name}
            className="inline-flex gap-1">
            {t.name}
            {pts != null && <span className="font-semibold tnum" style={{ color: "var(--accent)" }}>{pts}</span>}
          </span>
        );
      })}
    </span>
  );
}

function Row({ flag, name, goals, win }: { flag?: string; name: string; goals: number | null; win: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 py-0.5">
      <span className="flex items-center gap-2 min-w-0">
        {flag && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={flag} alt="" width={20} height={15} style={{ borderRadius: 2 }} />
        )}
        <span className="truncate text-sm" style={{ fontWeight: win ? 700 : 500 }}>{name}</span>
      </span>
      <span className="font-display text-base tnum" style={{ color: goals == null ? "var(--muted)" : "var(--text)" }}>
        {goals == null ? "–" : goals}
      </span>
    </div>
  );
}

function AwardGroup({ label, sub, className, children }: { label: string; sub?: string; className?: string; children: ReactNode }) {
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
      <div className="font-display text-lg mt-3 leading-snug" style={{ color: "var(--accent)" }}>{value}</div>
      {owner && (
        <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>
          owned by <span className="font-semibold" style={{ color: "var(--text)" }}>{owner}</span>
        </div>
      )}
    </div>
  );
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "—";
  if (items.length === 2) return `${items[0]} & ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} & ${items[items.length - 1]}`;
}

function TeamAward({ title, subtitle, winners, amount }: {
  title: string; subtitle: string; winners: { team: string; owners: string[] }[]; amount: string | null;
}) {
  const empty = winners.length === 0 || amount == null;
  const headline = empty ? "—" : `${joinList(winners.map((w) => w.team))} (${amount})`;
  return (
    <div className="panel p-5 transition hover:-translate-y-0.5">
      <div className="font-semibold">{title}</div>
      <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>{subtitle}</div>
      <div className="font-display text-lg mt-3 leading-snug" style={{ color: "var(--accent)" }}>{headline}</div>
      {!empty && (
        <div className="text-xs mt-1 space-y-0.5" style={{ color: "var(--muted)" }}>
          {winners.length === 1 ? (
            <div>owned by <span className="font-semibold" style={{ color: "var(--text)" }}>{winners[0].owners.join(", ")}</span></div>
          ) : (
            winners.map((w) => (
              <div key={w.team}>
                <span style={{ color: "var(--text)", fontWeight: 600 }}>{w.team}</span> — {w.owners.join(", ")}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
