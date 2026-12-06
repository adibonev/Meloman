// Play order of a quiz's questions, block questions included.
//
// A block question ("Question 6" with 4 sub-questions) is a parent row of
// type "block" that holds the shared prompt and is never played; its
// sub-questions are played in its place, in `subIndex` order. Plain
// questions are unchanged.

export type OrderableQuestion = {
  id: string;
  questionType: string;
  roundOrderIndex: number;
  orderIndex: number;
  parentQuestionId: string | null;
  subIndex: number | null;
};

export function playableQuestionOrder<T extends OrderableQuestion>(
  rows: T[]
): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));

  // A sub-question sits where its parent sits, then by its own subIndex.
  const position = (row: T): [number, number, number] => {
    const parent = row.parentQuestionId
      ? byId.get(row.parentQuestionId)
      : undefined;
    const anchor = parent ?? row;
    return [anchor.roundOrderIndex, anchor.orderIndex, row.subIndex ?? 0];
  };

  return rows
    // A block is skipped even while it has no sub-questions yet, so an
    // unfinished block never shows up as an empty question.
    .filter((row) => row.questionType !== "block")
    .sort((a, b) => {
      const pa = position(a);
      const pb = position(b);
      return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
    });
}

/**
 * "Sub-question 2 of 4" for the TV and phone, or null for a plain question.
 */
export function subQuestionProgress<T extends OrderableQuestion>(
  rows: T[],
  questionId: string
): { index: number; total: number } | null {
  const question = rows.find((row) => row.id === questionId);
  if (!question?.parentQuestionId) return null;
  const siblings = rows
    .filter((row) => row.parentQuestionId === question.parentQuestionId)
    .sort((a, b) => (a.subIndex ?? 0) - (b.subIndex ?? 0));
  return {
    index: siblings.findIndex((row) => row.id === questionId) + 1,
    total: siblings.length,
  };
}
