import {
  blockPointsByTeam,
  blockRevealMode,
  buildBlockSummary,
  correctAnswerLabel,
  questionPointsHidden,
  questionResultsVisible,
  scoresBeforeBlock,
  type BlockPart,
} from "./block-reveal";

describe("blockRevealMode", () => {
  const part = (index: number) => ({ index, total: 4 });

  it("leaves plain questions alone", () => {
    for (const status of ["active", "reveal", "paused"] as const) {
      expect(
        blockRevealMode({ status, pausedFromStatus: null, progress: null })
      ).toBe("normal");
    }
  });

  it("hides every part while it is played", () => {
    expect(
      blockRevealMode({ status: "active", pausedFromStatus: null, progress: part(1) })
    ).toBe("hidden");
    expect(
      blockRevealMode({ status: "active", pausedFromStatus: null, progress: part(4) })
    ).toBe("hidden");
  });

  it("hides the block while a part's question is only read or its clip plays", () => {
    for (const status of ["listening", "reading"] as const) {
      expect(
        blockRevealMode({ status, pausedFromStatus: null, progress: part(2) })
      ).toBe("hidden");
    }
    expect(
      blockRevealMode({
        status: "paused",
        pausedFromStatus: "reading",
        progress: part(4),
      })
    ).toBe("hidden");
  });

  it("hides the reveal of a part that is not the last", () => {
    expect(
      blockRevealMode({ status: "reveal", pausedFromStatus: null, progress: part(3) })
    ).toBe("hidden");
  });

  it("sums the block up at the last part's reveal, also while paused there", () => {
    expect(
      blockRevealMode({ status: "reveal", pausedFromStatus: null, progress: part(4) })
    ).toBe("summary");
    expect(
      blockRevealMode({ status: "paused", pausedFromStatus: "reveal", progress: part(4) })
    ).toBe("summary");
  });

  it("stays hidden when paused mid-block", () => {
    expect(
      blockRevealMode({ status: "paused", pausedFromStatus: "active", progress: part(4) })
    ).toBe("hidden");
    expect(
      blockRevealMode({ status: "paused", pausedFromStatus: "reveal", progress: part(2) })
    ).toBe("hidden");
  });

  it("is over once the session moves on", () => {
    for (const status of ["between_rounds", "finished"] as const) {
      expect(
        blockRevealMode({ status, pausedFromStatus: null, progress: part(4) })
      ).toBe("normal");
    }
  });
});

describe("scoresBeforeBlock", () => {
  it("takes the block's points off each team, never below 0", () => {
    const teams = [
      { id: "a", totalScore: 10 },
      { id: "b", totalScore: 3 },
      { id: "c", totalScore: 1 },
    ];
    const points = new Map([
      ["a", 4],
      ["c", 2],
    ]);
    expect(scoresBeforeBlock(teams, points)).toEqual([
      { id: "a", totalScore: 6 },
      { id: "b", totalScore: 3 },
      { id: "c", totalScore: 0 },
    ]);
  });
});

describe("blockPointsByTeam", () => {
  it("sums each team's points over the parts", () => {
    const points = blockPointsByTeam([
      { teamId: "a", questionId: "q1", isCorrect: true, pointsAwarded: 2 },
      { teamId: "a", questionId: "q2", isCorrect: true, pointsAwarded: 2 },
      { teamId: "b", questionId: "q1", isCorrect: false, pointsAwarded: 0 },
    ]);
    expect(points.get("a")).toBe(4);
    expect(points.get("b")).toBe(0);
    expect(points.get("c")).toBeUndefined();
  });
});

describe("correctAnswerLabel", () => {
  it("names the right option of a multiple-choice question", () => {
    expect(correctAnswerLabel("multiple_choice", 2, ["A", "B", "C"])).toBe("C");
  });

  it("passes text answers through", () => {
    expect(correctAnswerLabel("open_text", "Титаник", [])).toBe("Титаник");
  });
});

describe("buildBlockSummary", () => {
  const parts: BlockPart[] = [1, 2, 3, 4].map((n) => ({
    id: `q${n}`,
    questionType: "multiple_choice",
    questionText: `Кадър ${n}`,
    options: [`Филм ${n}A`, `Филм ${n}B`],
    correctAnswer: n % 2,
    pointsBase: 2,
  }));
  const teams = [
    { id: "a", name: "Алфа", color: "#f00", avatarEmoji: "🎬" },
    { id: "b", name: "Бета", color: "#0f0", avatarEmoji: "🎵" },
  ];

  it("lists every correct answer in order with each team's points", () => {
    const summary = buildBlockSummary(
      parts,
      [
        { teamId: "a", questionId: "q1", isCorrect: false, pointsAwarded: 0 },
        { teamId: "b", questionId: "q1", isCorrect: true, pointsAwarded: 2 },
        { teamId: "b", questionId: "q2", isCorrect: true, pointsAwarded: 2 },
      ],
      teams
    );

    expect(summary.maxPoints).toBe(8);
    expect(summary.parts.map((p) => p.correctAnswerLabel)).toEqual([
      "Филм 1B",
      "Филм 2A",
      "Филм 3B",
      "Филм 4A",
    ]);
    expect(summary.parts[0].correctByTeam).toEqual({ a: false, b: true });
    expect(summary.parts[2].correctByTeam).toEqual({});
    // Most points first; a team with no answers still shows with 0.
    expect(summary.teams.map((t) => [t.id, t.points])).toEqual([
      ["b", 4],
      ["a", 0],
    ]);
  });
});

describe("questionResultsVisible", () => {
  it("keeps the answer and result back while the question runs", () => {
    expect(questionResultsVisible({ status: "active", mode: "normal" })).toBe(
      false
    );
    expect(questionResultsVisible({ status: "paused", mode: "normal" })).toBe(
      false
    );
  });

  it("shows them at the reveal of a plain question or the block's end", () => {
    expect(questionResultsVisible({ status: "reveal", mode: "normal" })).toBe(
      true
    );
    expect(questionResultsVisible({ status: "reveal", mode: "summary" })).toBe(
      true
    );
  });

  it("never shows them for a block part still in play", () => {
    expect(questionResultsVisible({ status: "reveal", mode: "hidden" })).toBe(
      false
    );
  });
});

describe("questionPointsHidden", () => {
  it("hides the open question's points while teams answer", () => {
    expect(
      questionPointsHidden({ status: "active", pausedFromStatus: null })
    ).toBe(true);
    expect(
      questionPointsHidden({ status: "paused", pausedFromStatus: "active" })
    ).toBe(true);
  });

  it("shows them once the question is revealed", () => {
    expect(
      questionPointsHidden({ status: "reveal", pausedFromStatus: null })
    ).toBe(false);
    expect(
      questionPointsHidden({ status: "paused", pausedFromStatus: "reveal" })
    ).toBe(false);
    expect(
      questionPointsHidden({ status: "between_rounds", pausedFromStatus: null })
    ).toBe(false);
  });
});
