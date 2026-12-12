"use client";

import { useTranslations } from "next-intl";
import type { BlockSummary as BlockSummaryData } from "@/lib/live-quiz/block-reveal";

/**
 * End-of-block slide, shown when the last sub-question is revealed: every
 * correct answer of the block at once, and the points each team won on
 * it. Same data on the TV and the phones; the phone also marks its own
 * team's right/wrong per part.
 */
export function BlockSummary({
  summary,
  blockText,
  variant,
  myTeamId = null,
}: {
  summary: BlockSummaryData;
  blockText: string | null;
  variant: "tv" | "phone";
  myTeamId?: string | null;
}) {
  const t = useTranslations("BlockSummary");
  const tv = variant === "tv";
  const mine = myTeamId
    ? summary.teams.find((team) => team.id === myTeamId)
    : undefined;

  return (
    <section
      data-testid="block-summary"
      className={`w-full space-y-5 text-left ${tv ? "max-w-5xl" : ""}`}
    >
      <div className="space-y-1 text-center">
        <p
          className={`uppercase tracking-widest text-muted-foreground ${
            tv ? "text-sm" : "text-xs"
          }`}
        >
          {blockText ?? t("eyebrow")}
        </p>
        <p
          className={`font-heading font-black uppercase tracking-wider ${
            tv ? "text-5xl" : "text-2xl"
          }`}
        >
          {t("title")}
        </p>
        {mine && (
          <p className="font-heading text-lg uppercase tracking-wider text-emerald-300">
            {t("yourTeamPoints", {
              points: mine.points,
              max: summary.maxPoints,
            })}
          </p>
        )}
      </div>

      <div className={`grid gap-5 ${tv ? "md:grid-cols-2" : ""}`}>
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {t("answersHeading")}
          </p>
          <ol className="space-y-2">
            {summary.parts.map((part) => {
              const correct = myTeamId
                ? part.correctByTeam[myTeamId]
                : undefined;
              return (
                <li
                  key={part.index}
                  className="flex items-baseline gap-3 rounded-md border border-border bg-card px-4 py-3"
                >
                  <span
                    className={`font-heading font-black tabular-nums ${
                      tv ? "text-2xl" : "text-base"
                    }`}
                  >
                    {part.index}.
                  </span>
                  <span
                    className={`flex-1 font-heading uppercase tracking-wider ${
                      tv ? "text-2xl" : "text-base"
                    }`}
                  >
                    {part.correctAnswerLabel ?? "—"}
                  </span>
                  {myTeamId && (
                    <span
                      aria-label={
                        correct ? t("partCorrect") : t("partWrong")
                      }
                      className={
                        correct ? "text-emerald-300" : "text-destructive"
                      }
                    >
                      {correct ? "✓" : "✗"}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        <div className="space-y-2">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {t("pointsHeading")}
          </p>
          <ol className="space-y-2">
            {summary.teams.map((team) => (
              <li
                key={team.id}
                className="flex items-center gap-3 rounded-md border border-border bg-card px-4 py-3"
                style={{
                  borderLeftColor: team.color,
                  borderLeftWidth: 6,
                  // Longhands only: React warns when a shorthand meets them.
                  ...(team.id === myTeamId && {
                    borderTopColor: team.color,
                    borderRightColor: team.color,
                    borderBottomColor: team.color,
                  }),
                }}
              >
                <span aria-hidden className={tv ? "text-3xl" : "text-xl"}>
                  {team.avatarEmoji}
                </span>
                <span
                  className={`min-w-0 flex-1 truncate font-heading uppercase tracking-wider ${
                    tv ? "text-2xl" : "text-sm"
                  }`}
                >
                  {team.name}
                </span>
                <span
                  className={`font-heading font-black tabular-nums ${
                    tv ? "text-3xl" : "text-base"
                  }`}
                >
                  {t("teamPoints", {
                    points: team.points,
                    max: summary.maxPoints,
                  })}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
