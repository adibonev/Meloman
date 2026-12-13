// The round rules slide (session status `round_intro`).
//
// Before each round's first question the TV and every phone show the
// round's number, title and rules (the admin's "Правила на рунда" text,
// stored as rounds.intro_slide_text); a round without rules shows its title
// only. The host starts the round with the usual control.
//
// While the slide is up, current_question_id still points at the last
// played question (null before round 1), so the coming question never
// reaches a phone or the play API early. The round on the slide is the
// round of the question after it. Pure helpers here; the DB loader is in
// round-info.ts.

export type RoundPlayRow = {
  id: string;
  roundId: string;
};

type SessionStatus =
  | "lobby"
  | "round_intro"
  | "active"
  | "reveal"
  | "between_rounds"
  | "paused"
  | "finished";

/**
 * The question that follows `currentQuestionId` in play order: the quiz's
 * first question when nothing has been played yet. Null after the last one.
 * `ordered` is the playable order (see question-order.ts).
 */
export function questionAfter<T extends RoundPlayRow>(
  ordered: T[],
  currentQuestionId: string | null
): T | null {
  if (currentQuestionId === null) return ordered[0] ?? null;
  const index = ordered.findIndex((row) => row.id === currentQuestionId);
  if (index === -1) return null;
  return ordered[index + 1] ?? null;
}

/**
 * Which round the screens are about right now: the coming round on the
 * rules slide, the current question's round while it is played (for the
 * phone's "Правила" button), nothing in the lobby, between rounds or at the
 * end.
 */
export function roundIdOnScreen(
  status: SessionStatus,
  ordered: RoundPlayRow[],
  currentQuestionId: string | null
): string | null {
  if (status === "round_intro") {
    return questionAfter(ordered, currentQuestionId)?.roundId ?? null;
  }
  if (status === "active" || status === "reveal" || status === "paused") {
    return ordered.find((row) => row.id === currentQuestionId)?.roundId ?? null;
  }
  return null;
}

/**
 * "Round 2 of 7", counting only rounds that have something to play (the
 * engine skips empty rounds, so they would leave a gap in the numbering).
 */
export function roundPosition(
  ordered: RoundPlayRow[],
  roundId: string
): { number: number; total: number } | null {
  const roundIds = [...new Set(ordered.map((row) => row.roundId))];
  const index = roundIds.indexOf(roundId);
  if (index === -1) return null;
  return { number: index + 1, total: roundIds.length };
}

/**
 * Text size of the rules on the TV: big for a line or two, smaller as the
 * text grows so the longest allowed rules still fit on one screen.
 */
export function tvRulesTextSize(rules: string): "lg" | "md" | "sm" | "xs" {
  const lines = rules.split("\n").length;
  if (rules.length <= 160 && lines <= 4) return "lg";
  if (rules.length <= 280 && lines <= 6) return "md";
  if (rules.length <= 400 && lines <= 8) return "sm";
  return "xs";
}
