"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import {
  editedQuestion,
  questionAdminError,
  saveQuestion,
} from "@/lib/question-placement";
import { optionImageKeys } from "@/lib/live-quiz/question-media";
import { mediaColumns, readQuestionMedia } from "@/lib/uploaded-media";
import {
  createMultipleChoiceQuestionSchema,
  MULTIPLE_CHOICE_OPTION_COUNT,
} from "@/lib/schemas/question";

/**
 * Adds a multiple-choice question (or a block's sub-question), or with
 * `questionId` saves an edit of one.
 */
export async function saveMultipleChoiceQuestionAction(
  quizId: string,
  roundId: string,
  formData: FormData
) {
  const adminError = await questionAdminError();
  if (adminError) return { errorKey: adminError };

  const raw = {
    questionText: formData.get("questionText"),
    options: [
      formData.get("option0"),
      formData.get("option1"),
      formData.get("option2"),
      formData.get("option3"),
    ],
    correctIndex: formData.get("correctIndex"),
    timeLimitSeconds: formData.get("timeLimitSeconds"),
    pointsBase: formData.get("pointsBase"),
  };

  const parsed = createMultipleChoiceQuestionSchema.safeParse(raw);
  if (!parsed.success) {
    return { errorKey: "invalidData" as const };
  }

  const edited = await editedQuestion(
    quizId,
    roundId,
    formData,
    "multiple_choice"
  );
  if (edited === "questionNotFound") return { errorKey: edited };

  const media = await readQuestionMedia(formData, "media", edited?.mediaUrl);
  if (media === "invalidMedia") return { errorKey: media };
  const storedOptionImages = optionImageKeys(edited?.optionImages);

  // One optional image per option (2×2 picture grid on the TV).
  const optionImages: (string | null)[] = [];
  for (let i = 0; i < MULTIPLE_CHOICE_OPTION_COUNT; i += 1) {
    const image = await readQuestionMedia(
      formData,
      `optionImage${i}`,
      storedOptionImages[i] ?? null
    );
    if (image === "invalidMedia" || (image && image.mediaType !== "image")) {
      return { errorKey: "invalidMedia" as const };
    }
    optionImages.push(image?.mediaUrl ?? null);
  }

  const parentId = formData.get("parentQuestionId");
  const error = await saveQuestion(
    quizId,
    roundId,
    edited,
    typeof parentId === "string" && parentId ? parentId : null,
    "multiple_choice",
    {
      questionText: parsed.data.questionText,
      options: parsed.data.options,
      correctAnswer: parsed.data.correctIndex,
      optionImages: optionImages.some(Boolean) ? optionImages : null,
      ...mediaColumns(media),
      timeLimitSeconds: parsed.data.timeLimitSeconds,
      pointsBase: parsed.data.pointsBase,
    }
  );
  if (error) return { errorKey: error };

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
