"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import {
  editedQuestion,
  questionAdminError,
  saveQuestion,
} from "@/lib/question-placement";
import { mediaColumns, readQuestionMedia } from "@/lib/uploaded-media";
import { createBlockQuestionSchema } from "@/lib/schemas/question";

/** Adds a block, or with `questionId` saves an edit of one. */
export async function saveBlockQuestionAction(
  quizId: string,
  roundId: string,
  formData: FormData
) {
  const adminError = await questionAdminError();
  if (adminError) return { errorKey: adminError };

  const parsed = createBlockQuestionSchema.safeParse({
    questionText: formData.get("questionText"),
  });
  if (!parsed.success) return { errorKey: "invalidData" as const };

  const edited = await editedQuestion(quizId, roundId, formData, "block");
  if (edited === "questionNotFound") return { errorKey: edited };

  const media = await readQuestionMedia(formData, "media", edited?.mediaUrl);
  if (media === "invalidMedia") return { errorKey: media };

  // A block is never answered, but correct_answer is NOT NULL (and a JS
  // null may reach Postgres as SQL NULL), so it holds an empty string.
  // Timer and points live on its sub-questions.
  const error = await saveQuestion(quizId, roundId, edited, null, "block", {
    questionText: parsed.data.questionText,
    correctAnswer: "",
    ...mediaColumns(media),
  });
  if (error) return { errorKey: error };

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
