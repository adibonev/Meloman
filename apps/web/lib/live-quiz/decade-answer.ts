// Phone-side checks for a decade answer, before it goes to the server.
// The server repeats the hard rules (submitAnswerSchema); the "no exact
// year" step is phone-only: it asks once, it never blocks.

/** The typed year is outside the picked decade (e.g. 1970s + 1985). */
export function isYearOutsideDecade(
  decade: number | null,
  year: string
): boolean {
  if (decade === null || year.trim() === "") return false;
  const typed = Number(year);
  if (!Number.isFinite(typed)) return false;
  return typed < decade || typed > decade + 9;
}

export type DecadeSubmitStep =
  /** No decade picked yet: nothing to send. */
  | "needDecade"
  /** The year contradicts the decade: fix it first. */
  | "yearOutsideDecade"
  /** No year: ask "send without an exact year?" before sending. */
  | "confirmNoYear"
  | "send";

/**
 * What a submit (button or Enter) does. Sending without a year is allowed,
 * but only after the captain confirmed it (`noYearConfirmed`), because
 * people swiped the decade and forgot the year points.
 */
export function decadeSubmitStep({
  decade,
  year,
  noYearConfirmed,
}: {
  decade: number | null;
  year: string;
  noYearConfirmed: boolean;
}): DecadeSubmitStep {
  if (decade === null) return "needDecade";
  if (isYearOutsideDecade(decade, year)) return "yearOutsideDecade";
  if (year.trim() === "" && !noYearConfirmed) return "confirmNoYear";
  return "send";
}
