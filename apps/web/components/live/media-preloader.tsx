"use client";

import { useEffect } from "react";
import { preloadMedia } from "@/lib/media-preload";

/** Fetches the next question's media in the background. Renders nothing. */
export function MediaPreloader({
  items,
}: {
  items: { key: string; signedUrl: string }[];
}) {
  const keys = items.map((item) => item.key).join("|");
  useEffect(() => {
    for (const item of items) preloadMedia(item.key, item.signedUrl);
    // Only a new set of keys matters; a re-signed URL is the same file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  return null;
}
