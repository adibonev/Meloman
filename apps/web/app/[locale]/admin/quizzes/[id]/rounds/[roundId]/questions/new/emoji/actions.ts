"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import {
  editedQuestion,
  questionAdminError,
  saveQuestion,
} from "@/lib/question-placement";
import { createEmojiQuestionSchema } from "@/lib/schemas/question";

/** Adds an emoji question, or with `questionId` saves an edit of one. */
export async function saveEmojiQuestionAction(
  quizId: string,
  roundId: string,
  formData: FormData
) {
  const adminError = await questionAdminError();
  if (adminError) return { errorKey: adminError };

  // Acceptable answers come as one textarea, one per line.
  const acceptableAnswers = (formData.get("acceptableAnswers") ?? "")
    .toString()
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const parsed = createEmojiQuestionSchema.safeParse({
    emoji: formData.get("emoji"),
    acceptableAnswers,
    timeLimitSeconds: formData.get("timeLimitSeconds"),
    pointsBase: formData.get("pointsBase"),
  });
  if (!parsed.success) return { errorKey: "invalidData" as const };

  const edited = await editedQuestion(quizId, roundId, formData, "emoji");
  if (edited === "questionNotFound") return { errorKey: edited };

  // The emoji row is the question text; it is graded like open text.
  const error = await saveQuestion(quizId, roundId, edited, null, "emoji", {
    questionText: parsed.data.emoji,
    correctAnswer: parsed.data.acceptableAnswers[0],
    acceptableAnswers: parsed.data.acceptableAnswers,
    timeLimitSeconds: parsed.data.timeLimitSeconds,
    pointsBase: parsed.data.pointsBase,
  });
  if (error) return { errorKey: error };

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
