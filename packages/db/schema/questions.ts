import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { rounds } from "./rounds";

export const questionTypeEnum = pgEnum("question_type", [
  "multiple_choice",
  "open_text",
  "audio",
  "image_reveal",
  "lyric_blank",
  "decade",
  // Question shown only as a row of emoji, answered as open text.
  "emoji",
  // Container of sub-questions (e.g. "Question 6" with 4 parts). Holds the
  // shared prompt and media; never played or answered itself.
  "block",
]);

// What `media_url` holds. Null on older rows, where the question type
// implies it (audio -> audio, image_reveal -> image).
export const mediaTypeEnum = pgEnum("media_type", ["image", "audio", "video"]);

export const questions = pgTable(
  "questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    orderIndex: integer("order_index").notNull(),
    questionType: questionTypeEnum("question_type").notNull(),
    questionText: text("question_text").notNull(),
    mediaUrl: text("media_url"),
    mediaType: mediaTypeEnum("media_type"),
    mediaSource: text("media_source"),
    mediaAttribution: text("media_attribution"),
    // Image-reveal questions only. Pixels of CSS blur applied during the
    // active window. Admin picks per question because every photo has a
    // different "guessability" — a tight portrait needs less blur than a
    // wide concert shot. Nullable so existing rows pre-migration keep
    // working with a sensible default.
    mediaBlurPx: integer("media_blur_px"),
    spotifyUri: text("spotify_uri"),
    youtubeUrl: text("youtube_url"),
    options: jsonb("options"),
    // Multiple choice only: one image URL per option, same order as
    // `options` (null where an option has no image). Kept apart from
    // `options` so every reader of the plain text options stays as is.
    optionImages: jsonb("option_images"),
    correctAnswer: jsonb("correct_answer").notNull(),
    acceptableAnswers: jsonb("acceptable_answers"),
    // Optional per-question localisation overlay. Base columns above
    // stay canonical (authored in the quiz's primary language); this
    // holds the *other* locale's text only. Shape:
    //   { en?: { questionText?, options?: string[], acceptableAnswers?: string[] } }
    // Nullable so every existing row keeps working untouched.
    translations: jsonb("translations"),
    timeLimitSeconds: integer("time_limit_seconds").notNull().default(20),
    pointsBase: integer("points_base").notNull().default(1),
    // A block question (e.g. "Question 6" with 4 sub-questions) is a parent
    // row that is never played itself; each sub-question is its own row
    // with its own timer, points and answer, so UNIQUE(team, question) and
    // the session state machine stay unchanged.
    parentQuestionId: uuid("parent_question_id").references(
      (): AnyPgColumn => questions.id,
      { onDelete: "cascade" }
    ),
    subIndex: integer("sub_index"),
    // Betting: the captain stakes 0..max_wager points with the answer.
    // Correct = +wager, wrong = -wager (never below 0 total).
    isWager: boolean("is_wager").notNull().default(false),
    maxWager: integer("max_wager"),
    // Open-text only: the host reviews every team's answer after the
    // round (and may give or take points) before the ranking is shown.
    adminReview: boolean("admin_review").notNull().default(false),
    // FK to stories.id will be added in Sprint 5 once the stories table exists.
    linkedStoryId: uuid("linked_story_id"),
  },
  (table) => [
    index("questions_round_idx").on(table.roundId),
    index("questions_parent_idx").on(table.parentQuestionId),
  ]
);

export type Question = typeof questions.$inferSelect;
export type NewQuestion = typeof questions.$inferInsert;
