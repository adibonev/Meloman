import "server-only";
import Pusher from "pusher";
import {
  quizChannelName,
  quizHostChannelName,
  teamPresenceChannelName,
} from "@/lib/pusher-channels";

// Server-side Pusher client. Used by Server Actions to broadcast game
// events to all subscribed clients. CLAUDE.md §5.2 spells out the channel
// naming convention; helpers below enforce it so callers don't free-form
// channel names.

export const PUSHER_TIMEOUT_MS = 5000;

let cached: Pusher | null = null;

function getClient(): Pusher {
  if (cached) return cached;

  const appId = process.env.PUSHER_APP_ID;
  const key = process.env.PUSHER_KEY;
  const secret = process.env.PUSHER_SECRET;
  const cluster = process.env.PUSHER_CLUSTER ?? "eu";
  if (!appId || !key || !secret) {
    throw new Error(
      "Pusher server credentials missing (PUSHER_APP_ID / PUSHER_KEY / PUSHER_SECRET)."
    );
  }

  cached = new Pusher({
    appId,
    key,
    secret,
    cluster,
    useTLS: true,
    // Without a timeout a stalled request to Pusher never settles, so the
    // host's Server Action never returns and every later action on that
    // TV (SPACE, auto-reveal) queues behind it until the page reloads.
    // Seen in the 10x5 load test. broadcast() logs the abort and the
    // phones catch up through their watchdog.
    timeout: PUSHER_TIMEOUT_MS,
  });
  return cached;
}

// Channel name builders — single source of truth.
export function quizChannel(joinCode: string): string {
  return quizChannelName(joinCode);
}
export function quizHostChannel(joinCode: string): string {
  return quizHostChannelName(joinCode);
}
export function teamPresenceChannel(teamId: string): string {
  return teamPresenceChannelName(teamId);
}

/**
 * Broadcast event names. Keep flat strings so the same constants can be
 * imported on the client without pulling in this server-only module.
 */
export const PUSHER_EVENTS = {
  questionStarted: "question-started",
  questionRevealed: "question-revealed",
  scoresUpdated: "scores-updated",
  sessionPaused: "session-paused",
  sessionResumed: "session-resumed",
  sessionFinished: "session-finished",
  // Host-only.
  answerCount: "answer-count",
} as const;

export type PusherEventName =
  (typeof PUSHER_EVENTS)[keyof typeof PUSHER_EVENTS];

export async function broadcast(
  channel: string,
  event: PusherEventName,
  data: unknown
): Promise<void> {
  try {
    await getClient().trigger(channel, event, data);
  } catch (err) {
    // DB writes are the source of truth. A failed websocket broadcast should
    // not turn a successful button click into a Next.js runtime overlay.
    console.error("Pusher broadcast failed:", { channel, event, err });
  }
}
