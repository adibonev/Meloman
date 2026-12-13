import {
  DEFAULT_MAX_WAGER,
  pickedWager,
  wagerCap,
  wagerPoints,
  wagerSchema,
} from "./wager";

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

describe("wager cap", () => {
  it("is the question's max when the team has more points", () => {
    expect(wagerCap(10, 25)).toBe(10);
  });

  it("is the team's points when they are below the max", () => {
    expect(wagerCap(10, 3)).toBe(3);
  });

  it("is 0 for a team with no points (or a negative score)", () => {
    expect(wagerCap(10, 0)).toBe(0);
    expect(wagerCap(10, -4)).toBe(0);
  });
});

describe("picked wager", () => {
  it("is null until a stake is picked", () => {
    expect(pickedWager("", 10)).toBeNull();
    expect(pickedWager("  ", 10)).toBeNull();
  });

  it("accepts 0 as a deliberate pick", () => {
    expect(pickedWager("0", 10)).toBe(0);
  });

  it("returns stakes inside the cap", () => {
    expect(pickedWager("3", 3)).toBe(3);
  });

  it("rejects stakes above the cap, negative or fractional", () => {
    expect(pickedWager("4", 3)).toBeNull();
    expect(pickedWager("-1", 10)).toBeNull();
    expect(pickedWager("1.5", 10)).toBeNull();
  });
});
