// Blurred pictures for phones.
//
// A picture that stays blurred until the reveal used to reach the phone
// sharp, with a CSS blur on top: anyone could open the image URL or drop
// the filter in devtools. Phones now get a copy blurred on the server
// until the reveal, and the sharp picture only after it. The TV (host
// only) keeps the CSS blur so it can unblur smoothly.

import { IMAGE_BLUR_DEFAULT_PX } from "@/lib/schemas/question";
import {
  questionMedia,
  questionMediaBlurPx,
  type MediaKind,
} from "@/lib/live-quiz/question-media";

// Width the blurred copy is made at. Small on purpose: no detail to
// recover, and quick to make and download.
export const BLURRED_IMAGE_WIDTH = 480;

// Phones show the picture about this wide (CSS px). A CSS blur(N px) is a
// Gaussian with sigma N at that size, so the copy is blurred to match.
const PHONE_IMAGE_WIDTH = 400;

/** Gaussian sigma for the server copy that matches the CSS blur. */
export function blurSigma(blurPx: number): number {
  const sigma = blurPx * (BLURRED_IMAGE_WIDTH / PHONE_IMAGE_WIDTH);
  // sharp accepts 0.3–1000.
  return Math.min(1000, Math.max(0.3, sigma));
}

// Short, stable tag of the picture's key, so the URL (and any cached
// copy) changes when the admin swaps the picture or its blur.
function versionTag(key: string, blurPx: number): string {
  let hash = 5381;
  for (const char of `${key}:${blurPx}`) {
    hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  }
  return hash.toString(36);
}

/** Where a phone loads the blurred copy of a question's picture. */
export function blurredImagePath(
  questionId: string,
  key: string,
  blurPx: number
): string {
  return `/api/questions/${encodeURIComponent(questionId)}/blurred?v=${versionTag(key, blurPx)}`;
}

export type MediaFields = {
  questionType: string;
  mediaUrl: string | null;
  mediaType: MediaKind | null;
  mediaBlurPx: number | null;
};

/**
 * The picture a question shows blurred until its reveal, and how blurred:
 * an image-reveal photo, or a picture (own or the block's) with a blur
 * set. Null when the question has no such picture.
 */
export function blurredPictureOf(
  question: MediaFields,
  block: MediaFields | null
): { key: string; blurPx: number } | null {
  if (question.questionType === "image_reveal") {
    return question.mediaUrl
      ? {
          key: question.mediaUrl,
          blurPx: question.mediaBlurPx ?? IMAGE_BLUR_DEFAULT_PX,
        }
      : null;
  }
  const media = questionMedia(question, block);
  const blurPx = questionMediaBlurPx(question, block);
  return media?.kind === "image" && blurPx
    ? { key: media.key, blurPx }
    : null;
}
