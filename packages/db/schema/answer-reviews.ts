import {
  boolean,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { answers } from "./answers";
import { gameSessions } from "./game-sessions";
import { teams } from "./teams";
import { users } from "./users";

// Audit trail of manual re-scoring during a round break: one row per
// answer whose points or correctness changed (the answer the host edited,
// plus any later betting answer of the same team that was re-scored
// because its stake depends on the score before it).
//
// `publishedAt` stays null while the intermission is up: players and the
// TV are shown totals without these deltas until the host ends the
// intermission, which stamps every pending row of the session.
export const answerReviews = pgTable(
  "answer_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    answerId: uuid("answer_id")
      .notNull()
      .references(() => answers.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    // Who made the change; kept as null if that account is deleted.
    reviewerId: uuid("reviewer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    oldPoints: integer("old_points").notNull(),
    newPoints: integer("new_points").notNull(),
    oldIsCorrect: boolean("old_is_correct").notNull(),
    newIsCorrect: boolean("new_is_correct").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [
    index("answer_reviews_session_idx").on(table.sessionId),
    index("answer_reviews_answer_idx").on(table.answerId),
  ]
);

export type AnswerReview = typeof answerReviews.$inferSelect;
export type NewAnswerReview = typeof answerReviews.$inferInsert;
