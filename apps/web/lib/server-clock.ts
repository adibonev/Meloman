"use client";

import { useEffect, useSyncExternalStore } from "react";

// The server's clock as seen from this browser, shared by every countdown
// on the page.
//
// Before: each countdown took `serverNow` from the page render and
// compared it with `Date.now()` when it mounted. Everything between the
// two (the rest of the server render, the download, React rendering)
// counted as clock difference, so a slow page counted down late, often by
// seconds: the TV could still show time while the server had already
// closed the question. Now the browser asks `/api/time` a few times and
// keeps the sample with the shortest round-trip, NTP style: the error is
// at most half that round-trip, usually tens of milliseconds.

export type ClockSample = { offsetMs: number; rttMs: number };

// Samples slower than this say little about the clock; ignore them.
const MAX_USEFUL_RTT_MS = 3000;
const SAMPLES_PER_SYNC = 3;
// A page open for a long time re-measures now and then (and whenever it
// comes back into view), in case the device clock was adjusted.
const RESYNC_AFTER_MS = 60_000;

/** One measurement: server time against the midpoint of the request. */
export function clockSample(
  sentAtMs: number,
  serverNowMs: number,
  receivedAtMs: number
): ClockSample {
  return {
    offsetMs: serverNowMs - (sentAtMs + receivedAtMs) / 2,
    rttMs: receivedAtMs - sentAtMs,
  };
}

/** The sample with the shortest round-trip, or null if none is useful. */
export function pickBestSample(samples: ClockSample[]): ClockSample | null {
  let best: ClockSample | null = null;
  for (const sample of samples) {
    if (sample.rttMs < 0 || sample.rttMs > MAX_USEFUL_RTT_MS) continue;
    if (!best || sample.rttMs < best.rttMs) best = sample;
  }
  return best;
}

let offsetMs: number | null = null;
let lastSyncAtMs = 0;
let syncing: Promise<void> | null = null;
const listeners = new Set<() => void>();

async function takeSample(): Promise<ClockSample | null> {
  const sentAtMs = Date.now();
  try {
    const res = await fetch("/api/time", { cache: "no-store" });
    const receivedAtMs = Date.now();
    if (!res.ok) return null;
    const body: unknown = await res.json();
    const now = (body as { now?: unknown } | null)?.now;
    if (typeof now !== "number") return null;
    return clockSample(sentAtMs, now, receivedAtMs);
  } catch {
    // Offline for a moment: keep the last offset, try again later.
    return null;
  }
}

/** Measure the server clock again. Concurrent calls share one run. */
export function syncServerClock(): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    const samples: ClockSample[] = [];
    for (let i = 0; i < SAMPLES_PER_SYNC; i++) {
      const sample = await takeSample();
      if (sample) samples.push(sample);
    }
    const best = pickBestSample(samples);
    if (best) {
      offsetMs = best.offsetMs;
      lastSyncAtMs = Date.now();
      for (const listener of listeners) listener();
    }
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Milliseconds to add to `Date.now()` to get the server's time. Until the
 * first measurement is in, `fallbackOffsetMs` (from the page render) is
 * used, so the countdown shows at once and corrects itself a moment later.
 */
export function useServerClockOffset(fallbackOffsetMs: number): number {
  const measured = useSyncExternalStore(
    subscribe,
    () => offsetMs,
    () => null
  );

  useEffect(() => {
    if (offsetMs === null || Date.now() - lastSyncAtMs > RESYNC_AFTER_MS) {
      void syncServerClock();
    }
    function onVisible() {
      if (document.visibilityState === "visible") void syncServerClock();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return measured ?? fallbackOffsetMs;
}
