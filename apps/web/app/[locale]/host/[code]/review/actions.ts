"use server";

import { z } from "zod";
import { applyAnswerReview } from "@/lib/live-quiz/answer-review-service";
import { loadReviewSession } from "./review-session";

export type ReviewActionErrorKey =
  | "unauthorized"
  | "forbidden"
  | "notFound"
  | "invalidState"
  | "answerNotFound"
  | "notReviewable"
  | "invalidPoints";

export type ReviewActionResult =
  | { errorKey: ReviewActionErrorKey }
  | { ok: true; total: number };

const reviewInputSchema = z.object({ points: z.number().int().min(0) }).strict();

/**
 * Re-scores one answer during the intermission. Players are not told:
 * the change shows up for them when the host ends the intermission.
 */
export async function reviewAnswerAction(
  code: string,
  answerId: string,
  input: unknown
): Promise<ReviewActionResult> {
  const parsedId = z.string().uuid().safeParse(answerId);
  if (!parsedId.success) return { errorKey: "answerNotFound" };
  const parsedInput = reviewInputSchema.safeParse(input);
  if (!parsedInput.success) return { errorKey: "invalidPoints" };

  const access = await loadReviewSession(code);
  if ("errorKey" in access) return access;

  const result = await applyAnswerReview({
    session: access.session,
    answerId: parsedId.data,
    reviewerId: access.reviewerId,
    review: parsedInput.data,
  });
  if ("errorKey" in result) return result;
  return { ok: true, total: result.total };
}
