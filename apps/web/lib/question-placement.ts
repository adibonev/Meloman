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
