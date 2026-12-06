"use server";

import { getLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { questions } from "@meloman/db/schema";
import { redirect } from "@/i18n/navigation";
import {
  placeNewQuestion,
  questionAdminError,
  readWagerSettings,
  wagerColumns,
} from "@/lib/question-placement";
import { readQuestionMedia } from "@/lib/uploaded-media";
import { createOpenTextQuestionSchema } from "@/lib/schemas/question";

export async function createOpenTextQuestionAction(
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

  const media = await readQuestionMedia(formData);
  if (media === "invalidMedia") return { errorKey: media };

  const placement = await placeNewQuestion(quizId, roundId, null);
  if (typeof placement === "string") return { errorKey: placement };

  // For open-text, the first acceptable answer is the canonical reveal label.
  // We persist the full list under acceptableAnswers and a copy of the first
  // entry under correctAnswer (notNull column) for symmetry with other types.
  await db.insert(questions).values({
    roundId,
    questionType: "open_text",
    questionText: parsed.data.questionText,
    correctAnswer: parsed.data.acceptableAnswers[0],
    acceptableAnswers: parsed.data.acceptableAnswers,
    ...placement,
    ...media,
    ...wagerColumns(wager),
    timeLimitSeconds: parsed.data.timeLimitSeconds,
    pointsBase: parsed.data.pointsBase,
  });

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
