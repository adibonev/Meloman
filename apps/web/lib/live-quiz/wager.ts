import { z } from "zod";

// Betting ("Голям залог") questions: the captain sees the question, then
// sends a wager together with the answer in one submit. There is no
// separate betting phase in the game state machine, so a team that does
// not submit simply has no wager (= 0) and loses nothing.

/** Max wager the admin form pre-fills; the host can change it per question. */
export const DEFAULT_MAX_WAGER = 10;

/** Validates a captain's wager against the question's max. */
export function wagerSchema(maxWager: number) {
  return z.coerce
    .number()
    .int("wagerInvalid")
    .min(0, "wagerMin")
    .max(maxWager, "wagerMax");
}

/**
 * Points a wager is worth: a correct answer wins the wager, a wrong one
 * loses it, but a team's total never drops below 0. `scoreBefore` is the
 * team total before this answer counted — pass it (not the live total) so
 * a host override can recompute the same answer from scratch.
 *
 * The result is stored as the answer's points and can be negative.
 */
export function wagerPoints({
  wager,
  isCorrect,
  scoreBefore,
}: {
  wager: number;
  isCorrect: boolean;
  scoreBefore: number;
}): number {
  if (isCorrect) return wager;
  const loss = Math.min(wager, Math.max(0, scoreBefore));
  // `0 - loss`, not `-loss`: a zero loss must be 0, never -0.
  return 0 - loss;
}
