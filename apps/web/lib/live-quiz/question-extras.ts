import "server-only";

import { asc, eq } from "drizzle-orm";
import { db } from "@meloman/db";
import { questions, rounds } from "@meloman/db/schema";
import { getDownloadUrl } from "@/lib/r2";
import {
  playableQuestionOrder,
  subQuestionProgress,
} from "@/lib/live-quiz/question-order";
import {
  mediaKeysToPreload,
  optionImageKeys,
  questionMedia,
  questionMediaBlurPx,
  type MediaKind,
} from "@/lib/live-quiz/question-media";

export type SignedMedia = {
  kind: MediaKind;
  key: string;
  signedUrl: string;
  // Blurred until the reveal (pictures only); null = sharp.
  blurPx: number | null;
};

export type QuestionExtras = {
  // The block a sub-question belongs to, and "2 of 4".
  blockText: string | null;
  progress: { index: number; total: number } | null;
  // Own or block media; null for image-reveal (drawn on its own) or none.
  media: SignedMedia | null;
  // One image (or null) per option; [] when the options have none.
  optionImages: ({ key: string; signedUrl: string } | null)[];
  // Media of the question after this one, to fetch ahead of time.
  preload: { key: string; signedUrl: string }[];
};

async function sign(key: string): Promise<string | null> {
  try {
    return await getDownloadUrl(key);
  } catch (err) {
    console.error("R2 signed URL failed:", err);
    return null;
  }
}

/**
 * What the TV needs about the current question beyond its own row:
 * block context, media, option images, and the next question's media.
 */
export async function loadQuestionExtras(
  quizId: string,
  currentQuestionId: string | null
): Promise<QuestionExtras> {
  const rows = await db
    .select({
      id: questions.id,
      questionType: questions.questionType,
      questionText: questions.questionText,
      orderIndex: questions.orderIndex,
      parentQuestionId: questions.parentQuestionId,
      subIndex: questions.subIndex,
      mediaUrl: questions.mediaUrl,
      mediaType: questions.mediaType,
      mediaBlurPx: questions.mediaBlurPx,
      optionImages: questions.optionImages,
      roundOrderIndex: rounds.orderIndex,
    })
    .from(questions)
    .innerJoin(rounds, eq(rounds.id, questions.roundId))
    .where(eq(rounds.quizId, quizId))
    .orderBy(asc(rounds.orderIndex), asc(questions.orderIndex));

  const byId = new Map(rows.map((row) => [row.id, row]));
  const blockOf = (row: (typeof rows)[number]) =>
    (row.parentQuestionId && byId.get(row.parentQuestionId)) || null;

  const current = currentQuestionId ? byId.get(currentQuestionId) : undefined;
  const order = playableQuestionOrder(rows);
  // Before the first question (lobby) the next one is the first.
  const next = current
    ? order[order.findIndex((row) => row.id === current.id) + 1]
    : order[0];

  const preload = next
    ? (
        await Promise.all(
          mediaKeysToPreload(next, blockOf(next)).map(async (key) => ({
            key,
            signedUrl: await sign(key),
          }))
        )
      ).filter((item): item is { key: string; signedUrl: string } =>
        Boolean(item.signedUrl)
      )
    : [];

  if (!current) {
    return {
      blockText: null,
      progress: null,
      media: null,
      optionImages: [],
      preload,
    };
  }

  const block = blockOf(current);
  const own =
    current.questionType === "image_reveal"
      ? null
      : questionMedia(current, block);
  const mediaUrl = own ? await sign(own.key) : null;

  return {
    blockText: block?.questionText ?? null,
    progress: subQuestionProgress(rows, current.id),
    media:
      own && mediaUrl
        ? {
            ...own,
            signedUrl: mediaUrl,
            blurPx: questionMediaBlurPx(current, block),
          }
        : null,
    optionImages: await Promise.all(
      optionImageKeys(current.optionImages).map(async (key) => {
        const signedUrl = key ? await sign(key) : null;
        return key && signedUrl ? { key, signedUrl } : null;
      })
    ),
    preload,
  };
}
