// Which media a question shows on the TV (and phones), as R2 keys.

export type MediaKind = "image" | "audio" | "video";

export type MediaRow = {
  questionType: string;
  mediaUrl: string | null;
  mediaType: MediaKind | null;
  mediaBlurPx?: number | null;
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

/**
 * How blurred the question's picture is until the reveal, in px, or null
 * for a sharp one. It follows the row the picture comes from (own or
 * block), and only pictures blur. Image-reveal questions draw their own.
 */
export function questionMediaBlurPx(
  question: MediaRow,
  block: MediaRow | null = null
): number | null {
  const source = mediaOf(question) ? question : block;
  if (!source || mediaOf(source)?.kind !== "image") return null;
  return source.mediaBlurPx ?? null;
}

/** CSS for a picture that stays blurred until the reveal. */
export function blurUntilRevealStyle(
  blurPx: number | null,
  reveal: boolean
): { filter: string; transform: string; transition: string } | undefined {
  if (!blurPx) return undefined;
  return {
    filter: reveal ? "blur(0px)" : `blur(${blurPx}px)`,
    // Slightly enlarged while blurred so the soft edges stay inside the frame.
    transform: reveal ? "scale(1)" : "scale(1.04)",
    transition: "filter 600ms ease-out, transform 600ms ease-out",
  };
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
