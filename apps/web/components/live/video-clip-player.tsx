"use client";

import { useEffect, useRef, useState } from "react";

// Plays a question's video during the answer window, like AudioClipPlayer:
// from the start when the question opens, cut when the timer ends, paused
// (last frame kept) at reveal. The source is set once per question, so a
// re-render with a re-signed URL doesn't restart it.
//
// If the browser blocks sound, the clip plays muted so the room still sees
// it, with a button to turn the sound on.
export function VideoClipPlayer({
  active,
  endsAtMs,
  questionId,
  serverNowMs,
  src,
  unmuteLabel,
}: {
  active: boolean;
  endsAtMs: number | null;
  questionId: string;
  serverNowMs: number;
  src: string;
  unmuteLabel: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const srcRef = useRef(src);
  const [clockOffsetMs] = useState(() => serverNowMs - Date.now());
  const [mutedByBrowser, setMutedByBrowser] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.src = srcRef.current;
    video.load();
  }, [questionId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!active || endsAtMs === null) {
      video.pause();
      return;
    }
    const remainingMs = endsAtMs - (Date.now() + clockOffsetMs);
    if (remainingMs <= 0) {
      video.pause();
      return;
    }

    video.currentTime = 0;
    video.muted = false;
    video.play().catch(() => {
      video.muted = true;
      setMutedByBrowser(true);
      video.play().catch(() => {});
    });

    const cutoffId = window.setTimeout(() => video.pause(), remainingMs);
    return () => {
      window.clearTimeout(cutoffId);
      video.pause();
    };
  }, [active, clockOffsetMs, endsAtMs, questionId]);

  function unmute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setMutedByBrowser(false);
  }

  return (
    <div className="relative w-full max-w-4xl">
      <video
        ref={videoRef}
        preload="auto"
        playsInline
        className="max-h-[55vh] w-full rounded-md bg-black object-contain"
      />
      {mutedByBrowser && (
        <button
          type="button"
          onClick={unmute}
          className="absolute bottom-3 left-3 rounded-full bg-background/90 px-4 py-2 text-sm font-medium"
        >
          {unmuteLabel}
        </button>
      )}
    </div>
  );
}
