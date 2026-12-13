"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";

/**
 * Phone: a small "Правила" button above the question that opens the current
 * round's rules in a dialog, for a player who missed the rules slide or
 * joined late. Only rendered for a round that has rules.
 */
export function RoundRulesButton({
  title,
  rules,
}: {
  title: string;
  rules: string;
}) {
  const t = useTranslations("RoundRules");
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <div className="flex justify-end">
      <button
        type="button"
        data-testid="round-rules-button"
        onClick={() => dialogRef.current?.showModal()}
        className="rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground transition-colors hover:bg-muted/30 active:scale-[0.97]"
      >
        {t("rulesButton")}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="round-rules-dialog-title"
        // A tap on the backdrop (outside the panel) closes it, like Close.
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-card p-0 text-foreground backdrop:bg-black/70"
      >
        <div className="space-y-4 px-5 py-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              {t("rulesHeading")}
            </p>
            <h2
              id="round-rules-dialog-title"
              className="break-words font-heading text-2xl font-black uppercase tracking-wider"
            >
              {title}
            </h2>
          </div>
          <p
            data-testid="round-rules-dialog-text"
            className="max-h-[60vh] overflow-y-auto whitespace-pre-line break-words text-base leading-relaxed"
          >
            {rules}
          </p>
          <form method="dialog" className="flex justify-end">
            <button
              type="submit"
              className="rounded-md border border-border px-4 py-2 text-sm font-semibold uppercase tracking-wider hover:bg-muted/30"
            >
              {t("close")}
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
