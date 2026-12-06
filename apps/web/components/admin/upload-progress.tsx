"use client";

import { useTranslations } from "next-intl";

/** Progress bar for a direct-to-R2 upload; `fraction` is 0..1. */
export function UploadProgress({ fraction }: { fraction: number }) {
  const t = useTranslations("AdminUpload");
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <div className="space-y-1" role="status" aria-live="polite">
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {t("progress", { percent })}
      </p>
    </div>
  );
}
