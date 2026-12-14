"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { reviewAnswerAction, type ReviewActionErrorKey } from "./actions";

// Up to this many points every value gets its own button (0 1 2 3 …);
// above it the host types the number.
const MAX_POINT_BUTTONS = 6;

const chip =
  "min-h-11 min-w-11 rounded-md border px-3 text-base font-semibold tabular-nums transition-colors disabled:opacity-50";
// The current value: highlighted, and never faded like a disabled button.
const chipOn =
  "border-amber-300 bg-amber-300 text-black disabled:opacity-100";
const chipOff = "border-border bg-background hover:bg-muted/40";

/**
 * Point controls for one answer on the review page. A tap saves at once
 * (players see nothing until the intermission ends, and another tap puts
 * it back), so the host can go through a round quickly on a phone.
 */
export function ReviewAnswerControls({
  code,
  answerId,
  maxPoints,
  points,
}: {
  code: string;
  answerId: string;
  maxPoints: number;
  points: number;
}) {
  const t = useTranslations("RoundBreak");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorKey, setErrorKey] = useState<ReviewActionErrorKey | null>(null);
  const [typed, setTyped] = useState(String(points));

  function save(input: { points: number }) {
    setErrorKey(null);
    startTransition(async () => {
      const result = await reviewAnswerAction(code, answerId, input);
      if ("errorKey" in result) {
        setErrorKey(result.errorKey);
        return;
      }
      router.refresh();
    });
  }

  let controls;
  if (maxPoints <= MAX_POINT_BUTTONS) {
    controls = (
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("reviewPointsLabel")}>
        {Array.from({ length: maxPoints + 1 }, (_, value) => (
          <button
            key={value}
            type="button"
            disabled={isPending}
            aria-pressed={value === points}
            onClick={() => {
              if (value !== points) save({ points: value });
            }}
            className={`${chip} ${value === points ? chipOn : chipOff}`}
          >
            {value}
          </button>
        ))}
      </div>
    );
  } else {
    controls = (
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save({ points: Number(typed) });
        }}
      >
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={maxPoints}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          aria-label={t("reviewPointsLabel")}
          className="min-h-11 w-24 rounded-md border border-border bg-background px-3 text-base"
        />
        <button
          type="submit"
          disabled={isPending || typed === String(points)}
          className={`${chip} ${chipOff}`}
        >
          {t("reviewSave")}
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-1 pl-7">
      {controls}
      {isPending && (
        <p className="text-xs text-muted-foreground">{t("reviewSaving")}</p>
      )}
      {errorKey && (
        <p className="text-xs text-destructive">
          {t(`reviewErrors.${errorKey}`)}
        </p>
      )}
    </div>
  );
}
