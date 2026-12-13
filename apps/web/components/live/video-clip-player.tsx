"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useServerClockOffset } from "@/lib/server-clock";
import {
  HostMediaControls,
  isPlayInterrupted,
  useHostMediaControls,
  type MediaControlLabels,
} from "@/components/live/host-media-controls";
import { useClipPlayback } from "@/components/live/use-clip-playback";

// Plays a question's video on the TV, like AudioClipPlayer: from the start
// when the question opens (with the question text, before the answers),
// on through the answer phase, cut when the timer ends, paused (last frame
// kept) at reveal. The source is set once per question, so a
// re-render with a re-signed URL doesn't restart it.
//
// If the browser blocks sound, the clip plays muted so the room still sees
// it, with a button to turn the sound on.
//
// With `controls`, the host can replay (button or R) and pause/play the
// clip any number of times, also after the timer or at reveal. A replay
// the host starts is not cut by the timer and never touches it.
export function VideoClipPlayer({
  playable,
  active,
  controls,
  endsAtMs,
  onEnded,
  questionId,
  serverNowMs,
  src,
  unmuteLabel,
}: {
  playable: boolean;
  active: boolean;
  onEnded?: () => void;
  controls?: MediaControlLabels;
  endsAtMs: number | null;
  questionId: string;
  serverNowMs: number;
  src: string;
  unmuteLabel: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const srcRef = useRef(src);
  // Render offset until the server clock is measured (lib/server-clock).
  const [renderOffsetMs] = useState(() => serverNowMs - Date.now());
  const clockOffsetMs = useServerClockOffset(renderOffsetMs);
  const [mutedByBrowser, setMutedByBrowser] = useState(false);
  const mutedByBrowserRef = useRef(false);

  // A host replay is a click / key press, so the browser now allows sound:
  // drop the "turn sound on" button once a play with sound succeeds.
  const startPlayback = useCallback((video: HTMLMediaElement) => {
    const setMuted = (muted: boolean) => {
      if (mutedByBrowserRef.current === muted) return;
      mutedByBrowserRef.current = muted;
      setMutedByBrowser(muted);
    };
    video.muted = false;
    video
      .play()
      .then(() => setMuted(false))
      .catch((error: unknown) => {
        if (isPlayInterrupted(error)) return;
        video.muted = true;
        setMuted(true);
        video.play().catch(() => {});
      });
  }, []);
  const { playing, replay, togglePlay, takenOverRef } = useHostMediaControls(
    videoRef,
    startPlayback
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.src = srcRef.current;
    video.load();
  }, [questionId]);

  useClipPlayback(videoRef, {
    playable,
    active,
    endsAtMs,
    clockOffsetMs,
    startPlayback,
    takenOverRef,
    onEnded,
  });

  function unmute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    mutedByBrowserRef.current = false;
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
      {controls && (
        <HostMediaControls
          labels={controls}
          playing={playing}
          onReplay={replay}
          onTogglePlay={togglePlay}
          className="mt-2 justify-end"
        />
      )}
    </div>
  );
}
