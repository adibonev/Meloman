// Decade + exact year questions: the right decade is worth pointsBase and
// the exact year 2 × pointsBase more. A team with the right decade but a
// wrong year gets points while its answer counts as wrong (isCorrect is
// the exact year), so the TV lists each team's split at the reveal;
// otherwise that point shows up on the leaderboard with no visible source.

export type DecadeGuess = { decade: number; year?: number };

// Same label as the TV's decade card ("90s"); kept here so grading does
// not import a component.
function decadeLabel(decade: number): string {
  return `${String(decade % 100).padStart(2, "0")}s`;
}

export function decadeFromYear(year: number): number {
  return Math.floor(year / 10) * 10;
}

/** Which parts of a decade guess score. The exact year implies the decade. */
export function decadeScore(
  correctYear: number,
  submitted: DecadeGuess
): { decadeCorrect: boolean; yearCorrect: boolean } {
  const yearCorrect = submitted.year === correctYear;
  return {
    decadeCorrect:
      yearCorrect || submitted.decade === decadeFromYear(correctYear),
    yearCorrect,
  };
}

function asDecadeGuess(value: unknown): DecadeGuess | null {
  if (typeof value !== "object" || value === null) return null;
  const { decade, year } = value as Record<string, unknown>;
  if (typeof decade !== "number") return null;
  return typeof year === "number" ? { decade, year } : { decade };
}

export type DecadeAnswerRow = {
  teamId: string;
  name: string;
  color: string;
  avatarEmoji: string;
  submittedAnswer: unknown;
  pointsAwarded: number;
};

export type DecadeResultRow = Omit<DecadeAnswerRow, "submittedAnswer"> & {
  // The year the team typed, or its decade ("90s") when it typed none.
  guess: string;
  decadeCorrect: boolean;
  yearCorrect: boolean;
};

/**
 * One row per answering team, in the given order. Points are the stored
 * ones (what the total really got), the ✓/✗ split explains them.
 */
export function decadeResultRows(
  correctYear: number,
  answers: DecadeAnswerRow[]
): DecadeResultRow[] {
  return answers.flatMap(({ submittedAnswer, ...row }) => {
    const guess = asDecadeGuess(submittedAnswer);
    if (!guess) return [];
    return [
      {
        ...row,
        guess:
          guess.year !== undefined
            ? String(guess.year)
            : decadeLabel(guess.decade),
        ...decadeScore(correctYear, guess),
      },
    ];
  });
}
