import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { RoundBreakPhase } from "@/lib/live-quiz/answer-review";

/**
 * Host page between rounds: which step is on the TV, what the next click
 * does, and (for the host or a super admin) the way into the answer
 * review, which only accepts changes during the intermission.
 */
export function RoundBreakHostCard({
  code,
  phase,
  canReview,
}: {
  code: string;
  phase: RoundBreakPhase;
  canReview: boolean;
}) {
  const t = useTranslations("RoundBreak");

  return (
    <section className="space-y-3 rounded-md border border-amber-400/40 bg-amber-400/5 px-4 py-5">
      <div className="space-y-1 text-center">
        <p className="text-xs uppercase tracking-widest text-amber-300">
          {t("hostEyebrow")}
        </p>
        <p className="font-heading text-xl uppercase tracking-wider">
          {phase === "intermission"
            ? t("intermissionTitle")
            : t("rankingTitle")}
        </p>
        <p className="text-sm text-muted-foreground">
          {phase === "intermission"
            ? t("hostIntermissionHint")
            : t("hostRankingHint")}
        </p>
      </div>
      {canReview && (
        <Link
          href={`/host/${code}/review`}
          className="block rounded-md border border-border bg-card px-4 py-3 text-center font-heading text-lg uppercase tracking-wider transition-colors hover:bg-muted/30"
        >
          {t("openReview")}
        </Link>
      )}
    </section>
  );
}
