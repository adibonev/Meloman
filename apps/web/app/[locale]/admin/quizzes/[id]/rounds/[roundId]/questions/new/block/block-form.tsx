"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import type { z } from "zod";
import { createBlockQuestionSchema } from "@/lib/schemas/question";
import { saveBlockQuestionAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  appendMediaField,
  MediaField,
  type QuestionMediaValue,
} from "@/components/admin/media-field";
import {
  appendQuestionId,
  type QuestionEdit,
} from "@/components/admin/question-edit";

type FormShape = z.infer<typeof createBlockQuestionSchema>;

const fieldClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

export function BlockForm({
  quizId,
  roundId,
  edit,
}: {
  quizId: string;
  roundId: string;
  edit?: QuestionEdit<FormShape>;
}) {
  const t = useTranslations("AdminNewQuestion");
  const tValidation = useTranslations("Validation");
  const [serverErrorKey, setServerErrorKey] = useState<
    | "unauthorized"
    | "forbidden"
    | "invalidData"
    | "roundNotFound"
    | "invalidMedia"
    | "blockNotFound"
    | "questionNotFound"
    | "generic"
    | null
  >(null);
  const [isPending, startTransition] = useTransition();
  const [media, setMedia] = useState<QuestionMediaValue | null>(
    edit?.media?.value ?? null
  );
  const [uploading, setUploading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormShape>({
    resolver: zodResolver(createBlockQuestionSchema),
    defaultValues: edit?.values ?? { questionText: "" },
  });

  function onSubmit(values: FormShape) {
    setServerErrorKey(null);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("questionText", values.questionText);
      appendMediaField(formData, media);
      appendQuestionId(formData, edit);
      const result = await saveBlockQuestionAction(quizId, roundId, formData);
      if (result?.errorKey) setServerErrorKey(result.errorKey);
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
      <p className="rounded-md border border-dashed border-border bg-muted/20 p-3 text-sm text-muted-foreground">
        {t("blockHint")}
      </p>

      <div className="space-y-1.5">
        <Label htmlFor="questionText">{t("blockTextLabel")}</Label>
        <textarea
          id="questionText"
          rows={3}
          className={fieldClass}
          {...register("questionText")}
        />
        {errors.questionText?.message && (
          <p className="text-xs text-destructive">
            {tValidation(
              errors.questionText.message as "questionTextMin" | "questionTextMax"
            )}
          </p>
        )}
      </div>

      <MediaField
        kinds={["image", "audio", "video"]}
        allowBlur
        value={media}
        onChange={setMedia}
        onBusyChange={setUploading}
        label={t("questionMediaLabel")}
        savedPreviewUrl={edit?.media?.previewUrl}
      />

      {serverErrorKey && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {t(`errors.${serverErrorKey}`)}
        </p>
      )}

      <Button type="submit" size="lg" disabled={isPending || uploading}>
        {isPending ? t("submitting") : edit ? t("saveChanges") : t("submit")}
      </Button>
    </form>
  );
}
