"use client";

import { createMediaUploadUrlAction } from "@/app/[locale]/admin/media-upload-actions";
import type { MediaFileError, MediaUploadKind } from "@/lib/media-upload";

export type UploadErrorKey =
  | MediaFileError
  | "unauthorized"
  | "forbidden"
  | "uploadFailed";

export type UploadResult =
  | { ok: true; key: string }
  | { ok: false; errorKey: UploadErrorKey };

/**
 * Upload one file from the browser straight to R2 and return its key.
 * `onProgress` gets 0..1 while the file is being sent.
 */
export async function uploadMediaFile(
  kind: MediaUploadKind,
  file: File,
  onProgress?: (fraction: number) => void
): Promise<UploadResult> {
  const signed = await createMediaUploadUrlAction({
    kind,
    contentType: file.type,
    size: file.size,
  });
  if (!signed.ok) return signed;

  // XMLHttpRequest rather than fetch: fetch has no upload progress events,
  // and a 100 MB video needs a progress bar.
  const sent = await new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signed.url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });

  if (!sent) return { ok: false, errorKey: "uploadFailed" };
  onProgress?.(1);
  return { ok: true, key: signed.key };
}

/**
 * Map the generic media errors to a form's own error keys (e.g.
 * "audioTooLarge"), so existing translations keep working.
 */
export function namedUploadError<M, L, W>(
  errorKey: UploadErrorKey,
  names: { missing: M; tooLarge: L; wrongType: W }
): M | L | W | "unauthorized" | "forbidden" | "uploadFailed" {
  if (errorKey === "mediaMissing") return names.missing;
  if (errorKey === "mediaTooLarge") return names.tooLarge;
  if (errorKey === "mediaWrongType") return names.wrongType;
  return errorKey;
}
