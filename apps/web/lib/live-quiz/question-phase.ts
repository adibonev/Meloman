// Phases of one live question: read first, answer second.
//
//   listening → reading → active → reveal
//
// - listening: only when the question has an audio clip. The TV plays it;
//   the question text is not shown anywhere yet. When the clip ends, the
//   TV moves the session on to `reading` by itself.
// - reading: the question (and its picture / video) is shown on the TV and
//   the phones, but no options or answer field, and no timer runs, so
//   reading the question doesn't eat answer time.
// - active: the host's next press shows the options / answer field and
//   starts the timer. Answers are accepted only here.
//
// Replaying the clip later never sends the session back to `listening`.
//
// Each round picks this per round (rounds.question_first). With it off the
// `reading` step is skipped: a question opens straight in `active`, or,
// with an audio clip, in `listening` and then `active` when the clip ends.

import { questionMedia, type MediaRow } from "@/lib/live-quiz/question-media";

export type SessionStatus =
  | "lobby"
  // Rules slide before a round's first question (no question on screen).
  | "round_intro"
  | "listening"
  | "reading"
  | "active"
  | "reveal"
  | "between_rounds"
  | "paused"
  | "finished";

export type OpeningStatus = "listening" | "reading" | "active";

/** Where a question goes once its audio clip has played (or was skipped). */
export type AfterClipStatus = "reading" | "active";

/**
 * The status a question goes to when there is (no longer) a clip to wait
 * for: `reading` when its round shows the question first, else straight
 * `active` (answers and timer with the question).
 */
export function statusAfterClip(questionFirst: boolean): AfterClipStatus {
  return questionFirst ? "reading" : "active";
}

/**
 * The status a question opens in: `listening` when the TV plays an audio
 * clip for it (its own, or its block's shared one), else what its round
 * picked (see statusAfterClip).
 */
export function openingStatus(
  question: MediaRow,
  block: MediaRow | null = null,
  questionFirst = true
): OpeningStatus {
  return questionMedia(question, block)?.kind === "audio"
    ? "listening"
    : statusAfterClip(questionFirst);
}

/** Statuses the host may pause from (and return to on resume). */
export const PAUSABLE_STATUSES = [
  "listening",
  "reading",
  "active",
  "reveal",
] as const satisfies readonly SessionStatus[];

export type PausableStatus = (typeof PAUSABLE_STATUSES)[number];

export function isPausable(status: string | null): status is PausableStatus {
  return (PAUSABLE_STATUSES as readonly string[]).includes(status ?? "");
}

/** A question is on screen (TV and phones) in these statuses. */
export function isQuestionOnScreen(status: SessionStatus): boolean {
  return (
    status === "listening" ||
    status === "reading" ||
    status === "active" ||
    status === "reveal"
  );
}

/** The question text may be shown: not while its clip is still playing. */
export function isQuestionTextVisible(status: SessionStatus): boolean {
  return status !== "listening";
}

/**
 * The options / answer field may be shown (and sent to the phone): only
 * once the answers are open, and at the reveal.
 */
export function areAnswersVisible(status: SessionStatus): boolean {
  return status === "active" || status === "reveal";
}

/**
 * The TV's audio / video clip may play: from the moment the question opens
 * until the reveal.
 */
export function isClipPlayable(status: SessionStatus): boolean {
  return status === "listening" || status === "reading" || status === "active";
}
