"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { useTranslations } from "next-intl";
import { createEmojiQuestionSchema } from "@/lib/schemas/question";
import { saveEmojiQuestionAction } from "./actions";
import {
  appendQuestionId,
  type QuestionEdit,
} from "@/components/admin/question-edit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ValidationKey =
  | "emojiOnly"
  | "emojiMax"
  | "answerMin"
  | "answerMax"
  | "answersMin"
  | "answersMax"
  | "timeLimitMin"
  | "timeLimitMax"
  | "pointsMin"
  | "pointsMax";

const fieldClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

type FormShape = {
  emoji: string;
  acceptableAnswersText: string;
  timeLimitSeconds: number;
  pointsBase: number;
};

function answerLines(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function EmojiForm({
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
    | "blockNotFound"
    | "questionNotFound"
    | "generic"
    | null
  >(null);
  const [isPending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormShape>({
    // The answers textarea becomes string[] before Zod sees it.
    resolver: async (values) => {
      const result = createEmojiQuestionSchema.safeParse({
        emoji: values.emoji,
        acceptableAnswers: answerLines(values.acceptableAnswersText),
        timeLimitSeconds: values.timeLimitSeconds,
        pointsBase: values.pointsBase,
      });
      if (result.success) return { values, errors: {} };
      const fieldErrors: Record<string, { type: string; message: string }> =
        {};
      for (const issue of result.error.issues) {
        const path = issue.path.join(".");
        const key = path.startsWith("acceptableAnswers")
          ? "acceptableAnswersText"
          : path;
        fieldErrors[key] ??= { type: "validate", message: issue.message };
      }
      return { values: {}, errors: fieldErrors };
    },
    defaultValues: edit?.values ?? {
      emoji: "",
      acceptableAnswersText: "",
      timeLimitSeconds: 40,
      pointsBase: 1,
    },
  });

  function onSubmit(values: FormShape) {
    setServerErrorKey(null);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("emoji", values.emoji);
      formData.set("acceptableAnswers", values.acceptableAnswersText);
      formData.set("timeLimitSeconds", String(values.timeLimitSeconds));
      formData.set("pointsBase", String(values.pointsBase));
      appendQuestionId(formData, edit);
      const result = await saveEmojiQuestionAction(quizId, roundId, formData);
      if (result?.errorKey) setServerErrorKey(result.errorKey);
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
      <div className="space-y-1.5">
        <Label htmlFor="emoji">{t("emojiLabel")}</Label>
        <Input
          id="emoji"
          placeholder={t("emojiPlaceholder")}
          className="h-14 text-3xl"
          {...register("emoji")}
        />
        <p className="text-xs text-muted-foreground">{t("emojiHint")}</p>
        {errors.emoji?.message && (
          <p className="text-xs text-destructive">
            {tValidation(errors.emoji.message as ValidationKey)}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="acceptableAnswersText">
          {t("acceptableAnswersLabel")}
        </Label>
        <textarea
          id="acceptableAnswersText"
          rows={5}
          placeholder={t("acceptableAnswersPlaceholder")}
          className={fieldClass}
          {...register("acceptableAnswersText")}
        />
        <p className="text-xs text-muted-foreground">
          {t("acceptableAnswersHint")}
        </p>
        {errors.acceptableAnswersText?.message && (
          <p className="text-xs text-destructive">
            {tValidation(errors.acceptableAnswersText.message as ValidationKey)}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="timeLimitSeconds">{t("timeLimitLabel")}</Label>
          <Input
            id="timeLimitSeconds"
            type="number"
            min={5}
            max={120}
            {...register("timeLimitSeconds")}
          />
          {errors.timeLimitSeconds?.message && (
            <p className="text-xs text-destructive">
              {tValidation(errors.timeLimitSeconds.message as ValidationKey)}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pointsBase">{t("pointsLabel")}</Label>
          <Input
            id="pointsBase"
            type="number"
            min={1}
            max={10}
            {...register("pointsBase")}
          />
          {errors.pointsBase?.message && (
            <p className="text-xs text-destructive">
              {tValidation(errors.pointsBase.message as ValidationKey)}
            </p>
          )}
        </div>
      </div>

      {serverErrorKey && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {t(`errors.${serverErrorKey}`)}
        </p>
      )}

      <Button type="submit" size="lg" disabled={isPending}>
        {isPending ? t("submitting") : edit ? t("saveChanges") : t("submit")}
      </Button>
    </form>
  );
}
