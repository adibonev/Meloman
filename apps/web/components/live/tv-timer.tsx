"use client";

import { useEffect, useRef, useState } from "react";
import { useServerClockOffset } from "@/lib/server-clock";
import { installBeepUnlock, playCountdownBeep } from "@/lib/countdown-beep";
import { getCountdownRemainingMs } from "./timer-countdown";

/** 3, 2 or 1 during the last three seconds; null otherwise. */
export function getCountdownDigit(remainingMs: number): number | null {
  if (remainingMs <= 0) return null;
  const seconds = Math.ceil(remainingMs / 1000);
  return seconds <= 3 ? seconds : null;
}

/**
 * TV time format: bare seconds under a minute ("45") — fewer, bigger
 * glyphs read better across a room — and m:ss above ("1:30").
 */
export function formatTvTime(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  if (totalSeconds < 60) return String(totalSeconds);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

const WARNING_MS = 10_000;

/**
 * The TV presentation's question timer: a huge number readable from the
 * back of the room, turning red in the last 10 seconds, and a full-screen
 * 3-2-1 with a beep on each digit (no sound at 0). Phones and the host
 * lobby keep the compact TimerCountdown.
 */
export function TvTimer({
  active,
  endedLabel,
  endsAtMs,
  label,
  serverNowMs,
}: {
  active: boolean;
  endedLabel: string;
  endsAtMs: number | null;
  label: string;
  serverNowMs: number;
}) {
  // Render offset until the server clock is measured (lib/server-clock).
  const [renderOffsetMs] = useState(() => serverNowMs - Date.now());
  const clockOffsetMs = useServerClockOffset(renderOffsetMs);
  const [nowMs, setNowMs] = useState(serverNowMs);

  useEffect(() => {
    installBeepUnlock();
  }, []);

  useEffect(() => {
    if (!active || endsAtMs === null) return;
    // 100 ms keeps each digit and its beep within a tenth of a second of
    // the real boundary.
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now() + clockOffsetMs);
    }, 100);
    return () => window.clearInterval(intervalId);
  }, [active, clockOffsetMs, endsAtMs]);

  const remainingMs = getCountdownRemainingMs(endsAtMs, nowMs, active);
  const digit = active && endsAtMs !== null ? getCountdownDigit(remainingMs) : null;

  // One beep per digit. The ref survives router.refresh() re-renders, so a
  // Pusher-driven refresh mid-countdown can't repeat a beep.
  const lastBeepedDigit = useRef<number | null>(null);
  useEffect(() => {
    if (digit === null || lastBeepedDigit.current === digit) return;
    lastBeepedDigit.current = digit;
    playCountdownBeep();
  }, [digit]);

  if (!active || endsAtMs === null) return null;

  const isEnded = remainingMs <= 0;
  const isWarning = !isEnded && remainingMs <= WARNING_MS;

  return (
    <>
      <div
        aria-live="polite"
        data-testid="tv-timer"
        className="flex flex-col items-center gap-1"
      >
        <span
          className={
            isEnded
              ? "font-heading text-5xl font-black uppercase tracking-widest text-destructive md:text-6xl"
              : "text-base uppercase tracking-widest text-muted-foreground md:text-lg"
          }
        >
          {isEnded ? endedLabel : label}
        </span>
        {!isEnded && (
          <span
            className={`font-heading text-[clamp(5rem,12vw,11rem)] font-black leading-none tabular-nums ${
              isWarning ? "text-destructive" : ""
            }`}
          >
            {formatTvTime(remainingMs)}
          </span>
        )}
      </div>

      {digit !== null && (
        <div
          aria-hidden
          data-testid="tv-countdown-digit"
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-background/50"
        >
          <span
            key={digit}
            className="animate-in fade-in zoom-in-50 font-heading text-[min(70vh,60vw)] font-black leading-none tabular-nums text-destructive drop-shadow-2xl duration-300"
          >
            {digit}
          </span>
        </div>
      )}
    </>
  );
}
