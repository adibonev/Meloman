"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { createQuizFromTemplateAction } from "./actions";

// Makes the "Кино и музика 2026" skeleton (7 rounds) and opens it.
export function TemplateButton() {
  const t = useTranslations("AdminQuizzes");
  const [pending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      size="lg"
      variant="outline"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t("fromTemplateConfirm"))) return;
        startTransition(async () => {
          const res = await createQuizFromTemplateAction();
          if (res?.errorKey) window.alert(t("fromTemplateError"));
        });
      }}
    >
      {pending ? t("fromTemplateCreating") : t("fromTemplate")}
    </Button>
  );
}
