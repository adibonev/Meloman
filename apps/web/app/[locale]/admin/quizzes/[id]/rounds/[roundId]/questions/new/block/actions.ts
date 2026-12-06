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
import { createBlockQuestionSchema } from "@/lib/schemas/question";

export async function createBlockQuestionAction(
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

  const media = await readQuestionMedia(formData);
  if (media === "invalidMedia") return { errorKey: media };

  const placement = await placeNewQuestion(quizId, roundId, null);
  if (typeof placement === "string") return { errorKey: placement };

  // A block is never answered, but correct_answer is NOT NULL (and a JS
  // null may reach Postgres as SQL NULL), so it holds an empty string.
  // Timer and points live on its sub-questions.
  await db.insert(questions).values({
    roundId,
    questionType: "block",
    questionText: parsed.data.questionText,
    correctAnswer: "",
    ...placement,
    ...media,
  });

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
