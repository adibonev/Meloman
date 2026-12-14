// What players may see about a block question (e.g. "Question 6" with 4
// sub-questions) while it is played.
//
// The parts are graded and scored as usual, but players and the TV learn
// nothing about them until the last part is revealed: no correct answer,
// no right/wrong, no points, and the leaderboard stays at the totals from
// before the block. At the last reveal the whole block is summed up at
// once. The host's own page is not affected.

export type BlockRevealMode =
  // Plain question, or the block is already over: show as before.
  | "normal"
  // Mid-block: hide answers, results and the block's points.
  | "hidden"
  // Last part revealed: show the block summary.
  | "summary";

import {
  isQuestionOnScreen,
  type SessionStatus,
} from "@/lib/live-quiz/question-phase";

/**
 * Decides the mode from the session state and where the current question
 * sits in its block (`progress` is null for a plain question).
 */
export function blockRevealMode(input: {
  status: SessionStatus;
  pausedFromStatus: SessionStatus | null;
  progress: { index: number; total: number } | null;
}): BlockRevealMode {
  const { status, pausedFromStatus, progress } = input;
  if (!progress) return "normal";
  // After the last part the session moves on (between rounds, finished),
  // so the block is over by then. While a part is on screen (also while
  // only its question is read) the block is still in play.
  if (!isQuestionOnScreen(status) && status !== "paused") {
    return "normal";
  }
  const isLast = progress.index >= progress.total;
  const revealed =
    status === "reveal" ||
    (status === "paused" && pausedFromStatus === "reveal");
  return isLast && revealed ? "summary" : "hidden";
}

/**
 * While a question is open its points must not show anywhere players
 * look: they are added to the total as each team answers, so a moving
 * total would tell who got it right. True while the question is still
 * being answered (or paused at that point).
 */
export function questionPointsHidden(input: {
  status: SessionStatus;
  pausedFromStatus: SessionStatus | null;
}): boolean {
  return (
    input.status === "active" ||
    (input.status === "paused" && input.pausedFromStatus === "active")
  );
}

/**
 * Whether players may see the current question's correct answer and their
 * own result: only once it is revealed, and not for a part of a block
 * still in play.
 */
export function questionResultsVisible(input: {
  status: SessionStatus;
  mode: BlockRevealMode;
}): boolean {
  return input.status === "reveal" && input.mode !== "hidden";
}

/**
 * Team totals without the given points, for leaderboards shown mid-block
 * (or while a question is open). Points are added when an answer is submitted, so the live
 * total would give the block's results away. Never below 0, like the
 * stored total.
 */
export function scoresBeforeBlock<T extends { id: string; totalScore: number }>(
  teams: T[],
  blockPointsByTeam: ReadonlyMap<string, number>
): T[] {
  return teams.map((team) => ({
    ...team,
    totalScore: Math.max(
      0,
      team.totalScore - (blockPointsByTeam.get(team.id) ?? 0)
    ),
  }));
}

export function correctAnswerLabel(
  questionType: string,
  correctAnswer: unknown,
  options: string[]
): string | null {
  if (questionType === "multiple_choice" && typeof correctAnswer === "number") {
    return options[correctAnswer] ?? null;
  }
  if (typeof correctAnswer === "string") return correctAnswer;
  if (typeof correctAnswer === "number") return String(correctAnswer);
  if (Array.isArray(correctAnswer)) {
    return correctAnswer
      .filter(
        (item): item is string | number =>
          typeof item === "string" || typeof item === "number"
      )
      .map(String)
      .join(", ");
  }
  return null;
}

export function questionMaxPoints(
  questionType: string,
  pointsBase: number,
  correctAnswer: unknown
): number {
  if (questionType === "lyric_blank") {
    const blanks = Array.isArray(correctAnswer) ? correctAnswer.length : 0;
    return Math.max(1, blanks) * pointsBase;
  }
  if (questionType === "decade") return pointsBase * 3;
  return pointsBase;
}

export type BlockPart = {
  id: string;
  questionType: string;
  // Already resolved for the viewer's locale.
  questionText: string;
  options: string[];
  correctAnswer: unknown;
  pointsBase: number;
};

export type BlockAnswer = {
  teamId: string;
  questionId: string;
  isCorrect: boolean;
  pointsAwarded: number;
};

export type BlockTeam = {
  id: string;
  name: string;
  color: string;
  avatarEmoji: string;
};

export type BlockSummary = {
  maxPoints: number;
  // In play order.
  parts: {
    index: number;
    questionText: string;
    correctAnswerLabel: string | null;
    // Per team id: did that team get this part right (missing = no answer).
    correctByTeam: Record<string, boolean>;
  }[];
  // Most points on the block first.
  teams: (BlockTeam & { points: number })[];
};

/** Per-team sum of the points won on the block's parts. */
export function blockPointsByTeam(
  answers: BlockAnswer[]
): Map<string, number> {
  const points = new Map<string, number>();
  for (const answer of answers) {
    points.set(
      answer.teamId,
      (points.get(answer.teamId) ?? 0) + answer.pointsAwarded
    );
  }
  return points;
}

/** The end-of-block slide: every correct answer and each team's points. */
export function buildBlockSummary(
  parts: BlockPart[],
  answers: BlockAnswer[],
  teams: BlockTeam[]
): BlockSummary {
  const points = blockPointsByTeam(answers);
  return {
    maxPoints: parts.reduce(
      (sum, part) =>
        sum +
        questionMaxPoints(part.questionType, part.pointsBase, part.correctAnswer),
      0
    ),
    parts: parts.map((part, i) => ({
      index: i + 1,
      questionText: part.questionText,
      correctAnswerLabel: correctAnswerLabel(
        part.questionType,
        part.correctAnswer,
        part.options
      ),
      correctByTeam: Object.fromEntries(
        answers
          .filter((answer) => answer.questionId === part.id)
          .map((answer) => [answer.teamId, answer.isCorrect])
      ),
    })),
    teams: teams
      .map((team) => ({ ...team, points: points.get(team.id) ?? 0 }))
      .sort((a, b) => b.points - a.points),
  };
}
