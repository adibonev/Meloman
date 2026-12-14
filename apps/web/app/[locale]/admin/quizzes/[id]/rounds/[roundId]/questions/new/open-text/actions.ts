"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import {
  editedQuestion,
  questionAdminError,
  readWagerSettings,
  saveQuestion,
  wagerColumns,
} from "@/lib/question-placement";
import { mediaColumns, readQuestionMedia } from "@/lib/uploaded-media";
import { createOpenTextQuestionSchema } from "@/lib/schemas/question";

/** Adds an open-text question, or with `questionId` saves an edit of one. */
export async function saveOpenTextQuestionAction(
  quizId: string,
  roundId: string,
  formData: FormData
) {
  const adminError = await questionAdminError();
  if (adminError) return { errorKey: adminError };

  // The form sends acceptable answers as one textarea, one per line.
  const rawAnswers = (formData.get("acceptableAnswers") ?? "").toString();
  const acceptableAnswers = rawAnswers
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const raw = {
    questionText: formData.get("questionText"),
    acceptableAnswers,
    timeLimitSeconds: formData.get("timeLimitSeconds"),
    pointsBase: formData.get("pointsBase"),
  };

  const parsed = createOpenTextQuestionSchema.safeParse(raw);
  if (!parsed.success) {
    return { errorKey: "invalidData" as const };
  }

  const wager = readWagerSettings(formData);
  if (!wager) return { errorKey: "invalidData" as const };

  const edited = await editedQuestion(quizId, roundId, formData, "open_text");
  if (edited === "questionNotFound") return { errorKey: edited };

  const media = await readQuestionMedia(formData, "media", edited?.mediaUrl);
  if (media === "invalidMedia") return { errorKey: media };

  // For open-text, the first acceptable answer is the canonical reveal label.
  // We persist the full list under acceptableAnswers and a copy of the first
  // entry under correctAnswer (notNull column) for symmetry with other types.
  const error = await saveQuestion(quizId, roundId, edited, null, "open_text", {
    questionText: parsed.data.questionText,
    correctAnswer: parsed.data.acceptableAnswers[0],
    acceptableAnswers: parsed.data.acceptableAnswers,
    ...mediaColumns(media),
    ...wagerColumns(wager),
    adminReview: formData.get("adminReview") === "true",
    timeLimitSeconds: parsed.data.timeLimitSeconds,
    pointsBase: parsed.data.pointsBase,
  });
  if (error) return { errorKey: error };

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
