import { notFound } from "next/navigation";
import { and, count, eq, isNull } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { questions, quizzes, rounds } from "@meloman/db/schema";
import { Link } from "@/i18n/navigation";
import {
  SUB_QUESTION_DEFAULT_POINTS,
  SUB_QUESTION_DEFAULT_SECONDS,
} from "@/lib/schemas/question";
import { MultipleChoiceForm } from "./multiple-choice-form";

export default async function NewMultipleChoiceQuestionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string; roundId: string }>;
  // ?parent=<blockId> makes this a sub-question of that block.
  searchParams: Promise<{ parent?: string }>;
}) {
  const { locale, id, roundId } = await params;
  const { parent: parentId } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("AdminNewQuestion");

  const [parent] = await db
    .select({
      quizId: quizzes.id,
      quizTitle: quizzes.title,
      roundId: rounds.id,
      roundTitle: rounds.title,
    })
    .from(rounds)
    .innerJoin(quizzes, eq(quizzes.id, rounds.quizId))
    .where(
      and(
        eq(rounds.id, roundId),
        eq(rounds.quizId, id),
        isNull(quizzes.deletedAt)
      )
    )
    .limit(1);

  if (!parent) notFound();

  const block = parentId ? await findBlock(parentId, parent.roundId) : null;
  if (parentId && !block) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h1 className="font-heading text-3xl font-black tracking-wider uppercase">
            {block ? t("titleSubQuestion") : t("titleMultipleChoice")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("forRound", {
              quiz: parent.quizTitle,
              round: parent.roundTitle,
            })}
          </p>
          {block && (
            <p className="text-sm text-muted-foreground">
              {t("subQuestionFor", {
                index: block.subCount + 1,
                block: block.questionText,
              })}
            </p>
          )}
        </div>
        <Link
          href={
            block
              ? `/admin/quizzes/${parent.quizId}/rounds/${parent.roundId}`
              : `/admin/quizzes/${parent.quizId}/rounds/${parent.roundId}/questions/new`
          }
          className="text-sm text-muted-foreground hover:underline"
        >
          {block ? t("backToRound") : t("backToChooser")}
        </Link>
      </div>

      <MultipleChoiceForm
        quizId={parent.quizId}
        roundId={parent.roundId}
        parentQuestionId={block?.id ?? null}
        {...(block && {
          defaultTimeLimitSeconds: SUB_QUESTION_DEFAULT_SECONDS,
          defaultPointsBase: SUB_QUESTION_DEFAULT_POINTS,
        })}
      />
    </div>
  );
}

async function findBlock(blockId: string, roundId: string) {
  // A malformed id would make Postgres throw on the uuid cast.
  if (!/^[0-9a-f-]{36}$/i.test(blockId)) return null;
  const [block] = await db
    .select({ id: questions.id, questionText: questions.questionText })
    .from(questions)
    .where(
      and(
        eq(questions.id, blockId),
        eq(questions.roundId, roundId),
        eq(questions.questionType, "block")
      )
    )
    .limit(1);
  if (!block) return null;
  const [{ subCount }] = await db
    .select({ subCount: count() })
    .from(questions)
    .where(eq(questions.parentQuestionId, blockId));
  return { ...block, subCount };
}
