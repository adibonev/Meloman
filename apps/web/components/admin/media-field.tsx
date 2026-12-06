"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { IMAGE_BLUR_DEFAULT_PX } from "@/lib/schemas/question";
import {
  checkMediaFile,
  MEDIA_UPLOAD_KINDS,
  megabytes,
} from "@/lib/media-upload";
import { uploadMediaFile, type UploadErrorKey } from "@/lib/upload-client";
import { UploadProgress } from "@/components/admin/upload-progress";

export type QuestionMediaKind = "image" | "audio" | "video";

export type QuestionMediaValue = {
  key: string;
  type: QuestionMediaKind;
  // Pictures only: blurred on the TV and phones until the reveal.
  blurPx?: number | null;
};

function kindOfFile(
  file: File,
  allowed: readonly QuestionMediaKind[]
): QuestionMediaKind | null {
  return (
    allowed.find((kind) =>
      (MEDIA_UPLOAD_KINDS[kind].mimeTypes as readonly string[]).includes(
        file.type
      )
    ) ?? null
  );
}

/**
 * Optional media for a question: the admin picks a file, it uploads to R2
 * at once (with progress), and the form only keeps the resulting key.
 * Uploading on pick keeps the form's submit fast and lets the admin see
 * the preview before saving.
 */
export function MediaField({
  kinds,
  value,
  onChange,
  label,
  hint,
  onBusyChange,
  allowBlur = false,
  savedPreviewUrl = null,
}: {
  kinds: readonly QuestionMediaKind[];
  value: QuestionMediaValue | null;
  onChange: (value: QuestionMediaValue | null) => void;
  label?: string;
  hint?: string;
  onBusyChange?: (busy: boolean) => void;
  // Offer "blur until the reveal" once a picture is attached.
  allowBlur?: boolean;
  // Signed URL of the media a saved question already has, for its preview.
  savedPreviewUrl?: string | null;
}) {
  const t = useTranslations("AdminMedia");
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [errorKey, setErrorKey] = useState<UploadErrorKey | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const accept = kinds
    .flatMap((kind) => MEDIA_UPLOAD_KINDS[kind].mimeTypes)
    .join(",");

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    setErrorKey(null);
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const kind = kindOfFile(file, kinds);
    if (!kind) {
      setErrorKey("mediaWrongType");
      return;
    }
    const fileError = checkMediaFile(kind, file);
    if (fileError) {
      setErrorKey(fileError);
      return;
    }

    onBusyChange?.(true);
    setProgress(0);
    const result = await uploadMediaFile(kind, file, setProgress);
    setProgress(null);
    onBusyChange?.(false);
    if (!result.ok) {
      setErrorKey(result.errorKey);
      return;
    }
    setPreviewUrl(URL.createObjectURL(file));
    onChange({ key: result.key, type: kind });
  }

  function onRemove() {
    setPreviewUrl(null);
    setErrorKey(null);
    onChange(null);
  }

  const shownPreview = previewUrl ?? savedPreviewUrl;

  const limits = kinds
    .map((kind) =>
      t("limit", {
        kind: t(`kinds.${kind}`),
        mb: megabytes(MEDIA_UPLOAD_KINDS[kind].maxBytes),
      })
    )
    .join(" · ");

  return (
    <div className="space-y-2">
      <Label htmlFor={inputId}>{label ?? t("label")}</Label>

      {value ? (
        <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
          {shownPreview && value.type === "image" && (
            // eslint-disable-next-line @next/next/no-img-element -- blob or signed URL
            <img
              src={shownPreview}
              alt=""
              className="max-h-48 rounded-md object-contain"
            />
          )}
          {shownPreview && value.type === "audio" && (
            <audio src={shownPreview} controls className="w-full" />
          )}
          {shownPreview && value.type === "video" && (
            <video src={shownPreview} controls className="max-h-56 rounded-md" />
          )}
          {allowBlur && value.type === "image" && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={Boolean(value.blurPx)}
                onChange={(event) =>
                  onChange({
                    ...value,
                    blurPx: event.target.checked ? IMAGE_BLUR_DEFAULT_PX : null,
                  })
                }
              />
              <span>
                {t("blurLabel")}
                <span className="block text-xs text-muted-foreground">
                  {t("blurHint")}
                </span>
              </span>
            </label>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {t("attached", { kind: t(`kinds.${value.type}`) })}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={onRemove}>
              {t("remove")}
            </Button>
          </div>
        </div>
      ) : (
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={accept}
          onChange={onPick}
          disabled={progress !== null}
          className="block w-full text-sm file:mr-4 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground hover:file:bg-muted/80"
        />
      )}

      {progress !== null && <UploadProgress fraction={progress} />}

      <p className="text-xs text-muted-foreground">{hint ?? limits}</p>

      {errorKey && (
        <p className="text-xs text-destructive">{t(`errors.${errorKey}`)}</p>
      )}
    </div>
  );
}

/** Put a MediaField value into a form's FormData as `${prefix}Key/Type`. */
export function appendMediaField(
  formData: FormData,
  value: QuestionMediaValue | null,
  prefix = "media"
) {
  if (!value) return;
  formData.set(`${prefix}Key`, value.key);
  formData.set(`${prefix}Type`, value.type);
  if (value.type === "image" && value.blurPx) {
    formData.set(`${prefix}BlurPx`, String(value.blurPx));
  }
}
