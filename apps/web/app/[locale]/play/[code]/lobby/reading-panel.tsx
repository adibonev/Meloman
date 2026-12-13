"use client";

import { useTranslations } from "next-intl";
import { BlurredImage } from "@/components/live/blurred-image";
import { EmojiDisplay } from "@/components/live/emoji-display";
import { PreloadedImage } from "@/components/live/question-media";

export type ReadingQuestion = {
  questionType: string;
  questionText: string;
  maxPoints: number;
  signedImageUrl: string | null;
  mediaBlurPx: number | null;
  questionImage: {
    key: string;
    signedUrl: string;
    blurPx: number | null;
  } | null;
  blockText: string | null;
  progress: { index: number; total: number } | null;
  maxWager: number | null;
};

/**
 * The phone before the answers open. `listening`: the TV plays the
 * question's clip and nothing of the question is shown yet. `reading`: the
 * question (and its picture) is shown, without options or an answer field
 * and without a timer; those come with the host's next press.
 */
export function ReadingPanel({
  phase,
  question,
}: {
  phase: "listening" | "reading";
  question: ReadingQuestion;
}) {
  const t = useTranslations("PlayLobby");
  const listening = phase === "listening";

  return (
    <section
      data-testid="question-phase"
      data-phase={phase}
      className="space-y-5 rounded-lg border border-border border-l-2 border-l-primary bg-card px-6 py-6"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[0.25em]">
          <span className="text-primary">
            {listening ? t("listeningQuestion") : t("readingQuestion")}
          </span>
          <span className="text-muted-foreground">
            {question.maxWager !== null
              ? t("wagerBadge", { max: question.maxWager })
              : t("points", { points: question.maxPoints })}
          </span>
        </div>
        {(question.blockText || question.progress) && (
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            {[
              question.blockText,
              question.progress && t("subQuestion", question.progress),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {listening ? (
          <p aria-hidden className="text-center text-6xl">
            🎧
          </p>
        ) : question.questionType === "emoji" ? (
          <EmojiDisplay
            emoji={question.questionText}
            className="text-center text-6xl sm:text-7xl"
          />
        ) : (
          <h2 className="font-heading text-3xl font-black uppercase tracking-wider sm:text-4xl">
            {question.questionText}
          </h2>
        )}
      </div>

      {!listening && question.questionImage && (
        <PreloadedImage
          key={question.questionImage.key}
          mediaKey={question.questionImage.key}
          signedUrl={question.questionImage.signedUrl}
          alt={question.questionText}
          className="max-h-72 w-full rounded-md object-contain"
          blurPx={question.questionImage.blurPx}
        />
      )}

      {!listening &&
        question.questionType === "image_reveal" &&
        question.signedImageUrl && (
          <BlurredImage
            alt={question.questionText}
            attribution={null}
            blurPx={question.mediaBlurPx}
            reveal={false}
            signedUrl={question.signedImageUrl}
          />
        )}

      <p className="rounded-md border border-border bg-background/60 px-3 py-2 text-center text-xs uppercase tracking-widest text-muted-foreground">
        {listening ? t("listeningHint") : t("readingHint")}
      </p>
    </section>
  );
}
