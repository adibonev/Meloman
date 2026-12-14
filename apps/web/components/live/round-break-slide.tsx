"use client";

import { motion } from "framer-motion";
import { useTranslations } from "next-intl";
import type { RoundBreakPhase } from "@/lib/live-quiz/answer-review";
import type { RankingEntry } from "@/lib/live-quiz/round-ranking";

const PLACE_COLORS: Record<number, string> = {
  1: "#facc15", // gold
  2: "#cbd5e1", // silver
  3: "#d97706", // bronze
};

/**
 * The TV between rounds. First the intermission cover (a drinks break;
 * nothing about answers or points), then the team order with places. Only
 * the ranking before the last round carries points (see publicRanking).
 */
export function RoundBreakSlide({
  phase,
  ranking,
  roundTitle,
}: {
  phase: RoundBreakPhase;
  ranking: RankingEntry[];
  roundTitle: string | null;
}) {
  const t = useTranslations("RoundBreak");

  if (phase === "intermission") {
    return (
      <div
        data-testid="round-break-intermission"
        className="flex flex-col items-center gap-6 text-center"
      >
        <motion.span
          aria-hidden
          className="text-9xl leading-none"
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.4 }}
        >
          🍻
        </motion.span>
        {roundTitle && (
          <p className="text-lg uppercase tracking-widest text-muted-foreground">
            {t("roundOver", { round: roundTitle })}
          </p>
        )}
        <p className="font-heading text-8xl font-black uppercase tracking-widest md:text-9xl">
          {t("intermissionTitle")}
        </p>
        <p className="text-2xl text-muted-foreground">
          {t("intermissionHint")}
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="round-break-ranking"
      className="flex w-full max-w-4xl flex-col items-center gap-8"
    >
      <div className="space-y-2 text-center">
        {roundTitle && (
          <p className="text-sm uppercase tracking-widest text-muted-foreground">
            {t("roundOver", { round: roundTitle })}
          </p>
        )}
        <p className="font-heading text-6xl font-black uppercase tracking-widest md:text-7xl">
          {t("rankingTitle")}
        </p>
      </div>
      {ranking.length === 0 ? (
        <p className="text-lg text-muted-foreground">{t("rankingEmpty")}</p>
      ) : (
        <ol className="w-full space-y-2">
          {ranking.map((team, index) => (
            <motion.li
              key={team.id}
              className="flex items-center gap-5 rounded-md border border-border bg-card px-5 py-4"
              style={{
                borderLeftColor: team.color,
                borderLeftWidth: 6,
                opacity: team.isActive ? 1 : 0.5,
              }}
              initial={{ opacity: 0, x: -24 }}
              animate={{ opacity: team.isActive ? 1 : 0.5, x: 0 }}
              transition={{ delay: index * 0.07, duration: 0.3 }}
            >
              <span
                className="font-heading w-16 text-4xl font-black tabular-nums"
                style={{ color: PLACE_COLORS[team.place] }}
              >
                {t("place", { place: team.place })}
              </span>
              <span aria-hidden className="text-3xl">
                {team.avatarEmoji}
              </span>
              <span className="flex-1 truncate text-left font-heading text-2xl uppercase tracking-wider">
                {team.name}
              </span>
              {team.points !== undefined && (
                <span className="font-heading text-3xl font-black tabular-nums">
                  {t("points", { points: team.points })}
                </span>
              )}
            </motion.li>
          ))}
        </ol>
      )}
    </div>
  );
}
