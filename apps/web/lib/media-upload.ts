// Rules for media the admin uploads straight from the browser to R2.
//
// Why direct upload: a Server Action body passes through Vercel, which
// rejects requests over ~4.5 MB, so videos (and big audio) failed in
// production. The browser now asks the server for a short-lived signed PUT
// URL and sends the file to R2 itself; the server only ever sees the key.
//
// Shared by the server action that signs URLs and by the forms, so both
// check the same types and sizes.

export const MEDIA_UPLOAD_KINDS = {
  audio: {
    mimeTypes: ["audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a"],
    maxBytes: 15 * 1024 * 1024,
    prefix: "quiz-audio",
  },
  image: {
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
    maxBytes: 10 * 1024 * 1024,
    prefix: "quiz-images",
  },
  // Video shown with a question (rounds 2 and 4 of "Кино и музика").
  video: {
    mimeTypes: ["video/mp4"],
    maxBytes: 150 * 1024 * 1024,
    prefix: "quiz-video",
  },
  // Guest-host intro of a final round.
  guestVideo: {
    mimeTypes: ["video/mp4"],
    maxBytes: 150 * 1024 * 1024,
    prefix: "round-video",
  },
} as const satisfies Record<
  string,
  { mimeTypes: readonly string[]; maxBytes: number; prefix: string }
>;

export type MediaUploadKind = keyof typeof MEDIA_UPLOAD_KINDS;

export type MediaFileError = "mediaMissing" | "mediaTooLarge" | "mediaWrongType";

const EXTENSION_BY_MIME: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
};

export function isMediaUploadKind(value: unknown): value is MediaUploadKind {
  return (
    typeof value === "string" && Object.hasOwn(MEDIA_UPLOAD_KINDS, value)
  );
}

export function checkMediaFile(
  kind: MediaUploadKind,
  file: { type: string; size: number }
): MediaFileError | null {
  const rules = MEDIA_UPLOAD_KINDS[kind];
  if (file.size <= 0) return "mediaMissing";
  if (!(rules.mimeTypes as readonly string[]).includes(file.type)) {
    return "mediaWrongType";
  }
  if (file.size > rules.maxBytes) return "mediaTooLarge";
  return null;
}

export function mediaKeyFor(
  kind: MediaUploadKind,
  mimeType: string,
  id: string
): string {
  const ext = EXTENSION_BY_MIME[mimeType] ?? "bin";
  return `${MEDIA_UPLOAD_KINDS[kind].prefix}/${id}.${ext}`;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/**
 * True when `key` has the shape this app signs for `kind`. Forms send the
 * key back after uploading; checking it stops a crafted request from
 * pointing a question at some other object in the bucket.
 */
export function isMediaKey(kind: MediaUploadKind, key: unknown): key is string {
  if (typeof key !== "string") return false;
  const { prefix, mimeTypes } = MEDIA_UPLOAD_KINDS[kind];
  const extensions = [...new Set(mimeTypes.map((m) => EXTENSION_BY_MIME[m]))];
  return new RegExp(`^${prefix}/${UUID}\\.(${extensions.join("|")})$`).test(
    key
  );
}

export function megabytes(bytes: number): number {
  return Math.round(bytes / (1024 * 1024));
}
