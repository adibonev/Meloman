"use client";

import { useEffect, useSyncExternalStore } from "react";
import { installBeepUnlock } from "@/lib/countdown-beep";

function hasUserActivation(): boolean {
  if (typeof navigator === "undefined") return true;
  // A browser without the API gets no button rather than a stuck one.
  if (!("userActivation" in navigator)) return true;
  return navigator.userActivation.hasBeenActive;
}

/**
 * Browsers block sound until the page gets a click or key press. The TV
 * screen may be opened on its own and driven from another device, so it
 * shows this button until it has had one.
 */
function subscribe(onChange: () => void) {
  window.addEventListener("pointerdown", onChange);
  window.addEventListener("keydown", onChange);
  return () => {
    window.removeEventListener("pointerdown", onChange);
    window.removeEventListener("keydown", onChange);
  };
}

export function SoundUnlock({ label, hint }: { label: string; hint: string }) {
  // Server render: assume unlocked, so nothing flashes before hydration.
  const unlocked = useSyncExternalStore(subscribe, hasUserActivation, () => true);
  // Lets the first click / key press on this page (e.g. SPACE to start the
  // quiz) also unlock the Web Audio countdown beep.
  useEffect(() => {
    installBeepUnlock();
  }, []);

  if (unlocked) return null;
  // The click itself is the activation; there is nothing else to do.
  return (
    <button
      type="button"
      title={hint}
      className="fixed bottom-16 left-4 z-40 rounded-full border border-border bg-background/90 px-4 py-2 text-sm font-medium backdrop-blur hover:bg-muted"
    >
      {label}
    </button>
  );
}
