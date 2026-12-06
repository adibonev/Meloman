"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_WAGER_LIMIT } from "@/lib/schemas/question";

export type WagerFieldsValue = { isWager: boolean; maxWager: number };

/** "Question with bet" checkbox and its maximum stake. */
export function WagerFields({
  value,
  onChange,
}: {
  value: WagerFieldsValue;
  onChange: (value: WagerFieldsValue) => void;
}) {
  const t = useTranslations("AdminNewQuestion");
  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={value.isWager}
          onChange={(event) =>
            onChange({ ...value, isWager: event.target.checked })
          }
          className="size-4"
        />
        {t("wagerLabel")}
      </label>
      <p className="text-xs text-muted-foreground">{t("wagerHint")}</p>
      {value.isWager && (
        <div className="max-w-40 space-y-1.5">
          <Label htmlFor="maxWager">{t("maxWagerLabel")}</Label>
          <Input
            id="maxWager"
            type="number"
            min={1}
            max={MAX_WAGER_LIMIT}
            value={value.maxWager}
            onChange={(event) =>
              onChange({ ...value, maxWager: Number(event.target.value) })
            }
          />
        </div>
      )}
    </div>
  );
}

export function appendWagerFields(formData: FormData, value: WagerFieldsValue) {
  formData.set("isWager", String(value.isWager));
  if (value.isWager) formData.set("maxWager", String(value.maxWager));
}
