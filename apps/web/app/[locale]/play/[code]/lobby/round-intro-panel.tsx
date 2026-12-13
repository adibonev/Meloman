"use client";

import { useTranslations } from "next-intl";
import { RoundIntro } from "@/components/live/round-intro";
import type { RoundInfo } from "@/lib/live-quiz/round-info";

/**
 * Phone view of the round rules slide (status `round_intro`), in place of
 * the question panel until the host starts the round.
 */
export function RoundIntroPanel({
  round,
  isEliminated,
}: {
  round: RoundInfo | null;
  isEliminated: boolean;
}) {
  const t = useTranslations("RoundRules");
  const tLobby = useTranslations("PlayLobby");

  return (
    <section className="space-y-4 rounded-lg border border-border border-l-2 border-l-primary bg-card px-6 py-6">
      {round && (
        <RoundIntro
          number={round.number}
          total={round.total}
          title={round.title}
          rules={round.rules}
          variant="phone"
        />
      )}
      {isEliminated ? (
        <div className="space-y-1 rounded-md border border-foreground/40 bg-foreground/10 px-4 py-3 text-center">
          <p className="font-heading text-lg uppercase tracking-wider">
            {tLobby("eliminatedTitle")}
          </p>
          <p className="text-sm text-muted-foreground">
            {tLobby("eliminatedBody")}
          </p>
        </div>
      ) : (
        <p className="text-center text-sm text-muted-foreground">
          {t("phoneHint")}
        </p>
      )}
    </section>
  );
}
