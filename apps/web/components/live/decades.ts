import { DECADE_MAX, DECADE_MIN_YEAR } from "@/lib/schemas/question";

// Shared by the phone picker (client) and the TV line (server), so it
// lives outside both: a server component can't read plain values from a
// "use client" module.

/** 1900s … the current decade. */
export const DECADES = Array.from(
  { length: (DECADE_MAX - DECADE_MIN_YEAR) / 10 + 1 },
  (_, index) => DECADE_MIN_YEAR + index * 10
);

export const CENTURIES = [...new Set(DECADES.map((d) => Math.floor(d / 100)))];

/** Each century in its own color, the same on the TV and the phones. */
export const CENTURY_STYLES = [
  {
    label: "text-amber-300",
    idle: "border-amber-400/40 text-amber-200",
    picked: "border-amber-300 bg-amber-300 text-black",
  },
  {
    label: "text-sky-300",
    idle: "border-sky-400/40 text-sky-200",
    picked: "border-sky-300 bg-sky-300 text-black",
  },
];

export function centuryStyle(decade: number) {
  const index = CENTURIES.indexOf(Math.floor(decade / 100));
  return CENTURY_STYLES[Math.max(index, 0) % CENTURY_STYLES.length];
}
