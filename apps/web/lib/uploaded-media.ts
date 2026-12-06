import "server-only";

import {
  isMediaKey,
  MEDIA_UPLOAD_KINDS,
  type MediaUploadKind,
} from "@/lib/media-upload";
import { getObjectSize } from "@/lib/r2";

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
