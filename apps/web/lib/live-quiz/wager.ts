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
 * Highest stake a team may pick: the question's max, but never more than
 * the points the team has (Adi's rule since 2026-12: a team with 3 points
 * can stake at most 3, a team with 0 can only stake 0).
 */
export function wagerCap(maxWager: number, teamScore: number): number {
  return Math.max(0, Math.min(maxWager, Math.floor(teamScore)));
}

/**
 * Up to this many stakes (0..cap) the phone shows one button per stake;
 * above it a number field, so a max of 100 does not become 101 buttons.
 */
export const WAGER_BUTTON_LIMIT = 20;

/**
 * The phone's wager state is a string ("" until the captain picks one).
 * Returns the stake when it is a valid pick for this cap, else null, so
 * the answer can't be sent without a deliberate wager.
 */
export function pickedWager(value: string, cap: number): number | null {
  if (value.trim() === "") return null;
  const parsed = wagerSchema(cap).safeParse(value);
  return parsed.success ? parsed.data : null;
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
