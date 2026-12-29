import { SCORING } from "@/lib/poller/scoring";

const { win: WIN, draw: DRAW } = SCORING;
const ROUND_BONUSES = Object.entries(SCORING.stageBonus);
const POT_MULTIPLIERS = Object.entries(SCORING.potMultiplier).map(([pot, multiplier]) =>
  [`Pot ${pot}`, `×${multiplier}`] as const
);

export default function ScoringInfo() {
  const bonusSum = ROUND_BONUSES.reduce((s, [, p]) => s + p, 0);
  const bonusList = ROUND_BONUSES.map(([, p]) => p).join(" + ");

  return (
    <section className="rise">
      <details className="panel">
        <summary className="cursor-pointer select-none px-5 py-4 font-display text-lg" style={{ color: "var(--accent)" }}>
          How scoring works
        </summary>
        <div className="px-5 pb-5 pt-1 text-sm" style={{ color: "var(--text)" }}>
          <p className="mb-4" style={{ color: "var(--muted)" }}>
            Your score is the combined total of your four teams. Each team builds up points below,
            then that total is multiplied by the team&apos;s pot — so teams from weaker pots are worth more.
          </p>

          <div className="font-semibold mb-1">Each team earns</div>
          <p className="mb-4" style={{ color: "var(--muted)" }}>
            Win <strong style={{ color: "var(--text)" }}>+{WIN}</strong>,{" "}
            Draw <strong style={{ color: "var(--text)" }}>+{DRAW}</strong>, Loss {SCORING.loss}.
          </p>

          <div className="font-semibold mb-1">Knockout progress (cumulative)</div>
          <ul className="mb-1 space-y-0.5" style={{ color: "var(--muted)" }}>
            {ROUND_BONUSES.map(([stage, pts]) => (
              <li key={stage}>
                Reach the {stage} — <strong style={{ color: "var(--text)" }}>+{pts}</strong>
              </li>
            ))}
          </ul>
          <p className="mb-4 text-xs" style={{ color: "var(--muted)" }}>
            These stack — a team that goes all the way collects every bonus on the way ({bonusList} = {bonusSum}).
          </p>

          <div className="font-semibold mb-1">Pot multiplier</div>
          <div className="flex flex-wrap gap-2 mb-3">
            {POT_MULTIPLIERS.map(([pot, mult]) => (
              <span key={pot} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
                style={{ background: "var(--panel-2)", border: "1px solid var(--border)" }}>
                {pot} <span style={{ color: "var(--accent)" }}>{mult}</span>
              </span>
            ))}
          </div>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Applied to each team&apos;s total, then rounded. Goals, clean sheets and cards don&apos;t affect
            points — they&apos;re tracked only for the Fun Awards.
          </p>
        </div>
      </details>
    </section>
  );
}
