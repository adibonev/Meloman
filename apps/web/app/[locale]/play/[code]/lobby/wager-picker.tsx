"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { WAGER_BUTTON_LIMIT } from "@/lib/live-quiz/wager";

// The captain's stake on a betting question: one button per stake 0..cap
// (cap = the question's max, but no more than the team's points), so it is
// a tap instead of typing. `value` stays "" until a stake is picked, and
// the answer can't be sent before that.

export function WagerPicker({
  cap,
  maxWager,
  teamScore,
  value,
  onChange,
  disabled,
  showMissing,
}: {
  cap: number;
  maxWager: number;
  teamScore: number;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  /** Show "pick a stake first" (the captain can still answer). */
  showMissing: boolean;
}) {
  const t = useTranslations("PlayLobby");
  const stakes = Array.from({ length: cap + 1 }, (_, stake) => stake);

  return (
    <div className="space-y-2 rounded-md border border-amber-400/40 bg-amber-400/5 p-3">
      <p id="wager-label" className="text-sm font-medium">
        {t("wagerLabel", { max: cap })}
      </p>
      {cap < maxWager && (
        <p className="text-xs text-amber-200/90">
          {t("wagerCappedHint", { score: Math.max(0, teamScore), max: maxWager })}
        </p>
      )}
      {cap <= WAGER_BUTTON_LIMIT ? (
        <div
          role="group"
          aria-labelledby="wager-label"
          className="grid grid-cols-6 gap-1.5"
        >
          {stakes.map((stake) => {
            const picked = value === String(stake);
            return (
              <button
                key={stake}
                type="button"
                aria-pressed={picked}
                disabled={disabled}
                onClick={() => onChange(String(stake))}
                className={`h-11 rounded-md border text-base font-bold tabular-nums transition-colors disabled:opacity-50 ${
                  picked
                    ? "border-amber-300 bg-amber-300 text-black"
                    : "border-amber-400/40 text-amber-100"
                }`}
              >
                {stake}
              </button>
            );
          })}
        </div>
      ) : (
        <Input
          id="wager-answer"
          aria-labelledby="wager-label"
          type="number"
          inputMode="numeric"
          min={0}
          max={cap}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          className="h-11 text-base"
        />
      )}
      <p className="text-xs text-muted-foreground">{t("wagerHint")}</p>
      {showMissing && (
        <p className="text-xs font-medium text-amber-300">
          {t("pickWagerFirst")}
        </p>
      )}
    </div>
  );
}
