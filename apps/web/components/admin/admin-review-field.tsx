"use client";

import { useTranslations } from "next-intl";

/**
 * "Admin review after the round" checkbox of the typed-answer question
 * forms (open text, audio, image reveal):
 * ticked questions appear on the host's review page during the break
 * after their round (and only rounds with one get that break).
 */
export function AdminReviewField({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const t = useTranslations("AdminNewQuestion");
  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          name="adminReview"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="size-4"
        />
        {t("adminReviewLabel")}
      </label>
      <p className="text-xs text-muted-foreground">{t("adminReviewHint")}</p>
    </div>
  );
}
