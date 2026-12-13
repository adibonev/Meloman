"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DecadeTimeline } from "@/components/live/decade-timeline";
import {
  decadeSubmitStep,
  isYearOutsideDecade,
} from "@/lib/live-quiz/decade-answer";
import {
  DECADE_MAX_YEAR,
  DECADE_MIN_YEAR,
  decadeFromYear,
} from "@/lib/schemas/question";

// The captain's decade answer: swipe the strip to a decade, then type the
// exact year. The year is not required, but the field looks required and a
// submit without it asks once, because teams used to swipe and send.

export function DecadeAnswerForm({
  disabled,
  isPending,
  onSubmit,
}: {
  disabled: boolean;
  isPending: boolean;
  onSubmit: (formData: FormData) => void;
}) {
  const t = useTranslations("PlayLobby");
  const [decade, setDecade] = useState<number | null>(null);
  const [year, setYear] = useState("");
  const [askNoYear, setAskNoYear] = useState(false);
  const yearRef = useRef<HTMLInputElement>(null);

  const yearOutside = isYearOutsideDecade(decade, year);

  // Typing a full year picks its decade, so the strip follows the field.
  function handleYearChange(value: string) {
    setYear(value);
    setAskNoYear(false);
    const typed = Number(value);
    if (
      /^\d{4}$/.test(value) &&
      typed >= DECADE_MIN_YEAR &&
      typed <= DECADE_MAX_YEAR
    ) {
      setDecade(decadeFromYear(typed));
    }
  }

  // Swiping to another decade clears a year that no longer fits it, so the
  // captain can't send a self-contradictory guess (1970s + 1985).
  function handleDecadeChange(next: number) {
    setDecade(next);
    if (isYearOutsideDecade(next, year)) setYear("");
  }

  function send() {
    if (decade === null) return;
    setAskNoYear(false);
    const formData = new FormData();
    formData.set("decade", String(decade));
    formData.set("year", year.trim());
    onSubmit(formData);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || isPending) return;
    const step = decadeSubmitStep({ decade, year, noYearConfirmed: false });
    if (step === "confirmNoYear") setAskNoYear(true);
    if (step === "send") send();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1">
        <Label>{t("decadeLabel")}</Label>
        <DecadeTimeline
          value={decade}
          onChange={handleDecadeChange}
          disabled={disabled || isPending}
          decadeLabel={(value) => t("decadeOption", { decade: value })}
          previousLabel={t("decadePrevious")}
          nextLabel={t("decadeNext")}
        />
        {decade === null && !disabled && (
          <p className="text-center text-xs text-muted-foreground">
            {t("decadeSwipeHint")}
          </p>
        )}
      </div>

      <div className="space-y-1 rounded-md border-2 border-primary/60 bg-primary/5 p-3">
        <Label htmlFor="year-answer" className="text-base font-bold">
          {t("yearLabelRequired")}
        </Label>
        <Input
          ref={yearRef}
          id="year-answer"
          type="number"
          inputMode="numeric"
          enterKeyHint="send"
          min={DECADE_MIN_YEAR}
          max={DECADE_MAX_YEAR}
          placeholder={t("yearPlaceholder")}
          value={year}
          onChange={(event) => handleYearChange(event.target.value)}
          disabled={disabled || isPending}
          autoComplete="off"
          aria-invalid={yearOutside}
          className="h-12 border-2 border-primary/60 text-lg"
        />
        <p className="text-xs text-muted-foreground">
          {t("yearAutoDecadeHint")}
        </p>
        {yearOutside && decade !== null && (
          <p className="text-xs text-destructive">
            {t("yearOutsideDecadeHint", { start: decade, end: decade + 9 })}
          </p>
        )}
      </div>

      {askNoYear ? (
        <div
          role="alertdialog"
          aria-labelledby="confirm-no-year"
          className="space-y-3 rounded-md border border-amber-400/60 bg-amber-400/10 p-3"
        >
          <p id="confirm-no-year" className="text-sm font-medium">
            {t("confirmNoYear")}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal py-2 leading-tight"
              onClick={() => {
                setAskNoYear(false);
                yearRef.current?.focus();
              }}
            >
              {t("confirmNoYearBack")}
            </Button>
            <Button
              type="button"
              className="h-auto min-h-11 whitespace-normal py-2 leading-tight"
              disabled={disabled || isPending}
              autoFocus
              onClick={send}
            >
              {t("confirmNoYearSend")}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="submit"
          disabled={disabled || isPending || yearOutside || decade === null}
          className="h-12 w-full text-base"
        >
          {isPending ? t("submittingAnswer") : t("submitAnswer")}
        </Button>
      )}
    </form>
  );
}
