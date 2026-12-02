import {
  playableQuestionOrder,
  subQuestionProgress,
  type OrderableQuestion,
} from "./question-order";

function q(
  id: string,
  roundOrderIndex: number,
  orderIndex: number,
  parentQuestionId: string | null = null,
  subIndex: number | null = null
): OrderableQuestion {
  return { id, roundOrderIndex, orderIndex, parentQuestionId, subIndex };
}

describe("playableQuestionOrder", () => {
  it("orders plain questions by round, then by question", () => {
    const rows = [q("r2q1", 2, 1), q("r1q2", 1, 2), q("r1q1", 1, 1)];
    expect(playableQuestionOrder(rows).map((r) => r.id)).toEqual([
      "r1q1",
      "r1q2",
      "r2q1",
    ]);
  });

  it("plays a block's sub-questions in its place and skips the parent", () => {
    const rows = [
      q("q5", 1, 5),
      q("q6", 1, 6),
      // Sub-questions listed out of order, with unrelated orderIndex.
      q("q6-3", 1, 0, "q6", 3),
      q("q6-1", 1, 0, "q6", 1),
      q("q6-4", 1, 0, "q6", 4),
      q("q6-2", 1, 0, "q6", 2),
      q("r2q1", 2, 1),
    ];
    expect(playableQuestionOrder(rows).map((r) => r.id)).toEqual([
      "q5",
      "q6-1",
      "q6-2",
      "q6-3",
      "q6-4",
      "r2q1",
    ]);
  });

  it("keeps a parent that has no sub-questions yet as a plain question", () => {
    const rows = [q("q1", 1, 1), q("q2", 1, 2)];
    expect(playableQuestionOrder(rows)).toHaveLength(2);
  });
});

describe("subQuestionProgress", () => {
  const rows = [
    q("q6", 1, 6),
    q("q6-1", 1, 6, "q6", 1),
    q("q6-2", 1, 6, "q6", 2),
    q("q6-3", 1, 6, "q6", 3),
    q("q6-4", 1, 6, "q6", 4),
  ];

  it("says which sub-question this is", () => {
    expect(subQuestionProgress(rows, "q6-2")).toEqual({ index: 2, total: 4 });
  });

  it("is null for a plain question", () => {
    expect(subQuestionProgress([q("q1", 1, 1)], "q1")).toBeNull();
  });
});
