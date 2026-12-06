"use client";

import { useState } from "react";
import { AudioClipPlayer } from "@/components/live/audio-clip-player";
import { VideoClipPlayer } from "@/components/live/video-clip-player";
import { mediaSrc } from "@/lib/media-preload";

export type QuestionMediaProps = {
  kind: "image" | "audio" | "video";
  mediaKey: string;
  signedUrl: string;
  questionId: string;
  active: boolean;
  endsAtMs: number | null;
  serverNowMs: number;
  alt: string;
  listeningLabel: string;
  unmuteLabel: string;
};

/**
 * The optional image / audio / video of a question on the TV. Expected to
 * be mounted with key={questionId}: the source is picked once, preferring
 * the copy MediaPreloader fetched while the previous question was on.
 */
export function QuestionMedia(props: QuestionMediaProps) {
  const [src] = useState(() => mediaSrc(props.mediaKey, props.signedUrl));

  if (props.kind === "image") {
    return (
      <PreloadedImage
        mediaKey={props.mediaKey}
        signedUrl={props.signedUrl}
        alt={props.alt}
        className="max-h-[50vh] w-auto max-w-full rounded-md object-contain"
      />
    );
  }

  if (props.kind === "audio") {
    return (
      <div className="flex flex-col items-center gap-4">
        <div className="font-heading text-2xl uppercase tracking-wider text-muted-foreground">
          {props.listeningLabel}
        </div>
        <AudioClipPlayer
          active={props.active}
          endsAtMs={props.endsAtMs}
          questionId={props.questionId}
          serverNowMs={props.serverNowMs}
          signedUrl={src}
        />
      </div>
    );
  }

  return (
    <VideoClipPlayer
      active={props.active}
      endsAtMs={props.endsAtMs}
      questionId={props.questionId}
      serverNowMs={props.serverNowMs}
      src={src}
      unmuteLabel={props.unmuteLabel}
    />
  );
}

/**
 * An image whose source is picked once (mount with a per-question key):
 * the preloaded copy if there is one, else the signed URL. Binding the
 * signed URL directly would re-download it on every re-render, because
 * each render signs a new URL.
 */
export function PreloadedImage({
  mediaKey,
  signedUrl,
  alt,
  className,
}: {
  mediaKey: string;
  signedUrl: string;
  alt: string;
  className?: string;
}) {
  const [src] = useState(() => mediaSrc(mediaKey, signedUrl));
  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed R2 URL or blob
    <img src={src} alt={alt} className={className} draggable={false} />
  );
}
