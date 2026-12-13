"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { AudioClipPlayer } from "@/components/live/audio-clip-player";
import type { MediaControlLabels } from "@/components/live/host-media-controls";
import { VideoClipPlayer } from "@/components/live/video-clip-player";
import { blurUntilRevealStyle } from "@/lib/live-quiz/question-media";
import { mediaSrc } from "@/lib/media-preload";

export type QuestionMediaProps = {
  kind: "image" | "audio" | "video";
  mediaKey: string;
  signedUrl: string;
  questionId: string;
  // The clip may play: the question is on screen (listening, reading,
  // active). It starts when the question opens.
  playable: boolean;
  // The answers are open and the timer runs (it cuts the clip).
  active: boolean;
  // Host's TV only, while the question waits for its clip: the clip played
  // to its end (a server action that shows the question).
  onClipEnded?: () => Promise<unknown>;
  // Pictures with a blur stay blurred until the reveal.
  reveal: boolean;
  blurPx: number | null;
  endsAtMs: number | null;
  serverNowMs: number;
  alt: string;
  listeningLabel: string;
  unmuteLabel: string;
  // Host replay / pause controls for audio and video; omit to hide them.
  controls?: MediaControlLabels;
};

/**
 * The optional image / audio / video of a question on the TV. Expected to
 * be mounted with key={questionId}: the source is picked once, preferring
 * the copy MediaPreloader fetched while the previous question was on.
 */
export function QuestionMedia(props: QuestionMediaProps) {
  const [src] = useState(() => mediaSrc(props.mediaKey, props.signedUrl));
  const router = useRouter();
  const { onClipEnded } = props;
  // The broadcast refreshes the page too; refreshing here also covers a
  // dropped websocket.
  const handleEnded = useCallback(() => {
    if (!onClipEnded) return;
    void onClipEnded().then(() => router.refresh());
  }, [onClipEnded, router]);

  if (props.kind === "image") {
    return (
      <PreloadedImage
        mediaKey={props.mediaKey}
        signedUrl={props.signedUrl}
        alt={props.alt}
        className="max-h-[50vh] w-auto max-w-full rounded-md object-contain"
        blurPx={props.blurPx}
        reveal={props.reveal}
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
          playable={props.playable}
          active={props.active}
          onEnded={onClipEnded ? handleEnded : undefined}
          controls={props.controls}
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
      playable={props.playable}
      active={props.active}
      onEnded={onClipEnded ? handleEnded : undefined}
      controls={props.controls}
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
  blurPx = null,
  reveal = false,
}: {
  mediaKey: string;
  signedUrl: string;
  alt: string;
  className?: string;
  blurPx?: number | null;
  reveal?: boolean;
}) {
  const [src] = useState(() => mediaSrc(mediaKey, signedUrl));
  const img = (
    // eslint-disable-next-line @next/next/no-img-element -- signed R2 URL or blob
    <img
      src={src}
      alt={alt}
      className={className}
      style={blurUntilRevealStyle(blurPx, reveal)}
      draggable={false}
    />
  );
  // The clipping frame keeps the blurred, slightly enlarged edges inside.
  return blurPx ? (
    <div className="flex justify-center overflow-hidden rounded-md">{img}</div>
  ) : (
    img
  );
}
