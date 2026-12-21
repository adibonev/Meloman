import { notFound } from "next/navigation";
import { and, count, eq, isNull } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { answers, questions, quizzes, rounds } from "@meloman/db/schema";
import { Link } from "@/i18n/navigation";
import {
  isEditableQuestionType,
  type SavedMedia,
} from "@/components/admin/question-edit";
import { DEFAULT_MAX_WAGER } from "@/lib/live-quiz/wager";
import {
  optionImageKeys,
  questionMedia,
} from "@/lib/live-quiz/question-media";
import { getDownloadUrl } from "@/lib/r2";
import { AudioForm } from "../../new/audio/audio-form";
import { BlockForm } from "../../new/block/block-form";
import { DecadeForm } from "../../new/decade/decade-form";
import { EmojiForm } from "../../new/emoji/emoji-form";
import { MultipleChoiceForm } from "../../new/multiple-choice/multiple-choice-form";
import { OpenTextForm } from "../../new/open-text/open-text-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function signed(key: string): Promise<string | null> {
  try {
    return await getDownloadUrl(key);
  } catch (err) {
    console.error("R2 signed URL failed (question edit):", err);
    return null;
  }
}

function optionText(option: unknown): string {
  if (typeof option === "string") return option;
  if (option && typeof option === "object" && "text" in option) {
    return String((option as { text: unknown }).text ?? "");
  }
  return "";
}

export default async function EditQuestionPage({
  params,
}: {
  params: Promise<{
    locale: string;
    id: string;
    roundId: string;
    questionId: string;
  }>;
}) {
  const { locale, id, roundId, questionId } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("AdminNewQuestion");
  // A malformed id would make Postgres throw on the uuid cast.
  if (!UUID.test(questionId)) notFound();

  const [row] = await db
    .select({
      question: questions,
      quizTitle: quizzes.title,
      roundTitle: rounds.title,
    })
    .from(questions)
    .innerJoin(rounds, eq(rounds.id, questions.roundId))
    .innerJoin(quizzes, eq(quizzes.id, rounds.quizId))
    .where(
      and(
        eq(questions.id, questionId),
        eq(rounds.id, roundId),
        eq(rounds.quizId, id),
        isNull(quizzes.deletedAt)
      )
    )
    .limit(1);
  if (!row || !isEditableQuestionType(row.question.questionType)) notFound();
  const q = row.question;

  const [{ answerCount }] = await db
    .select({ answerCount: count() })
    .from(answers)
    .where(eq(answers.questionId, q.id));

  const own = questionMedia(q);
  const media: SavedMedia = own
    ? {
        value: {
          key: own.key,
          type: own.kind,
          blurPx: own.kind === "image" ? q.mediaBlurPx : null,
        },
        previewUrl: await signed(own.key),
      }
    : null;

  const answerLines = (
    Array.isArray(q.acceptableAnswers) ? q.acceptableAnswers : []
  )
    .map(String)
    .join("\n");
  const textValues = {
    questionText: q.questionText,
    acceptableAnswersText: answerLines,
    timeLimitSeconds: q.timeLimitSeconds,
    pointsBase: q.pointsBase,
  };

  let form: React.ReactNode;
  switch (q.questionType) {
    case "open_text":
      form = (
        <OpenTextForm
          quizId={id}
          roundId={roundId}
          edit={{
            questionId: q.id,
            values: textValues,
            media,
            wager: {
              isWager: q.isWager,
              maxWager: q.maxWager ?? DEFAULT_MAX_WAGER,
            },
            adminReview: q.adminReview,
          }}
        />
      );
      break;
    case "audio":
      form = (
        <AudioForm
          quizId={id}
          roundId={roundId}
          edit={{
            questionId: q.id,
            values: textValues,
            audioKey: q.mediaUrl ?? "",
            audioPreviewUrl: q.mediaUrl ? await signed(q.mediaUrl) : null,
            adminReview: q.adminReview,
          }}
        />
      );
      break;
    case "multiple_choice": {
      const options = Array.isArray(q.options) ? q.options : [];
      const keys = optionImageKeys(q.optionImages);
      const optionImages: SavedMedia[] = await Promise.all(
        [0, 1, 2, 3].map(async (i) => {
          const key = keys[i];
          return key
            ? {
                value: { key, type: "image" as const },
                previewUrl: await signed(key),
              }
            : null;
        })
      );
      form = (
        <MultipleChoiceForm
          quizId={id}
          roundId={roundId}
          parentQuestionId={q.parentQuestionId}
          edit={{
            questionId: q.id,
            values: {
              questionText: q.questionText,
              options: [
                optionText(options[0]),
                optionText(options[1]),
                optionText(options[2]),
                optionText(options[3]),
              ],
              correctIndex: Number(q.correctAnswer) || 0,
              timeLimitSeconds: q.timeLimitSeconds,
              pointsBase: q.pointsBase,
            },
            media,
            optionImages,
          }}
        />
      );
      break;
    }
    case "decade":
      form = (
        <DecadeForm
          quizId={id}
          roundId={roundId}
          edit={{
            questionId: q.id,
            values: {
              questionText: q.questionText,
              correctYear: Number(q.correctAnswer),
              timeLimitSeconds: q.timeLimitSeconds,
              pointsBase: q.pointsBase,
            },
            media,
          }}
        />
      );
      break;
    case "emoji":
      form = (
        <EmojiForm
          quizId={id}
          roundId={roundId}
          edit={{
            questionId: q.id,
            values: {
              emoji: q.questionText,
              acceptableAnswersText: answerLines,
              timeLimitSeconds: q.timeLimitSeconds,
              pointsBase: q.pointsBase,
            },
          }}
        />
      );
      break;
    case "block":
      form = (
        <BlockForm
          quizId={id}
          roundId={roundId}
          edit={{
            questionId: q.id,
            values: { questionText: q.questionText },
            media,
          }}
        />
      );
      break;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h1 className="font-heading text-3xl font-black tracking-wider uppercase">
            {t("titleEdit")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("forRound", { quiz: row.quizTitle, round: row.roundTitle })}
            {" · "}
            {t(`types.${q.questionType}.name`)}
          </p>
        </div>
        <Link
          href={`/admin/quizzes/${id}/rounds/${roundId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          {t("backToRound")}
        </Link>
      </div>

      {answerCount > 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          {t("editAnswersWarning", { count: answerCount })}
        </p>
      )}

      {form}
    </div>
  );
}
