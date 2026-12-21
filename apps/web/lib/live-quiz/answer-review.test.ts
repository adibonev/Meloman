import {
  canReviewSession,
  decideReview,
  formatSubmittedAnswer,
  isReviewableQuestion,
  pendingReviewDeltas,
  rescoreTeamAnswers,
  reviewOpen,
  roundBreakNextStep,
  roundBreakPhaseOf,
  roundEndStep,
  type TeamAnswer,
} from "./answer-review";

const HOST = "user-host";

describe("canReviewSession", () => {
  it("lets the session's host review", () => {
    expect(canReviewSession({ id: HOST, role: "admin" }, HOST)).toBe(true);
  });

  it("lets any super admin review, even of someone else's session", () => {
    expect(
      canReviewSession({ id: "user-adi", role: "super_admin" }, HOST)
    ).toBe(true);
  });

  it.each(["admin", "player", undefined])(
    "refuses a %s who is not the host",
    (role) => {
      expect(canReviewSession({ id: "user-other", role }, HOST)).toBe(false);
    }
  );
});

describe("round break phase", () => {
  it("is null outside a round break", () => {
    for (const status of ["lobby", "active", "reveal", "paused", "finished"]) {
      expect(
        roundBreakPhaseOf({ status, roundBreakPhase: "intermission" })
      ).toBeNull();
    }
  });

  it("treats a break from before the phase column as the ranking", () => {
    expect(
      roundBreakPhaseOf({ status: "between_rounds", roundBreakPhase: null })
    ).toBe("ranking");
  });

  it("opens the review only during the intermission", () => {
    expect(
      reviewOpen({ status: "between_rounds", roundBreakPhase: "intermission" })
    ).toBe(true);
    expect(
      reviewOpen({ status: "between_rounds", roundBreakPhase: "ranking" })
    ).toBe(false);
    expect(reviewOpen({ status: "between_rounds", roundBreakPhase: null })).toBe(
      false
    );
    expect(reviewOpen({ status: "reveal", roundBreakPhase: null })).toBe(false);
  });
});

describe("roundBreakNextStep", () => {
  it("goes intermission → ranking → next round", () => {
    expect(
      roundBreakNextStep({ phase: "intermission", hasNextQuestion: true })
    ).toBe("ranking");
    expect(roundBreakNextStep({ phase: "ranking", hasNextQuestion: true })).toBe(
      "nextRound"
    );
  });

  it("finishes after the last round's intermission (podium, no ranking)", () => {
    expect(
      roundBreakNextStep({ phase: "intermission", hasNextQuestion: false })
    ).toBe("finish");
    expect(
      roundBreakNextStep({ phase: "ranking", hasNextQuestion: false })
    ).toBe("finish");
  });
});

describe("isReviewableQuestion", () => {
  it("is only a ticked typed-answer question without a wager", () => {
    for (const questionType of ["open_text", "audio", "image_reveal"]) {
      const q = { questionType, isWager: false, adminReview: true };
      expect(isReviewableQuestion(q)).toBe(true);
      expect(isReviewableQuestion({ ...q, adminReview: false })).toBe(false);
      expect(isReviewableQuestion({ ...q, isWager: true })).toBe(false);
    }
    const q = { questionType: "open_text", isWager: false, adminReview: true };
    for (const questionType of [
      "multiple_choice",
      "decade",
      "emoji",
      "lyric_blank",
    ]) {
      expect(isReviewableQuestion({ ...q, questionType })).toBe(false);
    }
  });
});

describe("roundEndStep", () => {
  it("opens the intermission only for a round with questions to review", () => {
    expect(
      roundEndStep({ roundHasReviewable: true, hasNextQuestion: true })
    ).toBe("intermission");
    expect(
      roundEndStep({ roundHasReviewable: true, hasNextQuestion: false })
    ).toBe("intermission");
  });

  it("goes straight to the ranking, or the podium after the last round", () => {
    expect(
      roundEndStep({ roundHasReviewable: false, hasNextQuestion: true })
    ).toBe("ranking");
    expect(
      roundEndStep({ roundHasReviewable: false, hasNextQuestion: false })
    ).toBe("finish");
  });
});

