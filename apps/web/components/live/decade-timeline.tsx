"use client";

import { useEffect, useRef } from "react";
import { centuryStyle, DECADES } from "@/components/live/decades";

// A horizontal, swipeable strip of decades (1900, 1910, … now) that snaps
// one decade into the middle. Swiping picks the decade that settles in the
// middle; tapping a decade picks it and slides it there. Nothing is picked
// until the captain swipes or taps, so a team can't send the decade the
// strip happened to open on.

/** Width of one decade cell in px; also the scroll step between decades. */
export const DECADE_CELL_PX = 84;
/** Decade the strip opens on (centered, not picked). */
const START_DECADE = 1980;
/** Scroll must rest this long before the centered decade counts as picked. */
const SETTLE_MS = 120;

/** Index of the decade centered at this scroll offset (clamped). */
export function decadeIndexAt(scrollLeft: number): number {
  const index = Math.round(scrollLeft / DECADE_CELL_PX);
  return Math.min(DECADES.length - 1, Math.max(0, index));
}

function scrollToDecade(
  strip: HTMLDivElement | null,
  decade: number,
  smooth: boolean,
  target: { current: number | null },
) {
  const index = DECADES.indexOf(decade);
  if (!strip || index < 0) return;
  const left = index * DECADE_CELL_PX;
  if (Math.abs(strip.scrollLeft - left) < 1) return;
  target.current = decade;
  // jsdom has no scrollTo; setting scrollLeft works everywhere.
  if (typeof strip.scrollTo === "function") {
    strip.scrollTo({ left, behavior: smooth ? "smooth" : "auto" });
  } else {
    strip.scrollLeft = left;
  }
}

export function DecadeTimeline({
  value,
  onChange,
  disabled,
  decadeLabel,
  previousLabel,
  nextLabel,
}: {
  value: number | null;
  onChange: (decade: number) => void;
  disabled: boolean;
  /** Accessible name of one decade, e.g. "1970-те". */
  decadeLabel: (decade: number) => string;
  previousLabel: string;
  nextLabel: string;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Decade of the scroll we started ourselves (opening position, following
  // a typed year, a tap): when the strip settles there it is not the
  // captain's pick. A decade, not a yes/no flag: if the browser fires no
  // scroll event for our scroll, a stale flag would swallow the captain's
  // next swipe; a stale decade only matches a swipe that ends on it.
  const ownTarget = useRef<number | null>(null);
  // The settle timer outlives the render that started it, so it reads the
  // latest value and callback from refs instead of a stale closure.
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  useEffect(() => {
    onChangeRef.current = onChange;
    valueRef.current = value;
  });

  // Open on START_DECADE (or the picked one) without animating; afterwards
  // follow the picked decade (a typed year picks its decade) with a slide.
  const opened = useRef(false);
  useEffect(() => {
    const smooth = opened.current;
    opened.current = true;
    if (value === null && smooth) return;
    scrollToDecade(
      stripRef.current,
      value ?? START_DECADE,
      smooth,
      ownTarget,
    );
  }, [value]);

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  function handleScroll() {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const strip = stripRef.current;
      if (!strip) return;
      const decade = DECADES[decadeIndexAt(strip.scrollLeft)];
      const ours = ownTarget.current === decade;
      ownTarget.current = null;
      if (ours || disabled) return;
      if (decade !== valueRef.current) onChangeRef.current(decade);
    }, SETTLE_MS);
  }

  // The captain's own touch, wheel or drag always counts as picking, even if
  // it interrupts one of our animations.
  function userTookOver() {
    ownTarget.current = null;
  }

  function pick(decade: number) {
    if (disabled) return;
    onChange(decade);
    scrollToDecade(stripRef.current, decade, true, ownTarget);
  }

  function step(delta: number) {
    const strip = stripRef.current;
    const current =
      value ?? DECADES[decadeIndexAt(strip?.scrollLeft ?? 0)] ?? START_DECADE;
    const index = Math.min(
      DECADES.length - 1,
      Math.max(0, DECADES.indexOf(current) + delta),
    );
    pick(DECADES[index]);
  }

  return (
    <div>
      {/* Only the strip is relative, so the marker stops above the arrows. */}
      <div className="relative">
        {/* Marker of the middle slot: the decade under it is the one picked. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-1/2 z-10 -translate-x-1/2 rounded-xl border-2 border-primary/70"
          style={{ width: DECADE_CELL_PX - 8 }}
        />
        <div
          ref={stripRef}
          data-testid="decade-strip"
          onScroll={handleScroll}
          onTouchStart={userTookOver}
          onPointerDown={userTookOver}
          onWheel={userTookOver}
          className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{
            // Half a strip of padding on each side, so the first and the last
            // decade can still reach the middle slot.
            paddingInline: `calc(50% - ${DECADE_CELL_PX / 2}px)`,
            // Without this the snap points ignore the padding above.
            scrollPaddingInline: `calc(50% - ${DECADE_CELL_PX / 2}px)`,
          }}
        >
          {DECADES.map((decade) => {
            const picked = value === decade;
            const style = centuryStyle(decade);
            return (
              <button
                key={decade}
                type="button"
                aria-pressed={picked}
                aria-label={decadeLabel(decade)}
                disabled={disabled}
                onClick={() => pick(decade)}
                className="shrink-0 snap-center px-1"
                style={{ width: DECADE_CELL_PX }}
              >
                <span
                  className={`flex h-14 items-center justify-center rounded-lg border font-heading text-xl font-black tabular-nums transition-[background-color,color,transform] duration-150 ${
                    picked ? `${style.picked} scale-105` : style.idle
                  } ${disabled ? "opacity-50" : ""}`}
                >
                  {decade}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-1 flex justify-between">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={disabled}
          aria-label={previousLabel}
          className="h-9 w-12 rounded-md text-xl text-muted-foreground disabled:opacity-40"
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={disabled}
          aria-label={nextLabel}
          className="h-9 w-12 rounded-md text-xl text-muted-foreground disabled:opacity-40"
        >
          ›
        </button>
      </div>
    </div>
  );
}
