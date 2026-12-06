import { z } from "zod";

export const QUESTION_TYPES = [
  "multiple_choice",
  "open_text",
  "audio",
  "image_reveal",
  "lyric_blank",
  "decade",
  "emoji",
  "block",
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const MULTIPLE_CHOICE_OPTION_COUNT = 4;
export const MULTIPLE_CHOICE_CORRECT_INDEXES = [0, 1, 2, 3] as const;

const optionSchema = z
  .string()
  .min(1, "optionMin")
  .max(200, "optionMax");

export const createMultipleChoiceQuestionSchema = z.object({
  questionText: z.string().min(5, "questionTextMin").max(500, "questionTextMax"),
  options: z.tuple([optionSchema, optionSchema, optionSchema, optionSchema]),
  correctIndex: z.coerce
    .number()
    .int()
    .min(0, "correctIndexRange")
    .max(3, "correctIndexRange"),
  timeLimitSeconds: z.coerce
    .number()
    .int()
    .min(5, "timeLimitMin")
    .max(120, "timeLimitMax"),
  pointsBase: z.coerce
    .number()
    .int()
    .min(1, "pointsMin")
    .max(10, "pointsMax"),
});

export type CreateMultipleChoiceQuestionInput = z.infer<
  typeof createMultipleChoiceQuestionSchema
>;

// Open-text answers are matched server-side by `isCloseTextAnswer`
// (lib/live-quiz/grading.ts) against any entry in `acceptableAnswers`. The first entry doubles as the canonical
// answer shown on the host's reveal screen.
export const createOpenTextQuestionSchema = z.object({
  questionText: z.string().min(5, "questionTextMin").max(500, "questionTextMax"),
  acceptableAnswers: z
    .array(z.string().min(1, "answerMin").max(200, "answerMax"))
    .min(1, "answersMin")
    .max(20, "answersMax"),
  timeLimitSeconds: z.coerce
    .number()
    .int()
    .min(5, "timeLimitMin")
    .max(120, "timeLimitMax"),
  pointsBase: z.coerce
    .number()
    .int()
    .min(1, "pointsMin")
    .max(10, "pointsMax"),
});

export type CreateOpenTextQuestionInput = z.infer<
  typeof createOpenTextQuestionSchema
>;

// Audio upload limits. The question timer is separate: a shorter timer cuts
// playback early, while a longer timer leaves silence after the clip ends.
// The 6 MB cap gives buffer for variable bitrates.
export const AUDIO_MAX_DURATION_SECONDS = 30;
export const AUDIO_MAX_SIZE_BYTES = 6 * 1024 * 1024;
export const AUDIO_ACCEPTED_MIME_TYPES = ["audio/mpeg", "audio/mp3"] as const;

// Form-side payload (the audio file is validated separately in the action,
// since a Zod schema can't introspect a File's MIME / size cheaply on the
// client).
export const createAudioQuestionMetadataSchema = z.object({
  questionText: z.string().min(5, "questionTextMin").max(500, "questionTextMax"),
  acceptableAnswers: z
    .array(z.string().min(1, "answerMin").max(200, "answerMax"))
    .min(1, "answersMin")
    .max(20, "answersMax"),
  timeLimitSeconds: z.coerce
    .number()
    .int()
    .min(5, "timeLimitMin")
    .max(120, "timeLimitMax"),
  pointsBase: z.coerce
    .number()
    .int()
    .min(1, "pointsMin")
    .max(10, "pointsMax"),
});

export type CreateAudioQuestionMetadataInput = z.infer<
  typeof createAudioQuestionMetadataSchema
>;

// Image source values track copyright provenance per CLAUDE.md §4.7. The
// public display caption uses these labels; admins can pick "Other" for any
// non-standard source.
export const IMAGE_SOURCES = [
  "Wikipedia",
  "PressKit",
  "AlbumCover",
  "Other",
] as const;
export type ImageSource = (typeof IMAGE_SOURCES)[number];
export const IMAGE_SOURCES_REQUIRING_ATTRIBUTION: readonly ImageSource[] = [
  "Wikipedia",
  "PressKit",
];

export const IMAGE_MAX_SIZE_BYTES = 6 * 1024 * 1024;
export const IMAGE_ACCEPTED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

// Per-question blur amount for image reveal. 2px is "barely blurred" for
// already-cropped or low-detail photos; 80px is essentially opaque noise.
// Default 24px is a balanced value that hides facial details but keeps
// silhouette and palette readable.
export const IMAGE_BLUR_MIN_PX = 2;
export const IMAGE_BLUR_MAX_PX = 80;
export const IMAGE_BLUR_DEFAULT_PX = 24;

export const createImageRevealQuestionMetadataSchema = z
  .object({
    questionText: z
      .string()
      .min(5, "questionTextMin")
      .max(500, "questionTextMax"),
    acceptableAnswers: z
      .array(z.string().min(1, "answerMin").max(200, "answerMax"))
      .min(1, "answersMin")
      .max(20, "answersMax"),
    imageSource: z.enum(IMAGE_SOURCES),
    imageAttribution: z
      .string()
      .max(500, "attributionMax")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    blurPx: z.coerce
      .number()
      .int()
      .min(IMAGE_BLUR_MIN_PX, "blurMin")
      .max(IMAGE_BLUR_MAX_PX, "blurMax"),
    timeLimitSeconds: z.coerce
      .number()
      .int()
      .min(5, "timeLimitMin")
      .max(120, "timeLimitMax"),
    pointsBase: z.coerce
      .number()
      .int()
      .min(1, "pointsMin")
      .max(10, "pointsMax"),
  })
  .refine(
    (data) =>
      !IMAGE_SOURCES_REQUIRING_ATTRIBUTION.includes(data.imageSource) ||
      (data.imageAttribution !== undefined &&
        data.imageAttribution.length > 0),
    {
      message: "attributionRequired",
      path: ["imageAttribution"],
    }
  );

export type CreateImageRevealQuestionMetadataInput = z.infer<
  typeof createImageRevealQuestionMetadataSchema
>;

// Lyric Fill-in-the-blank: admin types lyrics with `___` placeholders and
// fills the missing words below. Scoring is per-word (1 point per correct
// blank, case-insensitive) — see CLAUDE.md §3.1 Type 5.
export const LYRIC_BLANK_PLACEHOLDER = "___";
export const LYRIC_BLANK_MIN_BLANKS = 1;
export const LYRIC_BLANK_MAX_BLANKS = 10;

// Counts non-overlapping occurrences of "___" in the lyric text.
export function countLyricBlanks(text: string): number {
  return (text.match(/___/g) ?? []).length;
}

export const createLyricBlankQuestionSchema = z
  .object({
    lyricText: z.string().min(10, "lyricMin").max(1000, "lyricMax"),
    answers: z
      .array(z.string().min(1, "answerMin").max(100, "answerMax"))
      .min(LYRIC_BLANK_MIN_BLANKS, "answersMinBlank")
      .max(LYRIC_BLANK_MAX_BLANKS, "answersMaxBlank"),
    timeLimitSeconds: z.coerce
      .number()
      .int()
      .min(5, "timeLimitMin")
      .max(120, "timeLimitMax"),
    pointsBase: z.coerce
      .number()
      .int()
      .min(1, "pointsMin")
      .max(10, "pointsMax"),
  })
  .refine(
    (data) => countLyricBlanks(data.lyricText) === data.answers.length,
    {
      message: "blanksCountMismatch",
      path: ["answers"],
    }
  );

export type CreateLyricBlankQuestionInput = z.infer<
  typeof createLyricBlankQuestionSchema
>;

// Decade / Year question. Admin enters the exact year; the decade is derived
// from it. Player guesses both at runtime — partial credit per CLAUDE.md
// §3.1 Type 6: decade = 1 × pointsBase, exact year = 2 × pointsBase
// (max 3 × pointsBase, since correct year implies correct decade).
// The upper bound is the current year: no song is from the future. Shared
// with the player-side schema (lib/schemas/play.ts) so the admin can't
// author an answer that players are not allowed to type.
export const DECADE_MIN_YEAR = 1900;
export const DECADE_MAX_YEAR = new Date().getFullYear();
// Decade buckets 1900, 1910, … up to the one holding the current year.
export const DECADE_MAX = Math.floor(DECADE_MAX_YEAR / 10) * 10;

export function decadeFromYear(year: number): number {
  return Math.floor(year / 10) * 10;
}

export const createDecadeQuestionSchema = z.object({
  questionText: z.string().min(5, "questionTextMin").max(500, "questionTextMax"),
  correctYear: z.coerce
    .number()
    .int()
    .min(DECADE_MIN_YEAR, "yearMin")
    .max(DECADE_MAX_YEAR, "yearMax"),
  timeLimitSeconds: z.coerce
    .number()
    .int()
    .min(5, "timeLimitMin")
    .max(120, "timeLimitMax"),
  pointsBase: z.coerce
    .number()
    .int()
    .min(1, "pointsMin")
    .max(10, "pointsMax"),
});

export type CreateDecadeQuestionInput = z.infer<
  typeof createDecadeQuestionSchema
>;

// Betting ("question with bet"): the captain stakes 0..maxWager points
// together with the answer. The host sets the maximum per question.
export const MAX_WAGER_DEFAULT = 10;
export const MAX_WAGER_LIMIT = 100;

export const wagerSettingsSchema = z.discriminatedUnion("isWager", [
  z.object({ isWager: z.literal(false) }),
  z.object({
    isWager: z.literal(true),
    maxWager: z.coerce
      .number()
      .int()
      .min(1, "maxWagerMin")
      .max(MAX_WAGER_LIMIT, "maxWagerMax"),
  }),
]);

export type WagerSettings = z.infer<typeof wagerSettingsSchema>;

// Emoji question: the prompt is only emoji (shown large), the answer is
// free text graded like open text. Letters are refused so the prompt can't
// spell the answer; digits stay allowed for keycaps such as "2️⃣".
export const EMOJI_MAX_LENGTH = 60;

export function isEmojiOnly(text: string): boolean {
  return /\p{Extended_Pictographic}/u.test(text) && !/\p{L}/u.test(text);
}

export const createEmojiQuestionSchema = z.object({
  emoji: z
    .string()
    .trim()
    .max(EMOJI_MAX_LENGTH, "emojiMax")
    .refine(isEmojiOnly, "emojiOnly"),
  acceptableAnswers: z
    .array(z.string().min(1, "answerMin").max(200, "answerMax"))
    .min(1, "answersMin")
    .max(20, "answersMax"),
  timeLimitSeconds: z.coerce
    .number()
    .int()
    .min(5, "timeLimitMin")
    .max(120, "timeLimitMax"),
  pointsBase: z.coerce
    .number()
    .int()
    .min(1, "pointsMin")
    .max(10, "pointsMax"),
});

export type CreateEmojiQuestionInput = z.infer<typeof createEmojiQuestionSchema>;

// Block: a container of sub-questions. Only its shared prompt is authored
// here; each sub-question is a normal multiple-choice row under it.
export const createBlockQuestionSchema = z.object({
  questionText: z.string().min(5, "questionTextMin").max(500, "questionTextMax"),
});

// Defaults for a block's sub-questions (plan: 4 × 10 s, 2 points each).
export const SUB_QUESTION_DEFAULT_SECONDS = 10;
export const SUB_QUESTION_DEFAULT_POINTS = 2;
