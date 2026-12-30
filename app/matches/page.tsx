import Link from "next/link";
import { getMatches, type Match } from "@/lib/archive";

export const revalidate = 0;

const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Johannesburg", weekday: "long", day: "numeric", month: "long",
});
const statuses: Record<string, string> = { FT: "Full time", AET: "After extra time", PEN: "Penalties" };

export default async function MatchesPage() {
  const { matches, teamName } = await getMatches();
  const final = matches.find(m => m.round === "Final" && statuses[m.status ?? ""]);
  const stages = new Map<string, Match[]>();
  for (const m of matches.sort((a, b) => (b.kickoff ?? "").localeCompare(a.kickoff ?? ""))) {
    if (m === final) continue;
    const stage = m.round?.startsWith("Group Stage") ? "Group stage"
      : m.round?.includes("3rd-Place") ? "Third-place play-off" : m.round ?? "Other matches";
    const group = stages.get(stage) ?? [];
    group.push(m);
    stages.set(stage, group);
  }
  return <>
    {final && <Link href={`/matches/${final.id}`} className="stadium fixtures">
      <div className="frame">
        <div className="eyebrow">Final / {final.kickoff && date.format(new Date(final.kickoff))}</div>
        <div className="headline">{teamName.get(final.home_team_id)} <b>{final.home_goals}–{final.away_goals}</b> {teamName.get(final.away_team_id)}</div>
        {statuses[final.status ?? ""]} · Match report →
      </div>
    </Link>}
    <div className="frame">
      <div className="section-heading"><h1>Match results</h1><span>{matches.length} matches · SAST</span></div>
      {Array.from(stages, ([stage, group]) => <section key={stage}>
        <h2 className="round">{stage}</h2>
        {group.map(m => <Link className="fixture" prefetch={false} href={`/matches/${m.id}`} key={m.id}>
          <time dateTime={m.kickoff ?? undefined}>{m.kickoff ? date.format(new Date(m.kickoff)) : "—"}</time>
          <span className="text-right">{teamName.get(m.home_team_id)}</span>
          <strong>
            <span className={m.winner_team_id === m.home_team_id ? "winner" : ""}>{m.home_goals ?? "—"}</span> – <span className={m.winner_team_id === m.away_team_id ? "winner" : ""}>{m.away_goals ?? "—"}</span>
          </strong>
          <span>{teamName.get(m.away_team_id)}</span>
          <small>{statuses[m.status ?? ""] ?? m.status}</small>
          <span aria-hidden>›</span>
        </Link>)}
      </section>)}
    </div>
  </>;
}
