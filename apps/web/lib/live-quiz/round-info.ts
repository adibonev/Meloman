import { asc, eq } from "drizzle-orm";
import { isQuestionOnScreen } from "@/lib/live-quiz/question-phase";
import { db } from "@meloman/db";
import { questions, rounds } from "@meloman/db/schema";
import { playableQuestionOrder } from "./question-order";
import { roundIdOnScreen, roundPosition } from "./round-intro";
import { isLastRoundNext } from "./round-ranking";

export type RoundInfo = {
  roundId: string;
  number: number;
  total: number;
  title: string;
  // Null when the admin wrote no rules: the slide shows the title only.
  rules: string | null;
};

type SessionStatus = Parameters<typeof roundIdOnScreen>[0];

/**
 * The round the TV / phone is about (see round-intro.ts): the coming one on
 * the rules slide, the current question's round while it is played. Null
 * when no round is on screen (lobby, between rounds, finished).
 */
export async function loadRoundInfo(input: {
  quizId: string;
  status: SessionStatus;
  currentQuestionId: string | null;
}): Promise<RoundInfo | null> {
  const { quizId, status, currentQuestionId } = input;
  if (
    status !== "round_intro" &&
    !isQuestionOnScreen(status) &&
    status !== "paused"
  ) {
    return null;
  }

  const rows = await db
    .select({
      id: questions.id,
      questionType: questions.questionType,
      orderIndex: questions.orderIndex,
      parentQuestionId: questions.parentQuestionId,
      subIndex: questions.subIndex,
      roundId: questions.roundId,
      roundOrderIndex: rounds.orderIndex,
      roundTitle: rounds.title,
      roundRules: rounds.introSlideText,
    })
    .from(questions)
    .innerJoin(rounds, eq(rounds.id, questions.roundId))
    .where(eq(rounds.quizId, quizId))
    .orderBy(asc(rounds.orderIndex), asc(questions.orderIndex));

  const ordered = playableQuestionOrder(rows);
  const roundId = roundIdOnScreen(status, ordered, currentQuestionId);
  if (!roundId) return null;

  const position = roundPosition(ordered, roundId);
  const row = ordered.find((question) => question.roundId === roundId);
  if (!position || !row) return null;

  // Rules saved before the form normalised them may still hold \r\n.
  const rules = (row.roundRules ?? "").replace(/\r\n?/g, "\n").trim();
  return {
    roundId,
    number: position.number,
    total: position.total,
    title: row.roundTitle,
    rules: rules === "" ? null : rules,
  };
}

/** Whether the between-rounds ranking should include the points. */
export async function loadIsLastRoundNext(
  quizId: string,
  currentQuestionId: string | null
): Promise<boolean> {
  const rows = await db
    .select({ id: questions.id, roundId: questions.roundId })
    .from(questions)
    .innerJoin(rounds, eq(rounds.id, questions.roundId))
    .where(eq(rounds.quizId, quizId))
    .orderBy(asc(rounds.orderIndex), asc(questions.orderIndex));

  return isLastRoundNext(
    rows.map((row) => row.roundId),
    rows.find((row) => row.id === currentQuestionId)?.roundId
  );
}
