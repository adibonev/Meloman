import {
  isLastRoundNext,
  publicRanking,
  rankWithTies,
} from "./round-ranking";

const team = (id: string, totalScore: number) => ({ id, totalScore });

describe("rankWithTies", () => {
  it("orders by score, highest first", () => {
    expect(
      rankWithTies([team("a", 3), team("b", 9), team("c", 5)]).map((t) => [
        t.id,
        t.place,
      ])
    ).toEqual([
      ["b", 1],
      ["c", 2],
      ["a", 3],
    ]);
  });

  it("gives tied teams the same place and skips the next (1, 2, 2, 4)", () => {
    expect(
      rankWithTies([
        team("a", 10),
        team("b", 7),
        team("c", 7),
        team("d", 2),
      ]).map((t) => t.place)
    ).toEqual([1, 2, 2, 4]);
  });

  it("shares first place and keeps tied teams in input (join) order", () => {
    expect(
      rankWithTies([team("late", 5), team("x", 1), team("early", 5)]).map(
        (t) => [t.id, t.place]
      )
    ).toEqual([
      ["late", 1],
      ["early", 1],
      ["x", 3],
    ]);
  });

  it("puts everyone first when all are tied", () => {
    expect(
      rankWithTies([team("a", 0), team("b", 0), team("c", 0)]).map(
        (t) => t.place
      )
    ).toEqual([1, 1, 1]);
  });

  it("handles no teams", () => {
    expect(rankWithTies([])).toEqual([]);
  });
});

describe("publicRanking", () => {
  it("keeps places but drops the scores from the data", () => {
    const ranking = publicRanking([
      { id: "a", name: "A", color: "#f00", avatarEmoji: "🎸", totalScore: 4, isActive: true },
      { id: "b", name: "B", color: "#0f0", avatarEmoji: "🎤", totalScore: 6, isActive: false },
    ]);
    expect(ranking).toEqual([
      { id: "b", name: "B", color: "#0f0", avatarEmoji: "🎤", place: 1, isActive: false },
      { id: "a", name: "A", color: "#f00", avatarEmoji: "🎸", place: 2, isActive: true },
    ]);
    expect(JSON.stringify(ranking)).not.toContain("totalScore");
  });
});

describe("publicRanking with points", () => {
  it("adds each team's score when asked to", () => {
    const [first] = publicRanking(
      [{ id: "a", name: "A", color: "#f00", avatarEmoji: "🎸", totalScore: 4, isActive: true }],
      true
    );
    expect(first.points).toBe(4);
  });
});

describe("isLastRoundNext", () => {
  const roundIds = ["r1", "r1", "r2", "r3", "r3"];

  it("is true only on the break before the last round", () => {
    expect(isLastRoundNext(roundIds, "r1")).toBe(false);
    expect(isLastRoundNext(roundIds, "r2")).toBe(true);
    expect(isLastRoundNext(roundIds, "r3")).toBe(false);
  });

  it("is false when the current round is unknown", () => {
    expect(isLastRoundNext(roundIds, undefined)).toBe(false);
    expect(isLastRoundNext(["r1"], "nope")).toBe(false);
    expect(isLastRoundNext([], "r1")).toBe(false);
  });
});