describe("decideReview", () => {
  const normal = { maxPoints: 3 };

  it("accepts whole points from 0 to the maximum", () => {
    expect(decideReview(normal, { points: 0 })).toEqual({
      points: 0,
      isCorrect: false,
    });
    expect(decideReview(normal, { points: 1 })).toEqual({
      points: 1,
      isCorrect: false,
    });
    expect(decideReview(normal, { points: 3 })).toEqual({
      points: 3,
      isCorrect: true,
    });
  });

  it.each([-1, 4, 1.5, Number.NaN])("refuses %s points", (points) => {
    expect(decideReview(normal, { points })).toEqual({
      errorKey: "invalidPoints",
    });
  });

});

function answer(
  id: string,
  pointsAwarded: number,
  isCorrect: boolean,
  wager: number | null = null
): TeamAnswer {
  return { id, pointsAwarded, isCorrect, wager };
}

const sum = (answers: { pointsAwarded: number }[]) =>
  answers.reduce((total, a) => total + a.pointsAwarded, 0);

/** Applies the returned changes, like the service does in the DB. */
function applied(answers: TeamAnswer[], changes: { answerId: string; newPoints: number; newIsCorrect: boolean }[]) {
  return answers.map((a) => {
    const change = changes.find((c) => c.answerId === a.id);
    return change
      ? { ...a, pointsAwarded: change.newPoints, isCorrect: change.newIsCorrect }
      : a;
  });
}

