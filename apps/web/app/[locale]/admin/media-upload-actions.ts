"use server";

import { randomUUID } from "node:crypto";
import { auth } from "@/auth";
import {
  checkMediaFile,
  isMediaUploadKind,
  mediaKeyFor,
  type MediaFileError,
} from "@/lib/media-upload";
import { getUploadUrl } from "@/lib/r2";

export type CreateUploadUrlResult =
  | { ok: true; key: string; url: string }
  | {
      ok: false;
      errorKey: "unauthorized" | "forbidden" | "uploadFailed" | MediaFileError;
    };

/**
 * Step 1 of a direct upload: an admin asks for a signed PUT URL for one
 * file. The browser then sends the file to R2 itself (no Vercel size cap)
 * and gives the returned key to the form's save action.
 */
export async function createMediaUploadUrlAction(input: {
  kind: string;
  contentType: string;
  size: number;
}): Promise<CreateUploadUrlResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, errorKey: "unauthorized" };
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return { ok: false, errorKey: "forbidden" };
  }

  if (!isMediaUploadKind(input.kind)) {
    return { ok: false, errorKey: "mediaWrongType" };
  }
  const size = Number(input.size);
  const fileError = checkMediaFile(input.kind, {
    type: String(input.contentType),
    size: Number.isFinite(size) ? size : 0,
  });
  if (fileError) return { ok: false, errorKey: fileError };

  const key = mediaKeyFor(input.kind, input.contentType, randomUUID());
  try {
    const url = await getUploadUrl(key, input.contentType, size);
    return { ok: true, key, url };
  } catch (err) {
    console.error("Signing R2 upload URL failed:", err);
    return { ok: false, errorKey: "uploadFailed" };
  }
}
