import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { answers, quizzes, teams } from "@meloman/db/schema";
import { Link } from "@/i18n/navigation";
import { LiveHost } from "../live-host";
import {
  correctAnswerLabel,
  questionMaxPoints,
} from "@/lib/live-quiz/block-reveal";
import {
  formatSubmittedAnswer,
  isReviewableQuestion,
  reviewOpen,
} from "@/lib/live-quiz/answer-review";
import {
  loadPendingReviewDeltas,
  loadPlayOrder,
  loadReviewHistory,
} from "@/lib/live-quiz/answer-review-service";
import { ReviewAnswerControls } from "./review-answer-controls";
import { loadReviewSession } from "./review-session";

function stringOptions(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function timeLabel(date: Date, locale: string): string {
  return date.toLocaleTimeString(locale === "bg" ? "bg-BG" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Sofia",
  });
}

// Answer review for the round just played (or an earlier one), made for
// the host's phone: every team's answer to every question, what the
// grader decided, and point buttons while the intermission is up.
export default async function RoundReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; code: string }>;
  searchParams: Promise<{ round?: string }>;
}) {
  const { locale, code } = await params;
  const { round: roundParam } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("RoundBreak");

  const access = await loadReviewSession(code);
  if ("errorKey" in access) {
    if (access.errorKey === "notFound") notFound();
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {t("reviewForbidden")}
        </p>
      </div>
    );
  }
  const { session } = access;
  const upper = session.joinCode;

  const [quiz] = await db
    .select({ title: quizzes.title })
    .from(quizzes)
    .where(eq(quizzes.id, session.quizId))
    .limit(1);

  // Questions played so far: up to the one the session is on.
  const order = await loadPlayOrder(session.quizId);
  const currentIndex = session.currentQuestionId
    ? order.findIndex((q) => q.id === session.currentQuestionId)
    : -1;
  // "Question N" as numbered in its round (sub-questions count apart).
  const perRound = new Map<string, number>();
  const numberInRound = new Map(
    order.map((q) => {
      const n = (perRound.get(q.roundId) ?? 0) + 1;
      perRound.set(q.roundId, n);
      return [q.id, n];
    })
  );
  // Only the open questions the admin ticked for review.
  const played = (
    session.status === "lobby" ? [] : order.slice(0, currentIndex + 1)
  ).filter(isReviewableQuestion);

  const playedRounds = played.reduce<{ id: string; title: string }[]>(
    (acc, q) =>
      acc.some((r) => r.id === q.roundId)
        ? acc
        : [...acc, { id: q.roundId, title: q.roundTitle }],
    []
  );
  const selectedRoundId =
    playedRounds.find((r) => r.id === roundParam)?.id ??
    playedRounds.at(-1)?.id ??
    null;
  const roundQuestions = played.filter((q) => q.roundId === selectedRoundId);

  const sessionTeams = await db
    .select({
      id: teams.id,
      name: teams.name,
      color: teams.color,
      avatarEmoji: teams.avatarEmoji,
      totalScore: teams.totalScore,
    })
    .from(teams)
    .where(eq(teams.sessionId, session.id))
    .orderBy(asc(teams.joinedAt));

  const roundAnswers =
    roundQuestions.length > 0 && sessionTeams.length > 0
      ? await db
          .select({
            id: answers.id,
            teamId: answers.teamId,
            questionId: answers.questionId,
            submittedAnswer: answers.submittedAnswer,
            pointsAwarded: answers.pointsAwarded,
          })
          .from(answers)
          .innerJoin(teams, eq(teams.id, answers.teamId))
          .where(
            and(
              eq(teams.sessionId, session.id),
              inArray(
                answers.questionId,
                roundQuestions.map((q) => q.id)
              )
            )
          )
      : [];
  const answerByKey = new Map(
    roundAnswers.map((a) => [`${a.questionId}:${a.teamId}`, a])
  );

  const history = await loadReviewHistory(roundAnswers.map((a) => a.id));
  const historyByAnswer = history.reduce<Record<string, typeof history>>(
    (acc, row) => {
      (acc[row.answerId] ??= []).push(row);
      return acc;
    },
    {}
  );

  // Totals players can't see yet: every change made in this intermission,
  // in any round.
  const pending = await loadPendingReviewDeltas(session.id, session.status);

  const editable = reviewOpen(session);

  return (
    <div className="mx-auto max-w-lg space-y-5 px-3 pb-24 pt-6">
      <header className="space-y-1">
        <Link
          href={`/host/${upper}`}
          className="inline-block text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground"
        >
          {t("reviewBack")}
        </Link>
        <h1 className="font-heading text-2xl font-black uppercase tracking-wider">
          {t("reviewTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">{quiz?.title}</p>
      </header>

      <p
        className={`rounded-md px-3 py-2 text-sm ${
          editable
            ? "border border-amber-400/50 bg-amber-400/10"
            : "bg-muted/40 text-muted-foreground"
        }`}
      >
        {editable ? t("reviewOpenHint") : t("reviewClosedHint")}
      </p>

      {playedRounds.length > 1 && (
        <nav className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          {playedRounds.map((round) => (
            <Link
              key={round.id}
              href={`/host/${upper}/review?round=${round.id}`}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
                round.id === selectedRoundId
                  ? "border-foreground bg-foreground text-background"
                  : "border-border"
              }`}
            >
              {round.title}
            </Link>
          ))}
        </nav>
      )}

      {roundQuestions.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {t("reviewNothing")}
        </p>
      ) : (
        <ol className="space-y-4">
          {roundQuestions.map((question) => {
            const options = stringOptions(question.options);
            const maxPoints = questionMaxPoints(
              question.questionType,
              question.pointsBase,
              question.correctAnswer
            );
            const correct = correctAnswerLabel(
              question.questionType,
              question.correctAnswer,
              options
            );
            return (
              <li
                key={question.id}
                className="space-y-3 rounded-md border border-border bg-card px-3 py-4"
              >
                <div className="space-y-1">
                  <p className="text-xs uppercase tracking-widest text-muted-foreground">
                    {t("reviewQuestionLabel", {
                      number: numberInRound.get(question.id) ?? 0,
                    })}
                    {" · "}
                    {t("reviewMaxPoints", { points: maxPoints })}
                  </p>
                  <p className="font-medium">{question.questionText}</p>
                  {correct && (
                    <p className="text-sm text-emerald-400">
                      {t("reviewCorrectAnswer", { answer: correct })}
                    </p>
                  )}
                </div>

                <ul className="divide-y divide-border">
                  {sessionTeams.map((team) => {
                    const answer = answerByKey.get(`${question.id}:${team.id}`);
                    const rows = answer ? (historyByAnswer[answer.id] ?? []) : [];
                    const autoPoints = rows[0]?.oldPoints ?? answer?.pointsAwarded;
                    return (
                      <li key={team.id} className="space-y-2 py-3">
                        <div className="flex items-start gap-2">
                          <span aria-hidden className="text-lg leading-6">
                            {team.avatarEmoji}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              className="truncate text-sm font-semibold"
                              style={{ color: team.color }}
                            >
                              {team.name}
                            </p>
                            <p className="break-words text-base">
                              {answer ? (
                                formatSubmittedAnswer(
                                  question.questionType,
                                  answer.submittedAnswer,
                                  options
                                )
                              ) : (
                                <span className="text-muted-foreground">
                                  {t("reviewNoAnswer")}
                                </span>
                              )}
                            </p>
                            {answer && (
                              <p className="text-xs text-muted-foreground">
                                {rows.length > 0
                                  ? t("reviewAutoWas", { points: autoPoints ?? 0 })
                                  : t("reviewAuto")}
                              </p>
                            )}
                            {rows.map((row, i) => (
                              <p
                                key={i}
                                className="text-xs text-amber-300"
                              >
                                {t("reviewHistoryRow", {
                                  from: row.oldPoints,
                                  to: row.newPoints,
                                  who: row.reviewerName ?? "—",
                                  time: timeLabel(row.createdAt, locale),
                                })}
                              </p>
                            ))}
                          </div>
                          {answer && (
                            <span
                              className={`shrink-0 rounded-md px-2 py-1 font-heading text-lg font-black tabular-nums ${
                                answer.pointsAwarded > 0
                                  ? "bg-emerald-500/15 text-emerald-400"
                                  : answer.pointsAwarded < 0
                                    ? "bg-destructive/15 text-destructive"
                                    : "bg-muted/40 text-muted-foreground"
                              }`}
                            >
                              {answer.pointsAwarded > 0
                                ? `+${answer.pointsAwarded}`
                                : answer.pointsAwarded}
                            </span>
                          )}
                        </div>
                        {answer && editable && (
                          <ReviewAnswerControls
                            code={upper}
                            answerId={answer.id}
                            maxPoints={maxPoints}
                            points={answer.pointsAwarded}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ol>
      )}

      <section className="space-y-2 rounded-md border border-border bg-card px-3 py-4">
        <h2 className="text-xs uppercase tracking-widest text-muted-foreground">
          {t("reviewTotalsTitle")}
        </h2>
        <ul className="space-y-1 text-sm">
          {[...sessionTeams]
            .sort((a, b) => b.totalScore - a.totalScore)
            .map((team) => {
              const delta = pending.get(team.id) ?? 0;
              return (
                <li key={team.id} className="flex items-center gap-2">
                  <span aria-hidden>{team.avatarEmoji}</span>
                  <span className="min-w-0 flex-1 truncate">{team.name}</span>
                  {delta !== 0 && (
                    <span className="text-xs text-amber-300">
                      {t("reviewPendingDelta", {
                        delta: delta > 0 ? `+${delta}` : String(delta),
                      })}
                    </span>
                  )}
                  <span className="font-heading font-black tabular-nums">
                    {team.totalScore}
                  </span>
                </li>
              );
            })}
        </ul>
      </section>

      <LiveHost code={upper} />
    </div>
  );
}
