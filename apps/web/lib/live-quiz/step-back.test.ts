import { canStepBack, stepBackTarget } from "./step-back";

const ordered = [
  { id: "q1", roundId: "r1", questionFirst: true },
  { id: "q2", roundId: "r1", questionFirst: true },
  { id: "q3", roundId: "r2", questionFirst: false },
  { id: "q4", roundId: "r2", questionFirst: false },
];

describe("stepBackTarget", () => {
  it("takes a timer started by mistake back to the question", () => {
    expect(
      stepBackTarget({ status: "active", currentQuestionId: "q2", ordered })
    ).toEqual({ kind: "reading" });
  });

  it("goes from the question back to the previous question's reveal", () => {
    for (const status of ["listening", "reading"] as const) {
      expect(
        stepBackTarget({ status, currentQuestionId: "q2", ordered })
      ).toEqual({ kind: "previousReveal", questionId: "q1" });
    }
  });

  it("goes straight to the previous reveal when the round has no question-first step", () => {
    expect(
      stepBackTarget({ status: "active", currentQuestionId: "q4", ordered })
    ).toEqual({ kind: "previousReveal", questionId: "q3" });
  });

  it("goes back to the rules slide from a round's first question", () => {
    expect(
      stepBackTarget({ status: "reading", currentQuestionId: "q1", ordered })
    ).toEqual({ kind: "roundIntro", afterQuestionId: null });
    // Never into the previous round: its break already ran.
    expect(
      stepBackTarget({ status: "active", currentQuestionId: "q3", ordered })
    ).toEqual({ kind: "roundIntro", afterQuestionId: "q2" });
  });

  it("does nothing once a question is revealed, or outside a question", () => {
    for (const status of [
      "lobby",
      "round_intro",
      "reveal",
      "between_rounds",
      "paused",
      "finished",
    ] as const) {
      expect(canStepBack(status)).toBe(false);
      expect(
        stepBackTarget({ status, currentQuestionId: "q2", ordered })
      ).toBeNull();
    }
  });

  it("does nothing without a known current question", () => {
    expect(
      stepBackTarget({ status: "reading", currentQuestionId: null, ordered })
    ).toBeNull();
    expect(
      stepBackTarget({ status: "reading", currentQuestionId: "gone", ordered })
    ).toBeNull();
  });
});
