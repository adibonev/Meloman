import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@meloman/db";
import { questions, quizzes, rounds } from "@meloman/db/schema";
import { auth } from "@/auth";
import { wagerSettingsSchema, type WagerSettings } from "@/lib/schemas/question";

export type AdminCheckError = "unauthorized" | "forbidden";

/** Question forms are for admins only. Returns the error key, or null. */
export async function questionAdminError(): Promise<AdminCheckError | null> {
  const session = await auth();
  if (!session?.user?.id) return "unauthorized";
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return "forbidden";
  }
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QuestionPlacement = {
  orderIndex: number;
  parentQuestionId: string | null;
  subIndex: number | null;
};

/**
 * Where a new question goes in the round: at the end of the round, or,
 * with `parentId`, as the next sub-question of that block. A sub-question
 * takes its block's order index, so moving the block moves all of it.
 */
export async function placeNewQuestion(
  quizId: string,
  roundId: string,
  parentId: string | null
): Promise<QuestionPlacement | "roundNotFound" | "blockNotFound"> {
  const [round] = await db
    .select({ id: rounds.id })
    .from(rounds)
    .innerJoin(quizzes, eq(quizzes.id, rounds.quizId))
    .where(
      and(
        eq(rounds.id, roundId),
        eq(rounds.quizId, quizId),
        isNull(quizzes.deletedAt)
      )
    )
    .limit(1);
  if (!round) return "roundNotFound";

  if (parentId) {
    // A malformed id would make Postgres throw on the uuid cast.
    if (!UUID.test(parentId)) return "blockNotFound";
    const [block] = await db
      .select({ orderIndex: questions.orderIndex })
      .from(questions)
      .where(
        and(
          eq(questions.id, parentId),
          eq(questions.roundId, roundId),
          eq(questions.questionType, "block")
        )
      )
      .limit(1);
    if (!block) return "blockNotFound";

    const [{ maxSub }] = await db
      .select({ maxSub: sql<number | null>`max(${questions.subIndex})` })
      .from(questions)
      .where(eq(questions.parentQuestionId, parentId));
    return {
      orderIndex: block.orderIndex,
      parentQuestionId: parentId,
      subIndex: (maxSub ?? 0) + 1,
    };
  }

  const [{ maxOrder }] = await db
    .select({ maxOrder: sql<number | null>`max(${questions.orderIndex})` })
    .from(questions)
    .where(eq(questions.roundId, roundId));
  return {
    orderIndex: maxOrder === null ? 0 : maxOrder + 1,
    parentQuestionId: null,
    subIndex: null,
  };
}

type QuestionType = (typeof questions.$inferInsert)["questionType"];

/** What a question form stores, apart from where the question sits. */
export type QuestionContent = Omit<
  typeof questions.$inferInsert,
  "id" | "roundId" | "questionType" | "orderIndex" | "parentQuestionId" | "subIndex"
>;

export type EditedQuestion = {
  id: string;
  mediaUrl: string | null;
  optionImages: unknown;
};

/**
 * The question a form edits (its `questionId` field), checked to be of
 * this type in this round of a quiz that isn't deleted. Null when the
 * form makes a new question.
 */
export async function editedQuestion(
  quizId: string,
  roundId: string,
  formData: FormData,
  type: QuestionType
): Promise<EditedQuestion | null | "questionNotFound"> {
  const id = formData.get("questionId");
  if (!id) return null;
  if (typeof id !== "string" || !UUID.test(id)) return "questionNotFound";
  const [row] = await db
    .select({
      id: questions.id,
      mediaUrl: questions.mediaUrl,
      optionImages: questions.optionImages,
    })
    .from(questions)
    .innerJoin(rounds, eq(rounds.id, questions.roundId))
    .innerJoin(quizzes, eq(quizzes.id, rounds.quizId))
    .where(
      and(
        eq(questions.id, id),
        eq(questions.questionType, type),
        eq(rounds.id, roundId),
        eq(rounds.quizId, quizId),
        isNull(quizzes.deletedAt)
      )
    )
    .limit(1);
  return row ?? "questionNotFound";
}

/**
 * Stores a question form: updates the edited question in place (it keeps
 * its type and position), or adds a new one at the end of the round or,
 * with `parentId`, of that block.
 */
export async function saveQuestion(
  quizId: string,
  roundId: string,
  edited: EditedQuestion | null,
  parentId: string | null,
  type: QuestionType,
  content: QuestionContent
): Promise<"roundNotFound" | "blockNotFound" | null> {
  if (edited) {
    await db.update(questions).set(content).where(eq(questions.id, edited.id));
    return null;
  }
  const placement = await placeNewQuestion(quizId, roundId, parentId);
  if (typeof placement === "string") return placement;
  await db
    .insert(questions)
    .values({ roundId, questionType: type, ...placement, ...content });
  return null;
}

/** The `isWager` + `maxWager` fields of a question form. */
export function readWagerSettings(formData: FormData): WagerSettings | null {
  const parsed = wagerSettingsSchema.safeParse({
    isWager: formData.get("isWager") === "true",
    maxWager: formData.get("maxWager") ?? undefined,
  });
  return parsed.success ? parsed.data : null;
}

/** Columns to store for wager settings. */
export function wagerColumns(settings: WagerSettings) {
  return settings.isWager
    ? { isWager: true, maxWager: settings.maxWager }
    : { isWager: false, maxWager: null };
}
