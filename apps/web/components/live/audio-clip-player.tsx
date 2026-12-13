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

// Plays a quiz audio clip on the TV while its question is on screen.
//
// Timing (see use-clip-playback.ts):
//   1. The clip starts when the question opens (`listening`), before the
//      question text is shown. When it ends, `onEnded` lets the host's TV
//      show the question. Opening the answers doesn't restart it.
//   2. The answer timer is the source of truth: if it ends before the clip
//      finishes, playback is cut.
//   3. Pause / reveal / lobby / finished stop playback.
//
// IMPORTANT: the parent server component re-generates a fresh R2 signed URL
// on every render. Pusher events (e.g. a player joining) trigger
// router.refresh() and the page re-renders mid-clip. Binding `<audio src>`
// directly to the prop would re-load the source and restart playback every
// time. We solve that by setting `src` imperatively, keyed only on the
// question id. The component is also expected to be mounted with
// key={questionId} by the parent.
//
// With `controls`, the host can replay (button or R) and pause/play the
// clip any number of times, also after the timer or at reveal. A replay
// the host starts is not cut by the timer, never touches it, and never
// hides the question again.
export function AudioClipPlayer({
  playable,
  active,
  controls,
  endsAtMs,
  onEnded,
  questionId,
  serverNowMs,
  signedUrl,
}: {
  // The question is on screen and its clip may play (listening, reading,
  // active).
  playable: boolean;
  // The answers are open and the timer runs.
  active: boolean;
  controls?: MediaControlLabels;
  endsAtMs: number | null;
  onEnded?: () => void;
  questionId: string;
  serverNowMs: number;
  signedUrl: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const signedUrlRef = useRef(signedUrl);
  // Render offset until the server clock is measured (lib/server-clock).
  const [renderOffsetMs] = useState(() => serverNowMs - Date.now());
  const clockOffsetMs = useServerClockOffset(renderOffsetMs);
  const [hasError, setHasError] = useState(false);

  const startPlayback = useCallback((audio: HTMLMediaElement) => {
    // Autoplay blocked or transient failure: the visible native controls
    // let the host recover; we don't crash the presentation. Caller is
    // expected to give us a fresh `key` per question, so this error state
    // resets cleanly on the next question.
    audio.play()?.catch((error: unknown) => {
      if (!isPlayInterrupted(error)) setHasError(true);
    });
  }, []);
  const { playing, replay, togglePlay, takenOverRef } = useHostMediaControls(
    audioRef,
    startPlayback
  );

  // Sync the latest signed URL into the ref without depending on it for
  // rendering. The source effect below reads it only when questionId flips.
  useEffect(() => {
    signedUrlRef.current = signedUrl;
  }, [signedUrl]);

  // Set the audio source once per question. Subsequent prop refreshes that
  // only change the URL signature (not the underlying file) are ignored.
  // Declared before useClipPlayback so the source is set before it plays.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = signedUrlRef.current;
    audio.load();
  }, [questionId]);

  useClipPlayback(audioRef, {
    playable,
    active,
    endsAtMs,
    clockOffsetMs,
    startPlayback,
    takenOverRef,
    onEnded,
  });

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Hidden audio element handles playback; the visible UI is the vinyl */}
      {/* animation in the parent component. We expose `controls` as a fallback */}
      {/* the host can use if autoplay is blocked. */}
      <audio
        ref={audioRef}
        preload="auto"
        controls={hasError}
        className={hasError ? "w-full max-w-md" : "sr-only"}
      />
      {controls && (
        <HostMediaControls
          labels={controls}
          playing={playing}
          onReplay={replay}
          onTogglePlay={togglePlay}
        />
      )}
    </div>
  );
}
