// A short fingerprint of what a live screen is showing: the session
// status, the current question and its deadline. The player page renders
// it, and the phone compares it with the server's from time to time
// (`useLiveSync`): when they differ, the phone missed an update and
// refreshes. Pure, so the server page and the browser build the same
// string from a Date (page) or an ISO string (API JSON).
export function liveStamp(state: {
  status: string;
  currentQuestionId: string | null;
  questionEndsAt: Date | string | number | null;
}): string {
  const endsAtMs =
    state.questionEndsAt === null ? null : new Date(state.questionEndsAt).valueOf();
  return [
    state.status,
    state.currentQuestionId ?? "-",
    endsAtMs === null || Number.isNaN(endsAtMs) ? "-" : String(endsAtMs),
  ].join("|");
}
