"use client";

import { useTranslations } from "next-intl";
import type { RoundBreakPhase } from "@/lib/live-quiz/answer-review";
import type { RankingEntry } from "@/lib/live-quiz/round-ranking";

/**
 * The player's phone between rounds: the intermission cover, then the
 * team order. Mirrors the TV slide.
 */
export function RoundBreakPanel({
  phase,
  ranking,
  myTeamId,
  cutoffApplied,
  isEliminated,
}: {
  phase: RoundBreakPhase;
  ranking: RankingEntry[];
  myTeamId: string;
  cutoffApplied: boolean;
  isEliminated: boolean;
}) {
  const t = useTranslations("RoundBreak");
  const tl = useTranslations("PlayLobby");

  if (phase === "intermission") {
    return (
      <section
        data-testid="round-break-intermission"
        className="space-y-2 rounded-md border border-border bg-card px-4 py-8 text-center"
      >
        <p aria-hidden className="text-6xl leading-none">
          🍻
        </p>
        <p className="font-heading text-4xl font-black uppercase tracking-widest">
          {t("intermissionTitle")}
        </p>
        <p className="text-sm text-muted-foreground">{t("intermissionHint")}</p>
      </section>
    );
  }

  return (
    <section
      data-testid="round-break-ranking"
      className="space-y-4 rounded-md border border-border bg-card px-4 py-5"
    >
      <p className="text-center font-heading text-xl uppercase tracking-wider">
        {t("rankingTitle")}
      </p>

      {cutoffApplied && (
        <p
          className={`rounded-md px-3 py-2 text-center text-sm font-medium ${
            isEliminated
              ? "border border-foreground/40 bg-foreground/10"
              : "border border-amber-400/50 bg-amber-400/10 text-amber-300"
          }`}
        >
          {isEliminated
            ? tl("betweenRoundsEliminated")
            : tl("betweenRoundsAdvancing")}
        </p>
      )}

      <ol className="space-y-2">
        {ranking.map((team) => {
          const isMine = team.id === myTeamId;
          return (
            <li
              key={team.id}
              className="flex items-center gap-3 rounded-md border bg-background px-3 py-2"
              style={{
                borderColor: isMine ? team.color : undefined,
                borderLeftColor: team.color,
                borderLeftWidth: 4,
                opacity: team.isActive ? 1 : 0.45,
              }}
            >
              <span className="font-heading w-8 text-base font-black tabular-nums">
                {t("place", { place: team.place })}
              </span>
              <span aria-hidden className="text-xl">
                {team.avatarEmoji}
              </span>
              <span className="flex-1 truncate text-sm font-medium">
                {team.name}
                {isMine && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    ({tl("memberYou")})
                  </span>
                )}
              </span>
              {team.points !== undefined && (
                <span className="font-heading text-sm font-black tabular-nums">
                  {t("points", { points: team.points })}
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="text-center text-xs text-muted-foreground">
        {tl("betweenRoundsHint")}
      </p>
    </section>
  );
}
