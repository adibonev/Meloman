"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import {
  editedQuestion,
  questionAdminError,
  saveQuestion,
} from "@/lib/question-placement";
import { createAudioQuestionMetadataSchema } from "@/lib/schemas/question";
import { verifyUploadedMedia } from "@/lib/uploaded-media";

/** Adds an audio question, or with `questionId` saves an edit of one. */
export async function saveAudioQuestionAction(
  quizId: string,
  roundId: string,
  formData: FormData
) {
  const adminError = await questionAdminError();
  if (adminError) return { errorKey: adminError };

  const edited = await editedQuestion(quizId, roundId, formData, "audio");
  if (edited === "questionNotFound") return { errorKey: edited };

  // The browser already uploaded the clip to R2 (see lib/upload-client.ts)
  // and sends only its key. An edit that keeps its clip sends the old key.
  const key = formData.get("audioKey");
  if (!edited || key !== edited.mediaUrl) {
    const mediaError = await verifyUploadedMedia("audio", key);
    if (mediaError === "mediaTooLarge") {
      return { errorKey: "audioTooLarge" as const };
    }
    if (mediaError) return { errorKey: "audioMissing" as const };
  }
  if (typeof key !== "string" || !key) {
    return { errorKey: "audioMissing" as const };
  }

  const rawAnswers = (formData.get("acceptableAnswers") ?? "").toString();
  const acceptableAnswers = rawAnswers
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const parsed = createAudioQuestionMetadataSchema.safeParse({
    questionText: formData.get("questionText"),
    acceptableAnswers,
    timeLimitSeconds: formData.get("timeLimitSeconds"),
    pointsBase: formData.get("pointsBase"),
  });
  if (!parsed.success) {
    return { errorKey: "invalidData" as const };
  }

  const error = await saveQuestion(quizId, roundId, edited, null, "audio", {
    questionText: parsed.data.questionText,
    correctAnswer: parsed.data.acceptableAnswers[0],
    acceptableAnswers: parsed.data.acceptableAnswers,
    mediaUrl: key,
    mediaType: "audio",
    mediaSource: "Other",
    adminReview: formData.get("adminReview") === "true",
    timeLimitSeconds: parsed.data.timeLimitSeconds,
    pointsBase: parsed.data.pointsBase,
  });
  if (error) return { errorKey: error };

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}/rounds/${roundId}`, locale });
}
