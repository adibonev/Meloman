// When the server still takes a team's answer.
//
// The deadline (`questionEndsAt`) is what every screen counts down to.
// An answer the captain sent just before the countdown hit zero can still
// be on its way over venue wifi when the deadline passes, so the server
// keeps the question open a little longer. The TV waits the same grace
// before it reveals the answer, so nothing sent in time is lost to the
// reveal either.
export const ANSWER_GRACE_MS = 2000;

export function isAnswerWindowOpen(endsAtMs: number, nowMs: number): boolean {
  return nowMs <= endsAtMs + ANSWER_GRACE_MS;
}

// Delay before the host screen reveals the answer on its own: the deadline
// plus the grace above, measured on the server's clock.
export function autoRevealDelayMs(endsAtMs: number, serverNowMs: number): number {
  return Math.max(0, endsAtMs + ANSWER_GRACE_MS - serverNowMs);
}
