// Next-question media preloading for the TV. A presigned URL changes on
// every render (new signature), so the browser cache can't be relied on:
// the file is fetched once into a Blob and played from an object URL.
// Keyed by the R2 key, which is stable.
//
// Needs the bucket's CORS policy to allow GET from the site's origin.

const MAX_ENTRIES = 4;
const pending = new Set<string>();
const ready = new Map<string, string>();

export function preloadMedia(key: string, signedUrl: string): void {
  if (typeof window === "undefined") return;
  if (ready.has(key) || pending.has(key)) return;
  pending.add(key);
  fetch(signedUrl)
    .then((response) => (response.ok ? response.blob() : null))
    .then((blob) => {
      if (!blob) return;
      ready.set(key, URL.createObjectURL(blob));
      // Keep memory bounded: drop the oldest (Map keeps insertion order).
      while (ready.size > MAX_ENTRIES) {
        const [oldKey, oldUrl] = ready.entries().next().value!;
        URL.revokeObjectURL(oldUrl);
        ready.delete(oldKey);
      }
    })
    .catch(() => {
      // Preloading is best effort; playback falls back to the signed URL.
    })
    .finally(() => pending.delete(key));
}

/** The preloaded copy if there is one, else the signed URL. */
export function mediaSrc(key: string, signedUrl: string): string {
  return ready.get(key) ?? signedUrl;
}
