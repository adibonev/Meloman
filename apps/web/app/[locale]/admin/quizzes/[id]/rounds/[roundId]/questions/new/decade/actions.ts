"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import {
  editedQuestion,
  questionAdminError,
  saveQuestion,
} from "@/lib/question-placement";
import { mediaColumns, readQuestionMedia } from "@/lib/uploaded-media";
import { createDecadeQuestionSchema } from "@/lib/schemas/question";

/** Adds a decade question, or with `questionId` saves an edit of one. */
export async function saveDecadeQuestionAction(
  quizId: string,
  roundId: string,
  formData: FormData
) {
  const adminError = await questionAdminError();
  if (adminError) return { errorKey: adminError };

  const parsed = createDecadeQuestionSchema.safeParse({
    questionText: formData.get("questionText"),
    correctYear: formData.get("correctYear"),
    timeLimitSeconds: formData.get("timeLimitSeconds"),
    pointsBase: formData.get("pointsBase"),
  });
  if (!parsed.success) {
    return { errorKey: "invalidData" as const };
  }

  const edited = await editedQuestion(quizId, roundId, formData, "decade");
  if (edited === "questionNotFound") return { errorKey: edited };

  const media = await readQuestionMedia(formData, "media", edited?.mediaUrl);
  if (media === "invalidMedia") return { errorKey: media };

  // Store the year as a plain integer in correctAnswer. The decade is derived
  // at scoring time so we don't carry redundant data.
  const error = await saveQuestion(quizId, roundId, edited, null, "decade", {
    questionText: parsed.data.questionText,
    correctAnswer: parsed.data.correctYear,
    acceptableAnswers: null,
    ...mediaColumns(media),
    timeLimitSeconds: parsed.data.timeLimitSeconds,
    pointsBase: parsed.data.pointsBase,
  });
  if (error) return { errorKey: error };

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
