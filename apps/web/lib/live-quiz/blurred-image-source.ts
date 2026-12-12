import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@meloman/db";
import { questions } from "@meloman/db/schema";
import { blurredPictureOf } from "@/lib/live-quiz/blurred-image";

const mediaColumns = {
  questionType: questions.questionType,
  mediaUrl: questions.mediaUrl,
  mediaType: questions.mediaType,
  mediaBlurPx: questions.mediaBlurPx,
};

/** blurredPictureOf, loaded by question id (with its block, if any). */
export async function loadBlurredPicture(
  questionId: string
): Promise<{ key: string; blurPx: number } | null> {
  const [question] = await db
    .select({ ...mediaColumns, parentQuestionId: questions.parentQuestionId })
    .from(questions)
    .where(eq(questions.id, questionId))
    .limit(1);
  if (!question) return null;

  const [block] = question.parentQuestionId
    ? await db
        .select(mediaColumns)
        .from(questions)
        .where(eq(questions.id, question.parentQuestionId))
        .limit(1)
    : [];
  return blurredPictureOf(question, block ?? null);
}
