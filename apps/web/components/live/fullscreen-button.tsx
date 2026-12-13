"use client";

import { Maximize, Minimize } from "lucide-react";
import { usePointerIdle } from "./use-fullscreen";

/**
 * Fullscreen toggle for the TV presentation. Outside fullscreen it is a
 * labelled pill the host can't miss; inside fullscreen it shrinks to an
 * icon and fades out (with the cursor) after a few idle seconds, so the
 * room sees only the quiz. Moving the mouse brings it back.
 */
export function FullscreenButton({
  isFullscreen,
  onToggle,
  enterLabel,
  exitLabel,
}: {
  isFullscreen: boolean;
  onToggle: () => void;
  enterLabel: string;
  exitLabel: string;
}) {
  const idle = usePointerIdle(isFullscreen);
  const label = isFullscreen ? exitLabel : enterLabel;

  return (
    <>
      {idle && (
        // Hides the cursor too while nothing moves on the TV.
        <style>{"html{cursor:none}"}</style>
      )}
      <button
        type="button"
        onClick={onToggle}
        aria-label={label}
        aria-pressed={isFullscreen}
        title={`${label} (F)`}
        data-idle={idle || undefined}
        className={
          isFullscreen
            ? "fixed bottom-16 right-4 z-40 flex size-10 items-center justify-center rounded-full border border-border bg-background/70 backdrop-blur transition-opacity duration-500 hover:bg-muted data-idle:pointer-events-none data-idle:opacity-0"
            : "fixed bottom-16 right-4 z-40 flex items-center gap-2 rounded-full bg-primary px-5 py-3 font-heading text-base font-bold uppercase tracking-wider text-primary-foreground shadow-lg transition-transform hover:scale-105"
        }
      >
        {isFullscreen ? (
          <Minimize aria-hidden className="size-5" />
        ) : (
          <>
            <Maximize aria-hidden className="size-5" />
            {label}
            <kbd className="rounded bg-primary-foreground/20 px-1.5 text-xs">
              F
            </kbd>
          </>
        )}
      </button>
    </>
  );
}
