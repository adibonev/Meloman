"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";

export type MediaControlLabels = {
  replay: string;
  play: string;
  pause: string;
};

type ShortcutEvent = Pick<
  KeyboardEvent,
  "code" | "ctrlKey" | "metaKey" | "altKey" | "repeat" | "defaultPrevented"
> & { target: EventTarget | null };

/**
 * R replays the clip. Matched by physical key (`code`) so it also works
 * with a Bulgarian keyboard layout, where the key types "р". Ctrl/Cmd+R
 * stays the browser reload, and a handler that already took the key
 * (e.g. the guest video overlay on top) wins.
 */
export function isReplayShortcut(event: ShortcutEvent): boolean {
  return isPlainKey(event, "KeyR");
}

/**
 * SPACE plays / pauses a fullscreen video overlay (the guest-host video)
 * instead of moving the quiz on behind it. Same rules as R.
 */
export function isPlayPauseShortcut(event: ShortcutEvent): boolean {
  return isPlainKey(event, "Space");
}

function isPlainKey(event: ShortcutEvent, code: string): boolean {
  if (event.defaultPrevented || event.repeat) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.code !== code) return false;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["input", "textarea", "select"].includes(target.tagName.toLowerCase()))
  ) {
    return false;
  }
  return true;
}

/**
 * True when play() was cut short by a pause() or a new source before it
 * started: a normal race (the host pauses right after a replay, the reveal
 * pauses a clip still loading), not the browser blocking sound.
 */
export function isPlayInterrupted(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * Host playback controls for a question clip on the TV: replay from 0
 * (button or R) and pause/play, as many times as needed, in any state.
 * Purely local to this screen: phones never play the clip, and the
 * server-authoritative question timer is not touched.
 *
 * `takenOverRef` turns true once the host plays the clip by hand, so the
 * player's timer cutoff leaves a host-started replay running. The player
 * resets it when it auto-starts the clip again.
 *
 * `captureShortcut` registers R in the capture phase and marks the event
 * handled, so a fullscreen overlay takes R before the question clip
 * behind it does. With it, SPACE plays / pauses this media and stops
 * there, so it can't also advance the quiz behind the overlay.
 */
export function useHostMediaControls(
  mediaRef: RefObject<HTMLMediaElement | null>,
  startPlayback: (media: HTMLMediaElement) => void,
  { captureShortcut = false }: { captureShortcut?: boolean } = {}
) {
  const [playing, setPlaying] = useState(false);
  const takenOverRef = useRef(false);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    const sync = () => setPlaying(!media.paused && !media.ended);
    media.addEventListener("play", sync);
    media.addEventListener("pause", sync);
    media.addEventListener("ended", sync);
    return () => {
      media.removeEventListener("play", sync);
      media.removeEventListener("pause", sync);
      media.removeEventListener("ended", sync);
    };
  }, [mediaRef]);

  const replay = useCallback(() => {
    const media = mediaRef.current;
    if (!media) return;
    takenOverRef.current = true;
    media.currentTime = 0;
    startPlayback(media);
  }, [mediaRef, startPlayback]);

  const togglePlay = useCallback(() => {
    const media = mediaRef.current;
    if (!media) return;
    if (media.paused || media.ended) {
      takenOverRef.current = true;
      startPlayback(media);
    } else {
      media.pause();
    }
  }, [mediaRef, startPlayback]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (captureShortcut && isPlayPauseShortcut(event)) {
        event.preventDefault();
        // Capture phase on window: stopping here keeps the presentation
        // shell's SPACE (next step of the quiz) from seeing the press.
        event.stopPropagation();
        togglePlay();
        return;
      }
      if (!isReplayShortcut(event)) return;
      event.preventDefault();
      replay();
    }
    window.addEventListener("keydown", onKeyDown, captureShortcut);
    return () =>
      window.removeEventListener("keydown", onKeyDown, captureShortcut);
  }, [captureShortcut, replay, togglePlay]);

  return { playing, replay, togglePlay, takenOverRef };
}

// Drop focus after a click: a focused button would also fire on the
// SPACE / P the host presses next for the quiz flow.
function blurThen(action: () => void) {
  return (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur();
    action();
  };
}

/**
 * Small, faded buttons: the room sees the TV, so they stay out of the
 * way until the host points at them.
 */
export function HostMediaControls({
  labels,
  playing,
  onReplay,
  onTogglePlay,
  className = "",
}: {
  labels: MediaControlLabels;
  playing: boolean;
  onReplay: () => void;
  onTogglePlay?: () => void;
  className?: string;
}) {
  const button =
    "rounded-full border border-border bg-background/70 px-3 py-1 text-xs text-muted-foreground backdrop-blur transition-opacity hover:text-foreground";
  return (
    <div
      className={`flex items-center gap-2 opacity-50 transition-opacity hover:opacity-100 focus-within:opacity-100 ${className}`}
    >
      <button type="button" onClick={blurThen(onReplay)} className={button}>
        ↻ {labels.replay}
      </button>
      {onTogglePlay && (
        <button
          type="button"
          onClick={blurThen(onTogglePlay)}
          className={button}
        >
          {playing ? `⏸ ${labels.pause}` : `▶ ${labels.play}`}
        </button>
      )}
    </div>
  );
}
