import "server-only";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@meloman/db";
import {
  answerReviews,
  answers,
  gameSessions,
  questions,
  rounds,
  teams,
  users,
} from "@meloman/db/schema";
import { questionMaxPoints } from "./block-reveal";
import {
  decideReview,
  isReviewableQuestion,
  pendingReviewDeltas,
  rescoreTeamAnswers,
  reviewOpen,
  type AnswerChange,
  type ReviewInput,
  type RoundBreakPhase,
} from "./answer-review";
import { playableQuestionOrder } from "./question-order";

/** The quiz's playable questions in play order, with what review needs. */
export async function loadPlayOrder(quizId: string) {
  const rows = await db
    .select({
      id: questions.id,
      questionType: questions.questionType,
      questionText: questions.questionText,
      options: questions.options,
      correctAnswer: questions.correctAnswer,
      pointsBase: questions.pointsBase,
      isWager: questions.isWager,
      adminReview: questions.adminReview,
      orderIndex: questions.orderIndex,
      parentQuestionId: questions.parentQuestionId,
      subIndex: questions.subIndex,
      roundId: questions.roundId,
      roundTitle: rounds.title,
      roundOrderIndex: rounds.orderIndex,
    })
    .from(questions)
    .innerJoin(rounds, eq(rounds.id, questions.roundId))
    .where(eq(rounds.quizId, quizId))
    .orderBy(asc(rounds.orderIndex), asc(questions.orderIndex));
  return playableQuestionOrder(rows);
}

/**
 * Per-team points changed during the intermission that is still up.
 * Only a round break can have any (ending the intermission publishes
 * them), so other states skip the query.
 */
export async function loadPendingReviewDeltas(
  sessionId: string,
  status: string
): Promise<Map<string, number>> {
  if (status !== "between_rounds") return new Map();
  const rows = await db
    .select({
      teamId: answerReviews.teamId,
      oldPoints: answerReviews.oldPoints,
      newPoints: answerReviews.newPoints,
    })
    .from(answerReviews)
    .where(
      and(
        eq(answerReviews.sessionId, sessionId),
        isNull(answerReviews.publishedAt)
      )
    );
  return pendingReviewDeltas(rows);
}

/** Makes this session's pending review changes visible to players. */
export async function publishPendingReviews(sessionId: string): Promise<void> {
  await db
    .update(answerReviews)
    .set({ publishedAt: new Date() })
    .where(
      and(
        eq(answerReviews.sessionId, sessionId),
        isNull(answerReviews.publishedAt)
      )
    );
}

export type ReviewSession = {
  id: string;
  quizId: string;
  status: string;
  roundBreakPhase: RoundBreakPhase | null;
  currentQuestionId: string | null;
};

export type ApplyReviewResult =
  | {
      errorKey:
        | "invalidState"
        | "answerNotFound"
        | "notReviewable"
        | "invalidPoints";
    }
  | { ok: true; changes: AnswerChange[]; total: number };

/**
 * Re-scores one answer during the intermission: writes the answer (and
 * any later betting answer of the team it affects), an audit row per
 * changed answer, and the team total recomputed from its answers, in one
 * transaction. The caller has checked who is asking.
 */
