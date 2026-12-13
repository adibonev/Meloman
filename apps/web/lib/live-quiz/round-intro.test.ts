import {
  questionAfter,
  roundIdOnScreen,
  roundPosition,
  tvRulesTextSize,
} from "./round-intro";

// Two rounds of two questions, plus round 3 with one.
const ORDERED = [
  { id: "r1q1", roundId: "r1" },
  { id: "r1q2", roundId: "r1" },
  { id: "r2q1", roundId: "r2" },
  { id: "r2q2", roundId: "r2" },
  { id: "r3q1", roundId: "r3" },
];

describe("questionAfter", () => {
  it("is the first question before anything was played", () => {
    expect(questionAfter(ORDERED, null)?.id).toBe("r1q1");
  });

  it("is the next question in play order", () => {
    expect(questionAfter(ORDERED, "r1q2")?.id).toBe("r2q1");
    expect(questionAfter(ORDERED, "r2q1")?.id).toBe("r2q2");
  });

  it("is null after the last question, for an unknown id or an empty quiz", () => {
    expect(questionAfter(ORDERED, "r3q1")).toBeNull();
    expect(questionAfter(ORDERED, "gone")).toBeNull();
    expect(questionAfter([], null)).toBeNull();
  });
});

describe("roundIdOnScreen", () => {
  it("shows round 1 on the rules slide before the first question", () => {
    expect(roundIdOnScreen("round_intro", ORDERED, null)).toBe("r1");
  });

  it("shows the coming round on the rules slide, not the one just played", () => {
    // current_question_id still points at round 1's last question.
    expect(roundIdOnScreen("round_intro", ORDERED, "r1q2")).toBe("r2");
    expect(roundIdOnScreen("round_intro", ORDERED, "r2q2")).toBe("r3");
  });

  it("shows the current question's round while it is played", () => {
    for (const status of [
      "listening",
      "reading",
      "active",
      "reveal",
      "paused",
    ] as const) {
      expect(roundIdOnScreen(status, ORDERED, "r2q2")).toBe("r2");
    }
  });

  it("shows no round in the lobby, between rounds or at the end", () => {
    for (const status of ["lobby", "between_rounds", "finished"] as const) {
      expect(roundIdOnScreen(status, ORDERED, "r1q2")).toBeNull();
    }
  });

  it("shows no round when there is nothing to play", () => {
    expect(roundIdOnScreen("round_intro", ORDERED, "r3q1")).toBeNull();
    expect(roundIdOnScreen("active", ORDERED, null)).toBeNull();
  });
});

describe("roundPosition", () => {
  it("numbers rounds that have questions, 1-based", () => {
    expect(roundPosition(ORDERED, "r1")).toEqual({ number: 1, total: 3 });
    expect(roundPosition(ORDERED, "r3")).toEqual({ number: 3, total: 3 });
  });

  it("is null for a round with nothing to play", () => {
    expect(roundPosition(ORDERED, "empty")).toBeNull();
  });
});

describe("tvRulesTextSize", () => {
  it("is large for a short rule", () => {
    expect(tvRulesTextSize("5 въпроса, по 1 точка всеки.")).toBe("lg");
  });

  it("shrinks for longer text or many lines", () => {
    expect(tvRulesTextSize("а".repeat(200))).toBe("md");
    expect(tvRulesTextSize("1\n2\n3\n4\n5")).toBe("md");
    expect(tvRulesTextSize("а".repeat(350))).toBe("sm");
    expect(tvRulesTextSize("1\n2\n3\n4\n5\n6\n7")).toBe("sm");
  });

  it("is smallest for the longest rules (up to the 500 limit)", () => {
    expect(tvRulesTextSize("а".repeat(500))).toBe("xs");
    expect(tvRulesTextSize("1\n2\n3\n4\n5\n6\n7\n8\n9")).toBe("xs");
  });
});
