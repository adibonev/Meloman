import { DEFAULT_MAX_WAGER, wagerPoints, wagerSchema } from "./wager";

describe("wager scoring", () => {
  it("wins the wager on a correct answer", () => {
    expect(wagerPoints({ wager: 7, isCorrect: true, scoreBefore: 20 })).toBe(7);
  });

  it("loses the wager on a wrong answer", () => {
    expect(wagerPoints({ wager: 7, isCorrect: false, scoreBefore: 20 })).toBe(
      -7
    );
  });

  it("never takes a team below 0", () => {
    expect(wagerPoints({ wager: 10, isCorrect: false, scoreBefore: 3 })).toBe(
      -3
    );
    expect(wagerPoints({ wager: 10, isCorrect: false, scoreBefore: 0 })).toBe(
      0
    );
  });

  it("a zero wager changes nothing", () => {
    expect(wagerPoints({ wager: 0, isCorrect: true, scoreBefore: 5 })).toBe(0);
    expect(wagerPoints({ wager: 0, isCorrect: false, scoreBefore: 5 })).toBe(0);
  });

  it("lets a host override recompute from the same starting score", () => {
    // Team had 3, wagered 10, auto-graded wrong: 3 → 0 (points -3).
    const wrong = wagerPoints({ wager: 10, isCorrect: false, scoreBefore: 3 });
    // Host accepts the answer: points become +10, so the total is 3 + 10.
    const right = wagerPoints({ wager: 10, isCorrect: true, scoreBefore: 3 });
    expect(3 + wrong).toBe(0);
    expect(3 + right).toBe(13);
    expect(right - wrong).toBe(13);
  });
});

describe("wager validation", () => {
  const schema = wagerSchema(DEFAULT_MAX_WAGER);

  it("accepts whole numbers from 0 to the max", () => {
    expect(schema.parse("0")).toBe(0);
    expect(schema.parse("10")).toBe(10);
  });

  it("rejects negative, too large and fractional wagers", () => {
    expect(schema.safeParse("-1").success).toBe(false);
    expect(schema.safeParse("11").success).toBe(false);
    expect(schema.safeParse("2.5").success).toBe(false);
  });
});
