"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

// Real browser fullscreen (Fullscreen API) for the TV presentation. The
// whole document goes fullscreen, not one element, so overlays rendered
// as siblings (leaderboard, guest video, pause banner) stay visible.

// When the browser leaves fullscreen because the host pressed Escape, some
// browsers still deliver that Escape keydown to the page. The shell uses
// this timestamp so the same key press doesn't also navigate away.
let lastFullscreenExitAt = 0;
const ESCAPE_GRACE_MS = 500;

export function exitedFullscreenRecently(now = Date.now()): boolean {
  return now - lastFullscreenExitAt < ESCAPE_GRACE_MS;
}

function subscribe(onChange: () => void) {
  function handle() {
    if (!document.fullscreenElement) lastFullscreenExitAt = Date.now();
    onChange();
  }
  document.addEventListener("fullscreenchange", handle);
  return () => document.removeEventListener("fullscreenchange", handle);
}

function noopSubscribe() {
  return () => {};
}

function getIsFullscreen() {
  return document.fullscreenElement != null;
}

export function useFullscreen() {
  // Server render (and first client render): not fullscreen, so hydration
  // matches; the store then reports the real value.
  const isFullscreen = useSyncExternalStore(
    subscribe,
    getIsFullscreen,
    () => false
  );
  // Unsupported browsers (e.g. iPhone Safari) get no button at all.
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => document.fullscreenEnabled === true,
    () => false
  );

  const toggle = useCallback(() => {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      // Needs a user gesture (click or key press); both callers have one.
      void document.documentElement
        .requestFullscreen({ navigationUI: "hide" })
        .catch(() => {});
    }
  }, []);

  // Leaving the presentation (✕ / Escape → host lobby) is a client-side
  // navigation in the same document, so fullscreen would otherwise stick
  // to the lobby page.
  useEffect(() => {
    return () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  return { isFullscreen, supported, toggle };
}

const IDLE_MS = 2500;

// True while the mouse has moved recently. Used to fade the fullscreen
// button (and hide the cursor) so it doesn't sit on the TV picture.
export function usePointerIdle(enabled: boolean): boolean {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    function wake() {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    }
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      setIdle(false);
    };
  }, [enabled]);

  return enabled && idle;
}