describe("rescoreTeamAnswers", () => {
  it("gives an accepted typo its points and keeps total = sum of answers", () => {
    const answers = [answer("a1", 1, true), answer("a2", 0, false), answer("a3", 1, true)];
    const result = rescoreTeamAnswers(answers, {
      answerId: "a2",
      points: 1,
      isCorrect: true,
    });
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect(result.changes).toEqual([
      { answerId: "a2", oldPoints: 0, newPoints: 1, oldIsCorrect: false, newIsCorrect: true },
    ]);
    expect(result.total).toBe(3);
    expect(sum(applied(answers, result.changes))).toBe(result.total);
  });

  it("takes points away", () => {
    const answers = [answer("a1", 2, true), answer("a2", 1, false)];
    const result = rescoreTeamAnswers(answers, {
      answerId: "a1",
      points: 0,
      isCorrect: false,
    });
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect(result.total).toBe(1);
    expect(sum(applied(answers, result.changes))).toBe(1);
  });

  it("returns no changes when nothing changes", () => {
    const answers = [answer("a1", 1, true)];
    expect(
      rescoreTeamAnswers(answers, { answerId: "a1", points: 1, isCorrect: true })
    ).toEqual({ changes: [], total: 1 });
  });

  it("re-scores a betting answer from its stake and the score before it", () => {
    // 4 points before; a wrong bet of 5 lost 4 (never below 0).
    const answers = [answer("a1", 4, true), answer("bet", -4, false, 5)];
    const result = rescoreTeamAnswers(answers, {
      answerId: "bet",
      points: null,
      isCorrect: true,
    });
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect(result.changes).toEqual([
      { answerId: "bet", oldPoints: -4, newPoints: 5, oldIsCorrect: false, newIsCorrect: true },
    ]);
    expect(result.total).toBe(9);
  });

  it("a wrong bet loses only what the team had at that point", () => {
    const answers = [answer("a1", 2, true), answer("bet", 3, true, 3)];
    const result = rescoreTeamAnswers(answers, {
      answerId: "bet",
      points: null,
      isCorrect: false,
    });
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect(result.changes[0]).toMatchObject({ newPoints: -2 });
    expect(result.total).toBe(0);
  });

  it("re-scores a later lost bet when an earlier answer loses points, so the total never goes below 0", () => {
    // Had 3, bet 3 and lost 3 → 0. Host then takes 1 point from an
    // earlier answer: the bet can now only have lost 2.
    const answers = [
      answer("a1", 2, true),
      answer("a2", 1, true),
      answer("bet", -3, false, 3),
    ];
    const result = rescoreTeamAnswers(answers, {
      answerId: "a2",
      points: 0,
      isCorrect: false,
    });
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect(result.changes).toEqual([
      { answerId: "a2", oldPoints: 1, newPoints: 0, oldIsCorrect: true, newIsCorrect: false },
      { answerId: "bet", oldPoints: -3, newPoints: -2, oldIsCorrect: false, newIsCorrect: false },
    ]);
    expect(result.total).toBe(0);
    expect(sum(applied(answers, result.changes))).toBe(0);
  });

  it("re-scores a later lost bet when an earlier answer gains points", () => {
    // Had 1, bet 3 and lost 1 → 0. An accepted typo before it means the
    // team had 2, so the lost bet costs 2.
    const answers = [
      answer("a1", 1, true),
      answer("a2", 0, false),
      answer("bet", -1, false, 3),
    ];
    const result = rescoreTeamAnswers(answers, {
      answerId: "a2",
      points: 1,
      isCorrect: true,
    });
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect(result.changes.map((c) => [c.answerId, c.newPoints])).toEqual([
      ["a2", 1],
      ["bet", -2],
    ]);
    expect(result.total).toBe(0);
  });

  it("leaves a won bet as it is (its points don't depend on the score)", () => {
    const answers = [answer("a1", 0, false), answer("bet", 4, true, 4)];
    const result = rescoreTeamAnswers(answers, {
      answerId: "a1",
      points: 1,
      isCorrect: true,
    });
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect(result.changes.map((c) => c.answerId)).toEqual(["a1"]);
    expect(result.total).toBe(5);
  });

  it("does not touch bets before the edited answer", () => {
    const answers = [answer("bet", -1, false, 2), answer("a2", 0, false)];
    const result = rescoreTeamAnswers(answers, {
      answerId: "a2",
      points: 1,
      isCorrect: true,
    });
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect(result.changes.map((c) => c.answerId)).toEqual(["a2"]);
  });

  it("refuses an answer that is not the team's", () => {
    expect(
      rescoreTeamAnswers([answer("a1", 1, true)], {
        answerId: "other",
        points: 0,
        isCorrect: false,
      })
    ).toEqual({ errorKey: "answerNotFound" });
  });
});

describe("pendingReviewDeltas", () => {
  it("sums each team's unpublished changes", () => {
    const deltas = pendingReviewDeltas([
      { teamId: "t1", oldPoints: 0, newPoints: 1 },
      { teamId: "t1", oldPoints: 1, newPoints: 2 },
      { teamId: "t2", oldPoints: 3, newPoints: 0 },
    ]);
    expect(deltas.get("t1")).toBe(2);
    expect(deltas.get("t2")).toBe(-3);
    expect(deltas.has("t3")).toBe(false);
  });
});

describe("formatSubmittedAnswer", () => {
  it("shows a multiple-choice pick as letter and option", () => {
    expect(formatSubmittedAnswer("multiple_choice", 1, ["Abba", "Queen"])).toBe(
      "B. Queen"
    );
  });

  it("shows typed text, lyric blanks and decade guesses", () => {
    expect(formatSubmittedAnswer("open_text", "Qeen", [])).toBe("Qeen");
    expect(formatSubmittedAnswer("lyric_blank", ["love", "me"], [])).toBe(
      "love / me"
    );
    expect(formatSubmittedAnswer("decade", { decade: 1980, year: 1984 }, [])).toBe(
      "1984"
    );
    expect(formatSubmittedAnswer("decade", { decade: 1980 }, [])).toBe("1980s");
  });
});
