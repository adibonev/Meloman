"use client";

import { CENTURIES, CENTURY_STYLES, DECADES } from "@/components/live/decades";

// One row per century ("19.." with 00–90, "20.." with 00–20), each in its
// own color, so a phone fits all decades as two rows of big buttons.

export function DecadeTimeline({
  value,
  onChange,
  disabled,
  centuryLabel,
}: {
  value: number | null;
  onChange: (decade: number) => void;
  disabled: boolean;
  centuryLabel: (century: number) => string;
}) {
  return (
    <div className="space-y-2">
      {CENTURIES.map((century, centuryIndex) => {
        const style = CENTURY_STYLES[centuryIndex % CENTURY_STYLES.length];
        return (
          <div key={century} className="flex items-center gap-1.5">
            <span
              className={`w-9 shrink-0 font-heading text-sm font-black tabular-nums ${style.label}`}
            >
              {centuryLabel(century)}
            </span>
            <div className="grid flex-1 grid-cols-10 gap-1">
              {DECADES.filter((d) => Math.floor(d / 100) === century).map(
                (decade) => {
                  const picked = value === decade;
                  return (
                    <button
                      key={decade}
                      type="button"
                      aria-pressed={picked}
                      aria-label={`${decade}s`}
                      disabled={disabled}
                      onClick={() => onChange(decade)}
                      className={`h-11 rounded-md border text-sm font-semibold tabular-nums transition-colors disabled:opacity-50 ${
                        picked ? style.picked : style.idle
                      }`}
                    >
                      {String(decade % 100).padStart(2, "0")}
                    </button>
                  );
                }
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
