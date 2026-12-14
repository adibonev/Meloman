import { notFound } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { questions, quizzes, rounds } from "@meloman/db/schema";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { EditRoundForm } from "./edit-form";
import { GuestVideoForm } from "./guest-video-form";
import { QuestionRowActions } from "./question-row-actions";
import { isEditableQuestionType } from "@/components/admin/question-edit";
import { QuestionTranslationEditor } from "./question-translation-editor";

export default async function AdminRoundDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string; roundId: string }>;
}) {
  const { locale, id, roundId } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("AdminEditRound");
  const tMedia = await getTranslations("AdminMedia");

  const [quiz] = await db
    .select({ id: quizzes.id, title: quizzes.title })
    .from(quizzes)
    .where(and(eq(quizzes.id, id), isNull(quizzes.deletedAt)))
    .limit(1);

  if (!quiz) notFound();

  const [round] = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.quizId, quiz.id)))
    .limit(1);

  if (!round) notFound();

  const roundQuestions = await db
    .select({
      id: questions.id,
      questionType: questions.questionType,
      questionText: questions.questionText,
      options: questions.options,
      acceptableAnswers: questions.acceptableAnswers,
      translations: questions.translations,
      orderIndex: questions.orderIndex,
      pointsBase: questions.pointsBase,
      timeLimitSeconds: questions.timeLimitSeconds,
      parentQuestionId: questions.parentQuestionId,
      subIndex: questions.subIndex,
      isWager: questions.isWager,
      maxWager: questions.maxWager,
      adminReview: questions.adminReview,
      mediaType: questions.mediaType,
    })
    .from(questions)
    .where(eq(questions.roundId, round.id))
    .orderBy(asc(questions.orderIndex), asc(questions.subIndex));

  // Sub-questions are listed under their block, not as rows of the round.
  const topLevel = roundQuestions.filter((q) => !q.parentQuestionId);
  const subQuestionsOf = (blockId: string) =>
    roundQuestions.filter((q) => q.parentQuestionId === blockId);

  type RoundQuestion = (typeof roundQuestions)[number];
  const questionRow = (
    question: RoundQuestion,
    label: string,
    canMoveUp: boolean,
    canMoveDown: boolean
  ) => (
    <>
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="font-heading text-lg text-muted-foreground tabular-nums">
          {label}
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-medium">{question.questionText}</p>
          <p className="text-xs text-muted-foreground">
            {[
              t(`questionTypes.${question.questionType}`),
              question.questionType !== "block" &&
                t("questionMeta", {
                  seconds: question.timeLimitSeconds,
                  points: question.pointsBase,
                }),
              question.mediaType &&
                t("mediaBadge", {
                  kind: tMedia(`kinds.${question.mediaType}`),
                }),
              question.isWager &&
                t("wagerBadge", { max: question.maxWager ?? 0 }),
              question.adminReview &&
                !question.isWager &&
                t("adminReviewBadge"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <QuestionRowActions
          quizId={quiz.id}
          roundId={round.id}
          questionId={question.id}
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          editHref={
            isEditableQuestionType(question.questionType)
              ? `/admin/quizzes/${quiz.id}/rounds/${round.id}/questions/${question.id}/edit`
              : null
          }
        />
      </div>
      {question.questionType !== "block" && (
        <QuestionTranslationEditor
          quizId={quiz.id}
          roundId={round.id}
          questionId={question.id}
          baseOptionCount={
            Array.isArray(question.options) ? question.options.length : 0
          }
          hasAcceptable={
            Array.isArray(question.acceptableAnswers) &&
            question.acceptableAnswers.length > 0
          }
          initial={
            question.translations &&
            typeof question.translations === "object" &&
            "en" in question.translations
              ? ((question.translations as { en?: unknown }).en as {
                  questionText?: string;
                  options?: string[];
                  acceptableAnswers?: string[];
                })
              : null
          }
        />
      )}
    </>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h1 className="font-heading text-3xl font-black tracking-wider uppercase">
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("forQuiz", { title: quiz.title })}
          </p>
        </div>
        <Link
          href={`/admin/quizzes/${quiz.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          {t("backToQuiz")}
        </Link>
      </div>

      <EditRoundForm
        quizId={quiz.id}
        roundId={round.id}
        defaultValues={{
          title: round.title,
          roundType: round.roundType,
          introSlideText: round.introSlideText ?? "",
          advancementTopN: round.advancementTopN ?? 0,
          questionFirst: round.questionFirst,
        }}
      />

      <GuestVideoForm
        quizId={quiz.id}
        roundId={round.id}
        roundType={round.roundType}
        hasGuestVideo={round.guestVideoUrl != null}
      />

      <section className="space-y-4 border-t border-border pt-8">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-xl uppercase tracking-wider">
            {t("questionsTitle")}
          </h2>
          <Link
            href={`/admin/quizzes/${quiz.id}/rounds/${round.id}/questions/new`}
            className={buttonVariants({ size: "sm" })}
          >
            {t("addQuestion")}
          </Link>
        </div>

        {topLevel.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("questionsEmpty")}</p>
        ) : (
          <ol className="space-y-2">
            {topLevel.map((question, idx) => {
              const label = String(idx + 1).padStart(2, "0");
              const subQuestions = subQuestionsOf(question.id);
              return (
                <li
                  key={question.id}
                  className="rounded-md border border-border bg-card"
                >
                  {questionRow(
                    question,
                    label,
                    idx > 0,
                    idx < topLevel.length - 1
                  )}
                  {question.questionType === "block" && (
                    <div className="space-y-2 border-t border-border px-4 py-3 pl-10">
                      {subQuestions.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          {t("subQuestionsEmpty")}
                        </p>
                      ) : (
                        <ol className="space-y-2">
                          {subQuestions.map((sub, subIdx) => (
                            <li
                              key={sub.id}
                              className="rounded-md border border-border bg-muted/20"
                            >
                              {questionRow(
                                sub,
                                `${label}.${subIdx + 1}`,
                                subIdx > 0,
                                subIdx < subQuestions.length - 1
                              )}
                            </li>
                          ))}
                        </ol>
                      )}
                      <Link
                        href={`/admin/quizzes/${quiz.id}/rounds/${round.id}/questions/new/multiple-choice?parent=${question.id}`}
                        className={buttonVariants({
                          size: "sm",
                          variant: "outline",
                        })}
                      >
                        {t("addSubQuestion")}
                      </Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
