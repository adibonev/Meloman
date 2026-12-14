import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@meloman/db";
import { gameSessions } from "@meloman/db/schema";
import { auth } from "@/auth";
import { canReviewSession } from "@/lib/live-quiz/answer-review";
import type { ReviewSession } from "@/lib/live-quiz/answer-review-service";

export type ReviewAccess =
  | { errorKey: "unauthorized" | "forbidden" | "notFound" }
  | {
      reviewerId: string;
      session: ReviewSession & { hostId: string; joinCode: string };
    };

/**
 * Loads a session for the answer review page and its action, and checks
 * the signed-in user may review it (the host or a super admin).
 */
export async function loadReviewSession(code: string): Promise<ReviewAccess> {
  const authSession = await auth();
  const user = authSession?.user;
  if (!user?.id) return { errorKey: "unauthorized" };

  const [row] = await db
    .select({
      id: gameSessions.id,
      quizId: gameSessions.quizId,
      hostId: gameSessions.hostId,
      joinCode: gameSessions.joinCode,
      status: gameSessions.status,
      roundBreakPhase: gameSessions.roundBreakPhase,
      currentQuestionId: gameSessions.currentQuestionId,
    })
    .from(gameSessions)
    .where(eq(gameSessions.joinCode, code.toUpperCase()))
    .limit(1);
  if (!row) return { errorKey: "notFound" };

  if (!canReviewSession({ id: user.id, role: user.role }, row.hostId)) {
    return { errorKey: "forbidden" };
  }

  return {
    reviewerId: user.id,
    session: {
      ...row,
      roundBreakPhase: row.roundBreakPhase ?? null,
      currentQuestionId: row.currentQuestionId ?? null,
    },
  };
}
