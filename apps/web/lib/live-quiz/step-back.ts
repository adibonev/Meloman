// The host's "← Назад": undo a press made by mistake, one step at a time.
//
//   active (round shows the question first) → reading
//       The timer was started by mistake: back to the question without
//       answers or timer. Answers sent in those seconds are deleted.
//   listening / reading / active (no question-first step) → the step
//   before this question opened:
//       - the previous question's reveal, when it is in the same round;
//       - the round's rules slide, when this is the round's first question.
//
// Never across a round break: the cut-off and the between-rounds review
// may already have run, and undoing them is not this button's job. A
// revealed question never goes back either; points stay as they were.

import type { SessionStatus } from "@/lib/live-quiz/question-phase";

export type StepBackQuestion = {
  id: string;
  roundId: string;
  questionFirst: boolean;
};

export type StepBackTarget =
  // Same question, before its timer started.
  | { kind: "reading" }
  // The previous question of the same round, on its reveal.
  | { kind: "previousReveal"; questionId: string }
  // The round's rules slide. `afterQuestionId` is what round_intro keeps
  // in current_question_id: the last question played before the round
  // (null before round 1).
  | { kind: "roundIntro"; afterQuestionId: string | null };

/** Statuses in which "Назад" can do something. */
export function canStepBack(status: SessionStatus): boolean {
  return (
    status === "listening" || status === "reading" || status === "active"
  );
}

/**
 * Where "Назад" takes the session, or null when there is nothing to undo.
 * `ordered` is the quiz's play order (see question-order.ts).
 */
export function stepBackTarget(input: {
  status: SessionStatus;
  currentQuestionId: string | null;
  ordered: StepBackQuestion[];
}): StepBackTarget | null {
  if (!canStepBack(input.status) || !input.currentQuestionId) return null;

  const index = input.ordered.findIndex(
    (question) => question.id === input.currentQuestionId
  );
  if (index === -1) return null;
  const current = input.ordered[index];

  if (input.status === "active" && current.questionFirst) {
    return { kind: "reading" };
  }

  const previous = index > 0 ? input.ordered[index - 1] : null;
  if (previous && previous.roundId === current.roundId) {
    return { kind: "previousReveal", questionId: previous.id };
  }
  return { kind: "roundIntro", afterQuestionId: previous?.id ?? null };
}
