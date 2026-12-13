/**
 * The font-family list for emoji questions.
 *
 * "Apple Color Emoji" comes first: it only exists on Apple devices, where
 * it covers every emoji, so iPhones and Macs draw their own crisp emoji
 * instead of the web font. Safari cannot draw the Noto Color Emoji file
 * we self-host (next/font fetches the COLRv1 build, which Safari does not
 * support), so putting Noto first broke emoji on iPhones.
 *
 * Everywhere else (Windows TV, Android) the Apple font is missing and Noto
 * is used: Windows' own emoji font has no flags.
 */
export function emojiFontStack(notoFamily: string): string {
  return `"Apple Color Emoji", ${notoFamily}, "Segoe UI Emoji", sans-serif`;
}
