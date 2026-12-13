"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { autoRevealDelayMs } from "@/lib/live-quiz/answer-window";
import { useServerClockOffset } from "@/lib/server-clock";
import { revealAnswerAction } from "./actions";

export function AutoRevealOnTimeout({
  code,
  endsAtMs,
  questionId,
  serverNowMs,
}: {
  code: string;
  endsAtMs: number | null;
  questionId: string;
  serverNowMs: number;
}) {
  const router = useRouter();
  const hasTriggeredRef = useRef(false);
  const [renderOffsetMs] = useState(() => serverNowMs - Date.now());
  const clockOffsetMs = useServerClockOffset(renderOffsetMs);
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (endsAtMs === null) return;

    hasTriggeredRef.current = false;
    // Wait out the answer grace too, so an answer sent just before zero
    // still lands before the reveal.
    const delayMs = autoRevealDelayMs(endsAtMs, Date.now() + clockOffsetMs);

    const timeoutId = window.setTimeout(() => {
      if (hasTriggeredRef.current) return;
      hasTriggeredRef.current = true;

      startTransition(async () => {
        const result = await revealAnswerAction(code);
        if ("ok" in result || result.errorKey === "invalidState") {
          router.refresh();
        }
      });
    }, delayMs);

    return () => window.clearTimeout(timeoutId);
  }, [clockOffsetMs, code, endsAtMs, questionId, router, startTransition]);

  return null;
}
