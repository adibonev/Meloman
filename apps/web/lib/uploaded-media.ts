import "server-only";

import {
  isMediaKey,
  MEDIA_UPLOAD_KINDS,
  type MediaUploadKind,
} from "@/lib/media-upload";
import { getObjectSize } from "@/lib/r2";
import { IMAGE_BLUR_MAX_PX, IMAGE_BLUR_MIN_PX } from "@/lib/schemas/question";

/**
 * Step 2 of a direct upload, in the form's save action: the key the
 * browser sends back must be one we sign for this kind, and the object
 * must really be in R2 within the size limit.
 */
export async function verifyUploadedMedia(
  kind: MediaUploadKind,
  key: unknown
): Promise<"mediaMissing" | "mediaTooLarge" | null> {
  if (!isMediaKey(kind, key)) return "mediaMissing";
  const size = await getObjectSize(key);
  if (size === null || size === 0) return "mediaMissing";
  if (size > MEDIA_UPLOAD_KINDS[kind].maxBytes) return "mediaTooLarge";
  return null;
}

export type QuestionMediaKind = "image" | "audio" | "video";

/**
 * All three media columns, so saving an edit without media also clears
 * what the question had.
 */
export function mediaColumns(
  media: {
    mediaUrl: string;
    mediaType: QuestionMediaKind;
    mediaBlurPx: number | null;
  } | null
) {
  return {
    mediaUrl: media?.mediaUrl ?? null,
    mediaType: media?.mediaType ?? null,
    mediaBlurPx: media?.mediaBlurPx ?? null,
  };
}

/**
 * Optional media of a question form: `mediaKey` + `mediaType` fields, and
 * `mediaBlurPx` for a picture blurred until the reveal. Returns null when
 * the form sent none, the values to store when they check out, or
 * "invalidMedia".
 */
export async function readQuestionMedia(
  formData: FormData,
  prefix = "media",
  // The key the edited question already has: kept as is, without the
  // upload checks (older keys predate the signed-upload key format).
  keepKey: string | null = null
): Promise<
  | {
      mediaUrl: string;
      mediaType: QuestionMediaKind;
      mediaBlurPx: number | null;
    }
  | null
  | "invalidMedia"
> {
  const key = formData.get(`${prefix}Key`);
  const type = formData.get(`${prefix}Type`);
  if (!key) return null;
  if (type !== "image" && type !== "audio" && type !== "video") {
    return "invalidMedia";
  }
  const blur = formData.get(`${prefix}BlurPx`);
  let mediaBlurPx: number | null = null;
  if (blur) {
    const px = Number(blur);
    if (
      type !== "image" ||
      !Number.isInteger(px) ||
      px < IMAGE_BLUR_MIN_PX ||
      px > IMAGE_BLUR_MAX_PX
    ) {
      return "invalidMedia";
    }
    mediaBlurPx = px;
  }
  if (typeof key !== "string") return "invalidMedia";
  if (key !== keepKey && (await verifyUploadedMedia(type, key))) {
    return "invalidMedia";
  }
  return { mediaUrl: key, mediaType: type, mediaBlurPx };
}
