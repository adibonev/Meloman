import { centuryStyle, DECADES } from "@/components/live/decades";

function decadeFromYear(year: number): number {
  return Math.floor(year / 10) * 10;
}

export function formatDecadeShort(decade: number): string {
  return `${String(decade % 100).padStart(2, "0")}s`;
}

function ScoreCard({
  label,
  pointsLabel,
  revealValue,
}: {
  label: string;
  pointsLabel: string;
  revealValue: string | null;
}) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-md border border-border bg-card px-6 py-5">
      <p className="text-xs uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <p className="font-heading text-5xl font-black uppercase tracking-wider">
        {revealValue ?? "?"}
      </p>
      <p className="text-xs uppercase tracking-widest text-muted-foreground">
        {pointsLabel}
      </p>
    </div>
  );
}

/**
 * All decades on one line, each century in its color (as on the phones);
 * at the reveal the right decade lights up and the rest fade.
 */
function DecadeLine({ correctDecade }: { correctDecade: number | null }) {
  return (
    <div
      className="grid w-full max-w-6xl gap-1 lg:gap-1.5"
      style={{ gridTemplateColumns: `repeat(${DECADES.length}, minmax(0, 1fr))` }}
    >
      {DECADES.map((decade) => {
        const style = centuryStyle(decade);
        const correct = correctDecade === decade;
        const faded = correctDecade !== null && !correct;
        return (
          <div
            key={decade}
            className={`flex h-12 items-center justify-center rounded-md border font-heading text-[10px] font-black tabular-nums transition-opacity duration-500 sm:text-sm lg:h-16 lg:text-xl ${
              correct ? style.picked : style.idle
            } ${faded ? "opacity-30" : ""}`}
          >
            {decade}
          </div>
        );
      })}
    </div>
  );
}

export function DecadeYearDisplay({
  correctYear,
  decadeLabel,
  decadePointsLabel,
  exactYearLabel,
  exactYearPointsLabel,
  promptLabel,
  questionText,
  reveal,
}: {
  correctYear: number | null;
  decadeLabel: string;
  decadePointsLabel: string;
  exactYearLabel: string;
  exactYearPointsLabel: string;
  promptLabel: string;
  questionText: string;
  reveal: boolean;
}) {
  const correctDecade = correctYear === null ? null : decadeFromYear(correctYear);

  return (
    <div className="flex w-full flex-col items-center gap-8">
      <div className="space-y-3">
        <p className="text-sm uppercase tracking-widest text-muted-foreground">
          {promptLabel}
        </p>
        <h2 className="font-heading text-5xl font-black uppercase tracking-wider md:text-6xl">
          {questionText}
        </h2>
      </div>

      <DecadeLine correctDecade={reveal ? correctDecade : null} />

      <div className="grid w-full max-w-4xl gap-4 md:grid-cols-2">
        <ScoreCard
          label={decadeLabel}
          pointsLabel={decadePointsLabel}
          revealValue={
            reveal && correctDecade !== null
              ? formatDecadeShort(correctDecade)
              : null
          }
        />
        <ScoreCard
          label={exactYearLabel}
          pointsLabel={exactYearPointsLabel}
          revealValue={reveal && correctYear !== null ? String(correctYear) : null}
        />
      </div>
    </div>
  );
}
