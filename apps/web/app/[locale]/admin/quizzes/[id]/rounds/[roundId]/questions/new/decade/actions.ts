"use server";

import { getLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { questions } from "@meloman/db/schema";
import { redirect } from "@/i18n/navigation";
import {
  placeNewQuestion,
  questionAdminError,
} from "@/lib/question-placement";
import { readQuestionMedia } from "@/lib/uploaded-media";
import { createDecadeQuestionSchema } from "@/lib/schemas/question";

export async function createDecadeQuestionAction(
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

  const media = await readQuestionMedia(formData);
  if (media === "invalidMedia") return { errorKey: media };

  const placement = await placeNewQuestion(quizId, roundId, null);
  if (typeof placement === "string") return { errorKey: placement };

  // Store the year as a plain integer in correctAnswer. The decade is derived
  // at scoring time so we don't carry redundant data.
  await db.insert(questions).values({
    roundId,
    questionType: "decade",
    questionText: parsed.data.questionText,
    correctAnswer: parsed.data.correctYear,
    acceptableAnswers: null,
    ...placement,
    ...media,
    timeLimitSeconds: parsed.data.timeLimitSeconds,
    pointsBase: parsed.data.pointsBase,
  });

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
