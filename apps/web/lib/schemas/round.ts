import { z } from "zod";
import { MEDIA_UPLOAD_KINDS } from "@/lib/media-upload";

export const ROUND_TYPES = ["standard", "mystery_artist", "final"] as const;

// Per-round cutoff applied AFTER the round ends. 0 means "no cutoff" —
// every currently-active team continues into the next round. The final
// round usually leaves this at 0 since there's no round after it.
export const ADVANCEMENT_TOP_N_MIN = 0;
export const ADVANCEMENT_TOP_N_MAX = 32;

// Guest-host final round (CLAUDE.md §3.1): the admin uploads a short MP4
// the host plays on the TV before the final questions. Kept modest and
// uploaded through the Server Action like audio — short intro clips fit
// well under the bumped body limit. Large clips are a documented
// post-launch upgrade to the signed-URL flow (lib/r2.ts, docs/backlog).
export const GUEST_VIDEO_ACCEPTED_MIME_TYPES = ["video/mp4"] as const;
// Uploaded straight to R2 from the browser, so no longer bound by the
// ~4.5 MB Vercel request cap; see lib/media-upload.ts.
export const GUEST_VIDEO_MAX_SIZE_BYTES = MEDIA_UPLOAD_KINDS.guestVideo.maxBytes;

// Round rules (stored as intro_slide_text): shown on the TV and every phone
// before the round's first question. Plain text, rendered as text (never as
// HTML); line breaks are kept. 500 characters still fits a TV slide at a
// size the back of the room can read.
export const ROUND_RULES_MAX_LENGTH = 500;

// Windows line endings become \n, and blank space around the text goes,
// so an empty-looking field saves as "no rules".
export function normalizeRoundRules(value: string): string | undefined {
  const text = value.replace(/\r\n?/g, "\n").trim();
  return text === "" ? undefined : text;
}

export const createRoundSchema = z.object({
  title: z.string().min(2, "titleMin").max(200, "titleMax"),
  roundType: z.enum(ROUND_TYPES),
  introSlideText: z
    .string()
    .max(ROUND_RULES_MAX_LENGTH, "descriptionMax")
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeRoundRules(value)
    ),
  advancementTopN: z.coerce
    .number()
    .int()
    .min(ADVANCEMENT_TOP_N_MIN, "advancementTopNMin")
    .max(ADVANCEMENT_TOP_N_MAX, "advancementTopNMax"),
  // true: each question shows alone first, the answers and the timer on the
  // host's next press. false: question and answers together. An audio clip
  // plays first either way. See lib/live-quiz/question-phase.ts. Left out,
  // a new round gets the database default (true) and an edit keeps it.
  questionFirst: z.boolean().optional(),
});

// Server Actions get the checkbox as the string "true" / "false"; anything
// else (missing included) keeps the default, question first.
export function questionFirstFromForm(value: FormDataEntryValue | null): boolean {
  return value !== "false";
}

export type CreateRoundInput = z.infer<typeof createRoundSchema>;
