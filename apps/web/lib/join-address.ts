/**
 * The join address as a player would type it into a phone browser, e.g.
 * "meloman-web.vercel.app/play". Shown under the TV QR code for players
 * whose camera can't scan it.
 *
 * Built from the request origin (never hard-coded), so dev, preview and
 * production each show their own host. The protocol is dropped because
 * phone browsers add it themselves and it's noise when read off a TV.
 * `/play` is the code-entry hub; the default locale (bg) has no prefix.
 */
export function getTypedJoinAddress(origin: string): string {
  const url = new URL(origin);
  return `${url.host}/play`;
}
