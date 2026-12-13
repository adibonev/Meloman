import type { DecadeResultRow } from "@/lib/live-quiz/decade-results";

function Mark({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs uppercase tracking-widest ${
        ok
          ? "bg-emerald-400/15 text-emerald-300"
          : "bg-muted/40 text-muted-foreground"
      }`}
    >
      {label} {ok ? "✓" : "✗"}
    </span>
  );
}

/**
 * TV, decade question at the reveal: each team's guess, which part of it
 * scored and the points it got, so a right decade with a wrong year
 * visibly explains its point.
 */
export function DecadeResults({
  rows,
  decadeLabel,
  yearLabel,
}: {
  rows: DecadeResultRow[];
  decadeLabel: string;
  yearLabel: string;
}) {
  if (rows.length === 0) return null;
  return (
    <ul
      className="grid w-full max-w-6xl gap-2 xl:grid-cols-2"
      data-testid="decade-results"
    >
      {rows.map((row) => (
        <li
          key={row.teamId}
          className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-card px-4 py-3 text-left"
          style={{ borderLeftColor: row.color, borderLeftWidth: 6 }}
        >
          <span aria-hidden className="text-2xl">
            {row.avatarEmoji}
          </span>
          {/* min width: the marks wrap below rather than squeeze the name. */}
          <span className="min-w-32 flex-1 truncate font-heading text-lg uppercase tracking-wider">
            {row.name}
          </span>
          <span className="font-heading text-lg tabular-nums text-muted-foreground">
            {row.guess}
          </span>
          <Mark label={decadeLabel} ok={row.decadeCorrect} />
          <Mark label={yearLabel} ok={row.yearCorrect} />
          <span
            className={`w-12 text-right font-heading text-2xl font-black tabular-nums ${
              row.pointsAwarded > 0 ? "text-emerald-300" : "text-muted-foreground"
            }`}
          >
            {row.pointsAwarded > 0 ? `+${row.pointsAwarded}` : "0"}
          </span>
        </li>
      ))}
    </ul>
  );
}
