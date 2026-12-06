// Which media a question shows on the TV (and phones), as R2 keys.

export type MediaKind = "image" | "audio" | "video";

export type MediaRow = {
  questionType: string;
  mediaUrl: string | null;
  mediaType: MediaKind | null;
};

function mediaOf(row: MediaRow): { kind: MediaKind; key: string } | null {
  if (!row.mediaUrl) return null;
  if (row.mediaType) return { kind: row.mediaType, key: row.mediaUrl };
  // Older rows have no media_type; their question type implies it.
  if (row.questionType === "audio") return { kind: "audio", key: row.mediaUrl };
  if (row.questionType === "image_reveal") {
    return { kind: "image", key: row.mediaUrl };
  }
  return null;
}

/**
 * A question's own media, else its block's (a sub-question without its
 * own picture shows the block's shared one).
 */
export function questionMedia(
  question: MediaRow,
  block: MediaRow | null = null
): { kind: MediaKind; key: string } | null {
  return mediaOf(question) ?? (block ? mediaOf(block) : null);
}

/** `option_images` as one key-or-null per option; [] when there are none. */
export function optionImageKeys(value: unknown): (string | null)[] {
  if (!Array.isArray(value)) return [];
  const keys = value.map((item) =>
    typeof item === "string" && item.length > 0 ? item : null
  );
  return keys.some(Boolean) ? keys : [];
}

/** R2 keys worth fetching before a question starts. */
export function mediaKeysToPreload(
  question: MediaRow & { optionImages: unknown },
  block: MediaRow | null = null
): string[] {
  const keys: string[] = [];
  // Image-reveal pictures are drawn with their own blur and signed URL.
  if (question.questionType !== "image_reveal") {
    const media = questionMedia(question, block);
    if (media) keys.push(media.key);
  }
  for (const key of optionImageKeys(question.optionImages)) {
    if (key) keys.push(key);
  }
  return keys;
}
