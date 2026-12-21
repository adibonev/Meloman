// Manual re-scoring of answers during a round break (the "intermission").
//
// Only open-text questions the admin ticked "review after the round" for
// (and that are not betting questions) can be re-scored, and only rounds
// with at least one such question get the intermission.
//
// Pure rules only, so they can be unit-tested; the database side lives in
// answer-review-service.ts. Two invariants drive everything here:
//
//  1. A team's stored total always equals the sum of its answers' points,
//     so the host changes an answer's points, never a total directly.
//  2. A betting answer is worth +wager / -min(wager, score before it) /
//     0, so its points depend on everything the team scored before it. A
//     change to an earlier answer re-scores the team's later betting
//     answers from their stored right/wrong.

import { wagerPoints } from "./wager";

type UserRole = "player" | "admin" | "super_admin";

/**
 * Who may open the review page and change points: the session's host,
 * or any super admin (who may be reviewing from their own phone while
 * someone else runs the session).
 */
export function canReviewSession(
  user: { id: string; role: UserRole | string | undefined },
  hostId: string
): boolean {
  return user.id === hostId || user.role === "super_admin";
}

export type RoundBreakPhase = "intermission" | "ranking";

/** The step of a round break, null outside a break. */
export function roundBreakPhaseOf(input: {
  status: string;
  roundBreakPhase: RoundBreakPhase | null;
}): RoundBreakPhase | null {
  if (input.status !== "between_rounds") return null;
  // Sessions that reached the break before the phase column existed
  // behave like before: a plain ranking slide.
  return input.roundBreakPhase ?? "ranking";
}

/** Answers may be re-scored only while the intermission slide is up. */
export function reviewOpen(input: {
  status: string;
  roundBreakPhase: RoundBreakPhase | null;
}): boolean {
  return roundBreakPhaseOf(input) === "intermission";
}

// Question types the teams answer by typing text, which the auto-grader
// can get wrong (spelling): only these can be ticked for review.
const TYPED_ANSWER_TYPES = new Set(["open_text", "audio", "image_reveal"]);

/** Whether the host reviews this question's answers after its round. */
export function isReviewableQuestion(question: {
  questionType: string;
  isWager: boolean;
  adminReview: boolean;
}): boolean {
  return (
    TYPED_ANSWER_TYPES.has(question.questionType) &&
    question.adminReview &&
    !question.isWager
  );
}

/**
 * Where the game goes when a round's last question is done: the
 * intermission if the round has questions to review, otherwise straight
 * to the ranking, or to the podium after the last round.
 */
export function roundEndStep(input: {
  roundHasReviewable: boolean;
  hasNextQuestion: boolean;
}): RoundBreakPhase | "finish" {
  if (input.roundHasReviewable) return "intermission";
  return input.hasNextQuestion ? "ranking" : "finish";
}

/**
 * What the host's "continue" does during a round break:
 *  - intermission → ranking (publishes the review changes);
 *  - intermission after the last round → finish (straight to the podium,
 *    which shows the final points anyway);
 *  - ranking → next round (or finish, defensively, if none is left).
 */
export function roundBreakNextStep(input: {
  phase: RoundBreakPhase;
  hasNextQuestion: boolean;
}): "ranking" | "nextRound" | "finish" {
  if (!input.hasNextQuestion) return "finish";
  return input.phase === "intermission" ? "ranking" : "nextRound";
}

/** The points the host wants the answer to be worth. */
export type ReviewInput = { points: number };

export type ReviewDecision =
  | { errorKey: "invalidPoints" }
  | { points: number; isCorrect: boolean };

/**
 * Validates the host's input for one answer: a whole number from 0 to
 * the question's maximum. The answer counts as correct only at full
 * points, like the auto-grader.
 */
export function decideReview(
  question: { maxPoints: number },
  input: ReviewInput
): ReviewDecision {
  const { points } = input;
  if (
    typeof points !== "number" ||
    !Number.isInteger(points) ||
    points < 0 ||
    points > question.maxPoints
  ) {
    return { errorKey: "invalidPoints" };
  }
  return { points, isCorrect: points >= question.maxPoints };
}

