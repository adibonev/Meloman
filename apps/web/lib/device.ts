// Stable per-device identifier used as the anti-cheat key on team_members
// (UNIQUE(team_id, device_fingerprint)). Generated lazily and persisted in
// localStorage — survives page reloads and team switches within a single
// browser, but resets if the user clears storage or switches device.
//
// We deliberately do NOT use FingerprintJS here: the live-quiz attack model
// is "the same phone joins two teams to inflate score", which a localStorage
// UUID handles fine. A real cross-browser fingerprint would only matter if
// we tried to ban specific players — out of scope for an in-bar quiz.

const KEY = "meloman:device-fp";

/**
 * Random v4 UUID. `crypto.randomUUID` exists only in secure contexts
 * (HTTPS or localhost), so a phone testing the dev server over
 * http://192.168.x.x has none and team creation silently failed.
 * `crypto.getRandomValues` works on plain http too.
 */
export function randomDeviceId(): string {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    ""
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getDeviceFingerprint(): string {
  // SSR-safety: callers should only invoke from "use client" components.
  // Throwing here surfaces accidental server-side usage early.
  if (typeof window === "undefined") {
    throw new Error("getDeviceFingerprint() requires the browser.");
  }
  let value = window.localStorage.getItem(KEY);
  if (!value) {
    value = randomDeviceId();
    window.localStorage.setItem(KEY, value);
  }
  return value;
}
