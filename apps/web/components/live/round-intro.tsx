"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useTranslations } from "next-intl";
import { tvRulesTextSize } from "@/lib/live-quiz/round-intro";

// TV sizes follow the screen height as well as a cap, so the longest
// allowed rules fit a 720p laptop-to-TV screen and stay big on 1080p.
const TV_RULES_TEXT = {
  lg: "text-[length:min(3.75rem,5.6vh)] leading-tight",
  md: "text-[length:min(3rem,4.4vh)] leading-snug",
  sm: "text-[length:min(2.25rem,3.3vh)] leading-snug",
  xs: "text-[length:min(1.75rem,2.6vh)] leading-snug",
} as const;

/**
 * The round rules slide (session status `round_intro`): "Round 2 of 7", the
 * round's title and the admin's rules. Without rules it shows the title and
 * "Get ready!". Same content on the TV (huge, for the back of the room),
 * the phones and the host page.
 *
 * The rules are plain text: rendered as a text node (never as HTML), with
 * the admin's line breaks kept by `whitespace-pre-line`.
 */
export function RoundIntro({
  number,
  total,
  title,
  rules,
  variant,
}: {
  number: number;
  total: number;
  title: string;
  rules: string | null;
  variant: "tv" | "phone";
}) {
  const t = useTranslations("RoundRules");
  const reduceMotion = useReducedMotion();
  const tv = variant === "tv";

  return (
    <motion.section
      data-testid="round-intro"
      className={`flex w-full flex-col items-center text-center ${
        tv ? "max-w-7xl gap-[min(2.5rem,3.5vh)]" : "gap-4"
      }`}
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className={tv ? "space-y-4" : "space-y-2"}>
        <p
          className={`font-semibold uppercase text-primary ${
            tv ? "text-2xl tracking-[0.3em]" : "text-xs tracking-[0.25em]"
          }`}
        >
          {t("roundOf", { number, total })}
        </p>
        <h2
          className={`text-balance break-words font-heading font-black uppercase tracking-wider ${
            tv ? "text-[length:min(6rem,9vh)] leading-none" : "text-3xl"
          }`}
        >
          {title}
        </h2>
      </div>

      {rules ? (
        <div
          className={`w-full rounded-lg border border-border bg-card ${
            tv ? "px-12 py-[min(2.5rem,3.5vh)]" : "px-5 py-4 text-left"
          }`}
        >
          <p
            className={`mb-3 font-semibold uppercase text-muted-foreground ${
              tv ? "text-lg tracking-[0.3em]" : "text-xs tracking-[0.2em]"
            }`}
          >
            {t("rulesHeading")}
          </p>
          <p
            data-testid="round-rules-text"
            className={`whitespace-pre-line break-words ${
              tv ? TV_RULES_TEXT[tvRulesTextSize(rules)] : "text-base leading-relaxed"
            }`}
          >
            {rules}
          </p>
        </div>
      ) : (
        <p
          className={`font-heading uppercase tracking-widest text-muted-foreground ${
            tv ? "text-[length:min(2.25rem,4vh)]" : "text-lg"
          }`}
        >
          {t("getReady")}
        </p>
      )}
    </motion.section>
  );
}
