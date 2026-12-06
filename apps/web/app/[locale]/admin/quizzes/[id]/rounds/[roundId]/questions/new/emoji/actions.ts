"use server";

import { getLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { questions } from "@meloman/db/schema";
import { redirect } from "@/i18n/navigation";
import {
  placeNewQuestion,
  questionAdminError,
} from "@/lib/question-placement";
import { createEmojiQuestionSchema } from "@/lib/schemas/question";

export async function createEmojiQuestionAction(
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

  const placement = await placeNewQuestion(quizId, roundId, null);
  if (typeof placement === "string") return { errorKey: placement };

  // The emoji row is the question text; it is graded like open text.
  await db.insert(questions).values({
    roundId,
    questionType: "emoji",
    questionText: parsed.data.emoji,
    correctAnswer: parsed.data.acceptableAnswers[0],
    acceptableAnswers: parsed.data.acceptableAnswers,
    ...placement,
    timeLimitSeconds: parsed.data.timeLimitSeconds,
    pointsBase: parsed.data.pointsBase,
  });

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
