"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * When a question's audio / video clip plays on the TV:
 *
 * - It starts from 0 the first time the question is playable (it opens in
 *   `listening` or `reading`), and keeps playing when the answers open: the
 *   answer phase never restarts it.
 * - If the answer timer ends first, the clip is cut, unless the host
 *   started it by hand (`takenOverRef`).
 * - When the question stops being playable (pause, reveal), it is paused;
 *   after a pause it goes on from where it was.
 * - `onEnded` is called each time the clip plays to its end, also after a
 *   host replay; the caller decides what that means.
 *
 * Expected to be used under a per-question `key`, so a new question starts
 * with fresh state.
 */
export function useClipPlayback(
  mediaRef: RefObject<HTMLMediaElement | null>,
  {
    playable,
    active,
    endsAtMs,
    clockOffsetMs,
    startPlayback,
    takenOverRef,
    onEnded,
  }: {
    playable: boolean;
    active: boolean;
    endsAtMs: number | null;
    clockOffsetMs: number;
    startPlayback: (media: HTMLMediaElement) => void;
    takenOverRef: RefObject<boolean>;
    onEnded?: () => void;
  }
) {
  const startedRef = useRef(false);
  const pausedByUsRef = useRef(false);
  const onEndedRef = useRef(onEnded);

  useEffect(() => {
    onEndedRef.current = onEnded;
  }, [onEnded]);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    const handleEnded = () => onEndedRef.current?.();
    media.addEventListener("ended", handleEnded);
    return () => media.removeEventListener("ended", handleEnded);
  }, [mediaRef]);

  // Start once when the question opens; pause / go on with the status.
  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;

    if (!playable) {
      // Remember a clip we cut mid-play, so a resume goes on with it.
      if (!media.paused) pausedByUsRef.current = true;
      media.pause();
      return;
    }

    if (!startedRef.current) {
      startedRef.current = true;
      takenOverRef.current = false;
      media.currentTime = 0;
      startPlayback(media);
      return;
    }

    if (pausedByUsRef.current) {
      pausedByUsRef.current = false;
      if (!media.ended) startPlayback(media);
    }
  }, [mediaRef, playable, startPlayback, takenOverRef]);

  // The answer timer cuts a clip that is still playing when it ends.
  useEffect(() => {
    const media = mediaRef.current;
    if (!media || !active || endsAtMs === null) return;

    const remainingMs = endsAtMs - (Date.now() + clockOffsetMs);
    const cut = () => {
      if (!takenOverRef.current) media.pause();
    };
    if (remainingMs <= 0) {
      cut();
      return;
    }
    const cutoffId = window.setTimeout(cut, remainingMs);
    return () => window.clearTimeout(cutoffId);
  }, [active, clockOffsetMs, endsAtMs, mediaRef, takenOverRef]);

  // Leaving the page (or the question) stops the clip. A remount (React
  // StrictMode mounts twice in dev) starts it again from 0.
  useEffect(() => {
    const media = mediaRef.current;
    return () => {
      media?.pause();
      startedRef.current = false;
    };
  }, [mediaRef]);
}