export async function applyAnswerReview(input: {
  session: ReviewSession;
  answerId: string;
  reviewerId: string;
  review: ReviewInput;
}): Promise<ApplyReviewResult> {
  const { session } = input;
  if (!reviewOpen(session) || !session.currentQuestionId) {
    return { errorKey: "invalidState" };
  }

  // The answer must belong to a team of this session, or a reviewer could
  // change scores in someone else's quiz by guessing answer ids.
  const [target] = await db
    .select({
      teamId: answers.teamId,
      questionId: answers.questionId,
    })
    .from(answers)
    .innerJoin(teams, eq(teams.id, answers.teamId))
    .where(and(eq(answers.id, input.answerId), eq(teams.sessionId, session.id)))
    .limit(1);
  if (!target) return { errorKey: "answerNotFound" };

  // Only questions already played (up to the one the break follows).
  const order = await loadPlayOrder(session.quizId);
  const position = new Map(order.map((q, index) => [q.id, index]));
  const targetIndex = position.get(target.questionId);
  const currentIndex = position.get(session.currentQuestionId);
  if (
    targetIndex === undefined ||
    currentIndex === undefined ||
    targetIndex > currentIndex
  ) {
    return { errorKey: "answerNotFound" };
  }
  const question = order[targetIndex];
  // Only ticked typed-answer questions: everything else is auto-graded.
  if (!isReviewableQuestion(question)) return { errorKey: "notReviewable" };

  const decision = decideReview(
    {
      maxPoints: questionMaxPoints(
        question.questionType,
        question.pointsBase,
        question.correctAnswer
      ),
    },
    input.review
  );
  if ("errorKey" in decision) return decision;

  const teamAnswers = await db
    .select({
      id: answers.id,
      questionId: answers.questionId,
      pointsAwarded: answers.pointsAwarded,
      isCorrect: answers.isCorrect,
      wager: answers.wager,
    })
    .from(answers)
    .where(eq(answers.teamId, target.teamId));
  // Answers to questions no longer in the quiz sort last; they still
  // count in the total.
  teamAnswers.sort(
    (a, b) =>
      (position.get(a.questionId) ?? Number.MAX_SAFE_INTEGER) -
      (position.get(b.questionId) ?? Number.MAX_SAFE_INTEGER)
  );

  const rescored = rescoreTeamAnswers(teamAnswers, {
    answerId: input.answerId,
    points: decision.points,
    isCorrect: decision.isCorrect,
  });
  if ("errorKey" in rescored) return rescored;
  if (rescored.changes.length === 0) {
    return { ok: true, changes: [], total: rescored.total };
  }

  // Every write is conditional on the intermission still being up, so a
  // click that races the host ending it changes nothing.
  const stillInIntermission = sql`exists (select 1 from ${gameSessions} where ${gameSessions.id} = ${session.id} and ${gameSessions.status} = 'between_rounds' and ${gameSessions.roundBreakPhase} = 'intermission')`;

  const answerUpdates = rescored.changes.map((change) =>
    db
      .update(answers)
      .set({
        pointsAwarded: change.newPoints,
        isCorrect: change.newIsCorrect,
        hostOverride: true,
      })
      .where(and(eq(answers.id, change.answerId), stillInIntermission))
      .returning({ id: answers.id })
  );
  // The total is recomputed from the answers, never adjusted by a delta,
  // so it always equals their sum.
  const totalUpdate = db
    .update(teams)
    .set({
      totalScore: sql`(select coalesce(sum(${answers.pointsAwarded}), 0) from ${answers} where ${answers.teamId} = ${target.teamId})`,
    })
    .where(and(eq(teams.id, target.teamId), stillInIntermission));

  // Audit rows go in the same transaction, under the same condition, so
  // there is never a changed answer without its audit row or the other
  // way round. INSERT ... SELECT writes the table's columns in schema
  // order, so the keys below follow answer-reviews.ts.
  const auditInserts = rescored.changes.map((change) =>
    db.insert(answerReviews).select((qb) =>
      qb
        .select({
          id: sql<string>`gen_random_uuid()`.as("id"),
          sessionId: sql<string>`${session.id}::uuid`.as("session_id"),
          answerId: sql<string>`${change.answerId}::uuid`.as("answer_id"),
          teamId: sql<string>`${target.teamId}::uuid`.as("team_id"),
          reviewerId: sql<string>`${input.reviewerId}::uuid`.as("reviewer_id"),
          oldPoints: sql<number>`${change.oldPoints}::integer`.as("old_points"),
          newPoints: sql<number>`${change.newPoints}::integer`.as("new_points"),
          oldIsCorrect: sql<boolean>`${change.oldIsCorrect}::boolean`.as(
            "old_is_correct"
          ),
          newIsCorrect: sql<boolean>`${change.newIsCorrect}::boolean`.as(
            "new_is_correct"
          ),
          createdAt: sql<Date>`now()`.as("created_at"),
          publishedAt: sql<Date | null>`null::timestamptz`.as("published_at"),
        })
        .from(gameSessions)
        .where(
          and(
            eq(gameSessions.id, session.id),
            eq(gameSessions.status, "between_rounds"),
            eq(gameSessions.roundBreakPhase, "intermission")
          )
        )
    )
  );

  const [firstUpdate, ...rest] = answerUpdates;
  const results = await db.batch([
    firstUpdate,
    ...rest,
    totalUpdate,
    ...auditInserts,
  ]);
  const updated = results.slice(0, answerUpdates.length).flat();
  if (updated.length === 0) return { errorKey: "invalidState" };

  return { ok: true, changes: rescored.changes, total: rescored.total };
}

/** Audit rows for the given answers, oldest first, with who made them. */
export async function loadReviewHistory(answerIds: string[]) {
  if (answerIds.length === 0) return [];
  return db
    .select({
      answerId: answerReviews.answerId,
      reviewerName: users.displayName,
      oldPoints: answerReviews.oldPoints,
      newPoints: answerReviews.newPoints,
      createdAt: answerReviews.createdAt,
      publishedAt: answerReviews.publishedAt,
    })
    .from(answerReviews)
    .leftJoin(users, eq(users.id, answerReviews.reviewerId))
    .where(inArray(answerReviews.answerId, answerIds))
    .orderBy(asc(answerReviews.createdAt));
}
