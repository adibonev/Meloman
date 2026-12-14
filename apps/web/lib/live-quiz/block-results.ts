import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@meloman/db";
import { answers, questions, teams } from "@meloman/db/schema";
import { resolveQuestionContent } from "@/lib/question-content";
import {
  blockPointsByTeam,
  blockRevealMode,
  buildBlockSummary,
  questionPointsHidden,
  scoresBeforeBlock,
  type BlockRevealMode,
  type BlockSummary,
} from "@/lib/live-quiz/block-reveal";
import { loadPendingReviewDeltas } from "@/lib/live-quiz/answer-review-service";

type SessionStatus = Parameters<typeof blockRevealMode>[0]["status"];

export type BlockReveal = {
  mode: BlockRevealMode;
  // Set in "summary" mode only.
  summary: BlockSummary | null;
  // Team totals safe to show players: before the block while it is
  // "hidden", before the current question while it is open, unchanged
  // otherwise.
  maskScores: <T extends { id: string; totalScore: number }>(teams: T[]) => T[];
};

const NORMAL: BlockReveal = {
  mode: "normal",
  summary: null,
  maskScores: (rows) => rows,
};

/**
 * Totals without the points already won on the open question, so the
 * leaderboard can't tell who answered it right.
 */
async function maskOpenQuestion(
  sessionId: string,
  questionId: string
): Promise<BlockReveal> {
  const rows = await db
    .select({ teamId: answers.teamId, pointsAwarded: answers.pointsAwarded })
    .from(answers)
    .innerJoin(teams, eq(teams.id, answers.teamId))
    .where(
      and(eq(teams.sessionId, sessionId), eq(answers.questionId, questionId))
    );
  const points = new Map(rows.map((row) => [row.teamId, row.pointsAwarded]));
  return {
    ...NORMAL,
    maskScores: (teamRows) => scoresBeforeBlock(teamRows, points),
  };
}

type BlockRevealInput = {
  sessionId: string;
  status: SessionStatus;
  pausedFromStatus: SessionStatus | null;
  currentQuestionId: string | null;
  locale: string;
};

/**
 * What players and the TV may see about the current question and its
 * block (see block-reveal.ts). Grading is untouched; this only decides
 * what leaves the server.
 *
 * Its `maskScores` also keeps back the points the host changed during a
 * round-break intermission that is still up (see answer-review.ts), so
 * every leaderboard players can reach shows them only once it ends.
 */
export async function loadBlockReveal(
  input: BlockRevealInput
): Promise<BlockReveal> {
  const [reveal, pendingReview] = await Promise.all([
    loadBlockRevealParts(input),
    loadPendingReviewDeltas(input.sessionId, input.status),
  ]);
  if (pendingReview.size === 0) return reveal;
  return {
    ...reveal,
    maskScores: (rows) =>
      scoresBeforeBlock(reveal.maskScores(rows), pendingReview),
  };
}

async function loadBlockRevealParts(
  input: BlockRevealInput
): Promise<BlockReveal> {
  const questionId = input.currentQuestionId;
  if (!questionId) return NORMAL;

  const [current] = await db
    .select({ parentQuestionId: questions.parentQuestionId })
    .from(questions)
    .where(eq(questions.id, questionId))
    .limit(1);
  const openQuestion = questionPointsHidden(input)
    ? () => maskOpenQuestion(input.sessionId, questionId)
    : () => Promise.resolve(NORMAL);
  if (!current?.parentQuestionId) return openQuestion();

  const parts = await db
    .select({
      id: questions.id,
      questionType: questions.questionType,
      questionText: questions.questionText,
      options: questions.options,
      correctAnswer: questions.correctAnswer,
      pointsBase: questions.pointsBase,
      subIndex: questions.subIndex,
      translations: questions.translations,
    })
    .from(questions)
    .where(eq(questions.parentQuestionId, current.parentQuestionId));
  parts.sort((a, b) => (a.subIndex ?? 0) - (b.subIndex ?? 0));

  const mode = blockRevealMode({
    status: input.status,
    pausedFromStatus: input.pausedFromStatus,
    progress: {
      index: parts.findIndex((part) => part.id === input.currentQuestionId) + 1,
      total: parts.length,
    },
  });
  if (mode === "normal") return openQuestion();

  const blockAnswers = await db
    .select({
      teamId: answers.teamId,
      questionId: answers.questionId,
      isCorrect: answers.isCorrect,
      pointsAwarded: answers.pointsAwarded,
    })
    .from(answers)
    .innerJoin(teams, eq(teams.id, answers.teamId))
    .where(
      and(
        eq(teams.sessionId, input.sessionId),
        inArray(
          answers.questionId,
          parts.map((part) => part.id)
        )
      )
    );

  if (mode === "hidden") {
    const points = blockPointsByTeam(blockAnswers);
    return {
      mode,
      summary: null,
      maskScores: (rows) => scoresBeforeBlock(rows, points),
    };
  }

  const sessionTeams = await db
    .select({
      id: teams.id,
      name: teams.name,
      color: teams.color,
      avatarEmoji: teams.avatarEmoji,
    })
    .from(teams)
    .where(eq(teams.sessionId, input.sessionId));

  const resolvedParts = parts.map((part) => {
    const options = Array.isArray(part.options)
      ? part.options.filter((o): o is string => typeof o === "string")
      : [];
    const resolved = resolveQuestionContent(
      { questionText: part.questionText, options, acceptableAnswers: [] },
      part.translations,
      input.locale
    );
    return {
      id: part.id,
      questionType: part.questionType,
      questionText: resolved.questionText,
      options: resolved.options,
      correctAnswer: part.correctAnswer,
      pointsBase: part.pointsBase,
    };
  });

  return {
    mode,
    summary: buildBlockSummary(resolvedParts, blockAnswers, sessionTeams),
    maskScores: (rows) => rows,
  };
}
