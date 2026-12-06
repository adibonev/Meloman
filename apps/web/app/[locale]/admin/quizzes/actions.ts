"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { questions, quizzes, rounds } from "@meloman/db/schema";
import { auth } from "@/auth";
import { redirect } from "@/i18n/navigation";
import { XMAS_2026_TEMPLATE } from "@/lib/quiz-templates";

/**
 * Soft-delete a quiz: stamp deleted_at so it drops out of every list query
 * (which all filter `isNull(deletedAt)`) while the rows stay recoverable.
 * Sessions/rounds/questions are untouched.
 */
export async function deleteQuizAction(id: string) {
  const session = await auth();
  const role = session?.user?.role;
  if (role !== "admin" && role !== "super_admin") {
    return { errorKey: "forbidden" as const };
  }

  await db
    .update(quizzes)
    .set({ deletedAt: new Date() })
    .where(eq(quizzes.id, id));

  revalidatePath("/admin/quizzes");
  return { ok: true as const };
}

/**
 * "Create from template": a draft quiz with the template's rounds and empty
 * blocks, then open it. Rounds have no elimination (advancement_top_n null).
 */
export async function createQuizFromTemplateAction() {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user?.id || (role !== "admin" && role !== "super_admin")) {
    return { errorKey: "forbidden" as const };
  }

  const template = XMAS_2026_TEMPLATE;
  // neon-http has no transactions; a failure halfway leaves a draft quiz
  // with some rounds, which the admin can delete from the list.
  const [quiz] = await db
    .insert(quizzes)
    .values({
      title: template.title,
      description: template.description,
      creatorId: session.user.id,
    })
    .returning({ id: quizzes.id });

  for (const [roundIndex, roundTemplate] of template.rounds.entries()) {
    const [round] = await db
      .insert(rounds)
      .values({
        quizId: quiz.id,
        title: roundTemplate.title,
        orderIndex: roundIndex,
        introSlideText: roundTemplate.introSlideText,
        advancementTopN: null,
      })
      .returning({ id: rounds.id });

    const blocks = roundTemplate.blocks ?? [];
    if (blocks.length > 0) {
      await db.insert(questions).values(
        blocks.map((questionText, blockIndex) => ({
          roundId: round.id,
          questionType: "block" as const,
          questionText,
          correctAnswer: "",
          orderIndex: blockIndex,
        }))
      );
    }
  }

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quiz.id}`, locale });
}
