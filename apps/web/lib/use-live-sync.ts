"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  PUSHER_EVENTS,
  getPusherClient,
  quizChannelName,
} from "@/lib/pusher-client";
import { liveStamp } from "@/lib/live-quiz/live-stamp";

// How often to re-fetch server state while the websocket is down. The DB
// is the source of truth (CLAUDE.md §5.4), so a host TV / player phone
// still advances on a Pusher outage or flaky venue wifi — just with a
// few seconds of lag instead of instantly.
const FALLBACK_POLL_MS = 5000;

// A phone that was in another app for longer than this may come back with
// a socket that looks connected but no longer receives anything (mobile
// browsers drop it while the page is frozen, and Pusher only notices after
// up to 2.5 minutes). Reconnect instead of trusting it.
const RECONNECT_AFTER_HIDDEN_MS = 5000;

// With a stamp (player screens): how often to ask the server cheaply
// whether this screen is still current, and how soon after coming back to
// check again in case the first refresh failed while the network woke up.
const WATCHDOG_MS = 15_000;
const RETURN_RECHECK_MS = 3000;

const LIVE_EVENTS = [
  PUSHER_EVENTS.scoresUpdated,
  PUSHER_EVENTS.questionStarted,
  PUSHER_EVENTS.questionRevealed,
  PUSHER_EVENTS.sessionPaused,
  PUSHER_EVENTS.sessionResumed,
  PUSHER_EVENTS.sessionFinished,
] as const;

/**
 * Keeps a live-quiz screen in sync with the server. Primary path is the
 * Pusher subscription (instant `router.refresh()` on game events). On top
 * of that it adds the resilience CLAUDE.md §5.4 calls for:
 *
 *  - **Fallback polling**: while the connection is anything other than
 *    `connected` (Pusher down, network drop), poll the server so the
 *    screen still moves; stop and catch up once the socket is back.
 *  - **Tab/network recovery**: a host who reopened the laptop or a phone
 *    that woke from sleep resyncs on visibility without a manual reload.
 *
 *  - **Coming back from another app**: refresh at once, reconnect the
 *    socket if the page was away for a while, and (with `stamp`) check
 *    again shortly after, since the first refresh can fail while the
 *    phone's network wakes up.
 *  - **Watchdog** (with `stamp`): every few seconds compare the screen's
 *    stamp with the server's and refresh if they differ, so a missed
 *    Pusher event can't leave a phone on an old question.
 *
 * Shared by the host and player views so both behave identically.
 */
export function useLiveSync(code: string, stamp?: string): void {
  const router = useRouter();
  const stampRef = useRef(stamp);
  const hasStamp = stamp !== undefined;

  useEffect(() => {
    stampRef.current = stamp;
  }, [stamp]);

  useEffect(() => {
    const pusher = getPusherClient();
    const channelName = quizChannelName(code);
    const channel = pusher.subscribe(channelName);
    const refresh = () => router.refresh();

    for (const event of LIVE_EVENTS) channel.bind(event, refresh);

    let pollTimer: ReturnType<typeof setInterval> | null = null;
    // True once we've actually lost the socket, so reconnecting triggers a
    // single catch-up refresh — but a normal first connect right after
    // page load does not (the page just rendered fresh data).
    let wasDisconnected = false;

    function startPolling() {
      if (pollTimer) return;
      pollTimer = setInterval(refresh, FALLBACK_POLL_MS);
    }
    function stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function onStateChange(states: { current: string }) {
      if (states.current === "connected") {
        stopPolling();
        if (wasDisconnected) {
          wasDisconnected = false;
          refresh();
        }
      } else {
        wasDisconnected = true;
        startPolling();
      }
    }
    pusher.connection.bind("state_change", onStateChange);

    // If the socket isn't up yet on mount (slow connect, immediate
    // outage), start polling now rather than waiting for the first
    // state_change.
    if (pusher.connection.state !== "connected") {
      wasDisconnected = true;
      startPolling();
    }

    // Watchdog: one cheap read of the session row instead of a full page
    // render. Skipped while hidden; errors wait for the next round.
    async function checkStamp() {
      if (!hasStamp) return;
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(code)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const body = (await res.json()) as {
          session?: {
            status: string;
            currentQuestionId: string | null;
            questionEndsAt: string | null;
          };
        };
        if (body.session && liveStamp(body.session) !== stampRef.current) {
          refresh();
        }
      } catch {
        // Offline for a moment.
      }
    }
    const watchdogTimer = hasStamp ? setInterval(checkStamp, WATCHDOG_MS) : null;
    let recheckTimer: ReturnType<typeof setTimeout> | null = null;

    let hiddenAtMs: number | null =
      document.visibilityState === "hidden" ? Date.now() : null;

    function onReturn(awayMs: number) {
      refresh();
      if (awayMs >= RECONNECT_AFTER_HIDDEN_MS) {
        // The state_change handler above refreshes again once connected.
        pusher.disconnect();
        pusher.connect();
      }
      if (recheckTimer) clearTimeout(recheckTimer);
      recheckTimer = setTimeout(checkStamp, RETURN_RECHECK_MS);
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        hiddenAtMs = Date.now();
        return;
      }
      const awayMs = hiddenAtMs === null ? 0 : Date.now() - hiddenAtMs;
      hiddenAtMs = null;
      onReturn(awayMs);
    }
    // Restored from the back/forward cache: the page is as it was when
    // left, however long ago, so treat it as a long absence.
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) onReturn(Number.POSITIVE_INFINITY);
    }
    // Network back after a drop (venue wifi, lift, airplane mode).
    function onOnline() {
      onReturn(Number.POSITIVE_INFINITY);
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);

    return () => {
      for (const event of LIVE_EVENTS) channel.unbind(event, refresh);
      pusher.connection.unbind("state_change", onStateChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
      if (watchdogTimer) clearInterval(watchdogTimer);
      if (recheckTimer) clearTimeout(recheckTimer);
      stopPolling();
      pusher.unsubscribe(channelName);
    };
    // `stamp` changes on every update; the effect reads it through the
    // ref, so only whether there is one at all matters here.
  }, [code, router, hasStamp]);
}