export type TeamAnswer = {
  id: string;
  pointsAwarded: number;
  isCorrect: boolean;
  // Null for a normal question.
  wager: number | null;
};

export type AnswerChange = {
  answerId: string;
  oldPoints: number;
  newPoints: number;
  oldIsCorrect: boolean;
  newIsCorrect: boolean;
};

/**
 * Applies one decision to a team's answers (all of them, in play order)
 * and returns every answer whose points or correctness change, plus the
 * team's new total (= the sum of all its answers' points).
 *
 * The edited answer takes the decided points (a betting answer: its stake
 * won or lost against the score before it). Every later betting answer is
 * re-scored from its stored right/wrong against the new running score,
 * so a stake never loses more than the team had at that point.
 */
export function rescoreTeamAnswers(
  answersInOrder: TeamAnswer[],
  target: { answerId: string; points: number | null; isCorrect: boolean }
): { changes: AnswerChange[]; total: number } | { errorKey: "answerNotFound" } {
  const targetIndex = answersInOrder.findIndex((a) => a.id === target.answerId);
  if (targetIndex === -1) return { errorKey: "answerNotFound" };

  const changes: AnswerChange[] = [];
  let running = 0;
  answersInOrder.forEach((answer, index) => {
    let newPoints = answer.pointsAwarded;
    let newIsCorrect = answer.isCorrect;

    if (index === targetIndex) {
      newIsCorrect = target.isCorrect;
      newPoints =
        answer.wager !== null
          ? wagerPoints({
              wager: answer.wager,
              isCorrect: target.isCorrect,
              scoreBefore: running,
            })
          : (target.points ?? answer.pointsAwarded);
    } else if (index > targetIndex && answer.wager !== null) {
      newPoints = wagerPoints({
        wager: answer.wager,
        isCorrect: answer.isCorrect,
        scoreBefore: running,
      });
    }

    if (newPoints !== answer.pointsAwarded || newIsCorrect !== answer.isCorrect) {
      changes.push({
        answerId: answer.id,
        oldPoints: answer.pointsAwarded,
        newPoints,
        oldIsCorrect: answer.isCorrect,
        newIsCorrect,
      });
    }
    running += newPoints;
  });

  return { changes, total: running };
}

/**
 * Per-team sum of the review changes players must not see yet (made
 * during the intermission that is still up).
 */
export function pendingReviewDeltas(
  rows: { teamId: string; oldPoints: number; newPoints: number }[]
): Map<string, number> {
  const deltas = new Map<string, number>();
  for (const row of rows) {
    deltas.set(
      row.teamId,
      (deltas.get(row.teamId) ?? 0) + row.newPoints - row.oldPoints
    );
  }
  return deltas;
}

const CHOICE_LETTERS = ["A", "B", "C", "D", "E", "F"];

/**
 * A team's submitted answer as one line of text for the review page:
 * "B. Queen" for a multiple choice, the typed text, lyric blanks joined
 * with " / ", a decade guess as "1980s" or its exact year.
 */
export function formatSubmittedAnswer(
  questionType: string,
  submitted: unknown,
  options: string[]
): string {
  if (questionType === "multiple_choice" && typeof submitted === "number") {
    const letter = CHOICE_LETTERS[submitted] ?? String(submitted + 1);
    const option = options[submitted];
    return option ? `${letter}. ${option}` : letter;
  }
  if (typeof submitted === "string") return submitted;
  if (typeof submitted === "number") return String(submitted);
  if (Array.isArray(submitted)) {
    return submitted.map((part) => String(part ?? "")).join(" / ");
  }
  if (submitted && typeof submitted === "object" && "decade" in submitted) {
    const { decade, year } = submitted as { decade: unknown; year?: unknown };
    if (typeof year === "number") return String(year);
    if (typeof decade === "number") return `${decade}s`;
  }
  return JSON.stringify(submitted);
}
