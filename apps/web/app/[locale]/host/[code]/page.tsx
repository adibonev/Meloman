import { notFound } from "next/navigation";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@meloman/db";
import {
  answers,
  gameSessions,
  questions,
  quizzes,
  teamMembers,
  teams,
  users,
} from "@meloman/db/schema";
import { auth } from "@/auth";
import { Link } from "@/i18n/navigation";
import { getRequestOrigin } from "@/lib/origin";
import { JoinQr } from "@/components/live/join-qr";
import { QuizTheme } from "@/components/quiz-theme";
import { TimerCountdown } from "@/components/live/timer-countdown";
import {
  AnswerOverridePanel,
  type SubmittedAnswerRow,
} from "./answer-override-panel";
import { AutoRevealOnTimeout } from "./auto-reveal-on-timeout";
import { loadBlockReveal } from "@/lib/live-quiz/block-results";
import { loadRoundInfo } from "@/lib/live-quiz/round-info";
import { RoundIntro } from "@/components/live/round-intro";
import { LiveHost } from "./live-host";
import { HostControls } from "./host-controls";
import { ScoreAdjustPanel } from "./score-adjust-panel";
import { setPublicEventAction } from "./public-event-actions";

// Date → "YYYY-MM-DDTHH:mm" for <input type="datetime-local">. We use
// UTC parts so it round-trips with the timeZone-less display on /events
// (the wall-clock the host typed is the wall-clock shown back).
function toDateTimeLocal(value: Date | string | null): string {
  if (value === null) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16);
}

function getStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function getCorrectAnswerLabel(
  questionType: string,
  correctAnswer: unknown,
  options: string[]
): string | null {
  if (
    questionType === "multiple_choice" &&
    typeof correctAnswer === "number"
  ) {
    return options[correctAnswer] ?? null;
  }
  if (typeof correctAnswer === "string") return correctAnswer;
  if (typeof correctAnswer === "number") return String(correctAnswer);
  if (Array.isArray(correctAnswer)) {
    return correctAnswer
      .filter((item): item is string | number => {
        return typeof item === "string" || typeof item === "number";
      })
      .map(String)
      .join(", ");
  }
  return null;
}

function getMaxPoints(
  questionType: string,
  pointsBase: number,
  correctAnswer: unknown
): number {
  if (questionType === "lyric_blank") {
    return Math.max(1, getStringArray(correctAnswer).length) * pointsBase;
  }
  if (questionType === "decade") return pointsBase * 3;
  return pointsBase;
}

export default async function HostLobbyPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("HostLobby");
  const te = await getTranslations("Events");
  const tRules = await getTranslations("RoundRules");

  const session = await auth();
  if (!session?.user?.id) notFound();

  const upper = code.toUpperCase();
  const joinUrl = `${await getRequestOrigin()}/play/${upper}`;

  const [row] = await db
    .select({
      sessionId: gameSessions.id,
      hostId: gameSessions.hostId,
      status: gameSessions.status,
      pausedFromStatus: gameSessions.pausedFromStatus,
      publicEvent: gameSessions.publicEvent,
      venue: gameSessions.venue,
      scheduledStartAt: gameSessions.scheduledStartAt,
      scheduledEndAt: gameSessions.scheduledEndAt,
      quizId: quizzes.id,
      quizTitle: quizzes.title,
      quizTheme: quizzes.theme,
      currentQuestionId: gameSessions.currentQuestionId,
      questionEndsAt: gameSessions.questionEndsAt,
      serverNowMs:
        sql<number>`(extract(epoch from now()) * 1000)::double precision`.mapWith(
          Number
        ),
    })
    .from(gameSessions)
    .innerJoin(quizzes, eq(quizzes.id, gameSessions.quizId))
    .where(eq(gameSessions.joinCode, upper))
    .limit(1);

  if (!row) notFound();

  const isHost = row.hostId === session.user.id;

  // Roster — load teams + members in two queries; group on the server side
  // so the JSX stays simple.
  const allTeams = await db
    .select({
      id: teams.id,
      name: teams.name,
      color: teams.color,
      avatarEmoji: teams.avatarEmoji,
      captainUserId: teams.captainUserId,
      totalScore: teams.totalScore,
      isActive: teams.isActive,
    })
    .from(teams)
    .where(eq(teams.sessionId, row.sessionId))
    .orderBy(asc(teams.joinedAt));
  // Anyone signed in may open this page, but only the host sees live
  // totals: points are added as teams answer, so for everyone else a
  // moving score would give the open question (or block) away.
  const sessionTeams = isHost
    ? allTeams
    : (
        await loadBlockReveal({
          sessionId: row.sessionId,
          status: row.status,
          pausedFromStatus: row.pausedFromStatus,
          currentQuestionId: row.currentQuestionId,
          locale,
        })
      ).maskScores(allTeams);

  // Cutoff has run if at least one team has been deactivated. Lets the
  // UI distinguish "no cutoff yet" (all teams equal) from "post-cutoff"
  // (badges visible).
  const cutoffApplied = sessionTeams.some((tm) => !tm.isActive);

  const allMembers =
    sessionTeams.length > 0
      ? await db
          .select({
            id: teamMembers.id,
            teamId: teamMembers.teamId,
            userId: teamMembers.userId,
            anonymousName: teamMembers.anonymousName,
            displayName: users.displayName,
          })
          .from(teamMembers)
          .leftJoin(users, eq(users.id, teamMembers.userId))
          .where(
            inArray(
              teamMembers.teamId,
              sessionTeams.map((tm) => tm.id)
            )
          )
          .orderBy(asc(teamMembers.joinedAt))
      : [];

  const membersByTeam = allMembers.reduce<Record<string, typeof allMembers>>(
    (acc, m) => {
      if (!acc[m.teamId]) acc[m.teamId] = [];
      acc[m.teamId].push(m);
      return acc;
    },
    {}
  );

  const totalPlayers = allMembers.length;

  // Round rules slide (status round_intro): the coming round.
  const introRound =
    row.status === "round_intro"
      ? await loadRoundInfo({
          quizId: row.quizId,
          status: row.status,
          currentQuestionId: row.currentQuestionId,
        })
      : null;

  const [currentQuestion] = row.currentQuestionId
    ? await db
        .select({
          id: questions.id,
          questionType: questions.questionType,
          questionText: questions.questionText,
          options: questions.options,
          correctAnswer: questions.correctAnswer,
          pointsBase: questions.pointsBase,
          timeLimitSeconds: questions.timeLimitSeconds,
        })
        .from(questions)
        .where(eq(questions.id, row.currentQuestionId))
        .limit(1)
    : [];

  const [answerCountRow] = row.currentQuestionId
    ? await db
        .select({ value: count(answers.id) })
        .from(answers)
        .innerJoin(teams, eq(teams.id, answers.teamId))
        .where(
          and(
            eq(answers.questionId, row.currentQuestionId),
            eq(teams.sessionId, row.sessionId)
          )
        )
    : [{ value: 0 }];

  const currentOptions = getStringArray(currentQuestion?.options);
  const correctAnswerLabel = currentQuestion
    ? getCorrectAnswerLabel(
        currentQuestion.questionType,
        currentQuestion.correctAnswer,
        currentOptions
      )
    : null;
  const questionEndsAtMs = row.questionEndsAt?.valueOf() ?? null;

  // Host override panel: only loaded during reveal (or paused-from-reveal)
  // and only for text-answer question types where fuzzy matching can be
  // wrong. Multiple choice / decade are auto-graded definitively.
  const isOverridable =
    currentQuestion?.questionType === "open_text" ||
    currentQuestion?.questionType === "audio" ||
    currentQuestion?.questionType === "image_reveal";
  const overrideOpen =
    isHost &&
    isOverridable &&
    row.currentQuestionId &&
    (row.status === "reveal" ||
      (row.status === "paused" && row.pausedFromStatus === "reveal"));
  const overrideRows: SubmittedAnswerRow[] = overrideOpen
    ? (
        await db
          .select({
            id: answers.id,
            teamId: answers.teamId,
            teamName: teams.name,
            teamColor: teams.color,
            teamAvatar: teams.avatarEmoji,
            submittedAnswer: answers.submittedAnswer,
            isCorrect: answers.isCorrect,
            hostOverride: answers.hostOverride,
            pointsAwarded: answers.pointsAwarded,
            timeToAnswerMs: answers.timeToAnswerMs,
          })
          .from(answers)
          .innerJoin(teams, eq(teams.id, answers.teamId))
          .where(
            and(
              eq(answers.questionId, row.currentQuestionId!),
              eq(teams.sessionId, row.sessionId)
            )
          )
          .orderBy(asc(answers.submittedAt))
      ).map((entry) => ({
        id: entry.id,
        teamId: entry.teamId,
        teamName: entry.teamName,
        teamColor: entry.teamColor,
        teamAvatar: entry.teamAvatar,
        submittedText:
          typeof entry.submittedAnswer === "string"
            ? entry.submittedAnswer
            : "--",
        isCorrect: entry.isCorrect,
        hostOverride: entry.hostOverride,
        pointsAwarded: entry.pointsAwarded,
      }))
    : [];

  return (
    <QuizTheme theme={row.quizTheme}>
      <div className="mx-auto max-w-3xl space-y-8 px-4 py-12">
      <header className="space-y-2">
        <Link
          href={`/admin/quizzes/${row.quizId}`}
          className="inline-block text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground"
        >
          {t("backToAdmin")}
        </Link>
        <p className="text-sm uppercase tracking-widest text-muted-foreground">
          {t("eyebrow")}
        </p>
        <h1 className="font-heading text-4xl font-black uppercase tracking-wider">
          {row.quizTitle}
        </h1>
      </header>

      <section className="space-y-2 rounded-md border border-border bg-card px-6 py-8 text-center">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">
          {t("joinCodeLabel")}
        </p>
        <p className="font-heading text-6xl font-black tracking-wider">
          {upper}
        </p>
        <p className="text-sm text-muted-foreground">{t("joinHint")}</p>
        <div className="flex flex-col items-center gap-2 pt-4">
          <JoinQr url={joinUrl} size={160} />
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {t("scanToJoin")}
          </p>
        </div>
      </section>

      {isHost && (
        <form
          action={setPublicEventAction.bind(null, upper)}
          className="space-y-3 rounded-md border border-border bg-card px-6 py-4 text-sm"
        >
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="publicEvent"
              defaultChecked={row.publicEvent}
            />
            <span>{te("markPublic")}</span>
          </label>
          <input
            name="venue"
            defaultValue={row.venue ?? ""}
            placeholder={te("venuePlaceholder")}
            className="w-full rounded-md border border-border bg-background px-3 py-2"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">
                {te("scheduledStartLabel")}
              </span>
              <input
                type="datetime-local"
                name="scheduledStartAt"
                defaultValue={toDateTimeLocal(row.scheduledStartAt)}
                className="w-full rounded-md border border-border bg-background px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">
                {te("scheduledEndLabel")}
              </span>
              <input
                type="datetime-local"
                name="scheduledEndAt"
                defaultValue={toDateTimeLocal(row.scheduledEndAt)}
                className="w-full rounded-md border border-border bg-background px-3 py-2"
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            {te("scheduledHint")}
          </p>
          <button
            type="submit"
            className="rounded-md border border-border px-4 py-2 font-medium hover:bg-secondary"
          >
            {te("save")}
          </button>
        </form>
      )}

      <section className="grid grid-cols-2 gap-3 text-sm">
        <div className="space-y-1 rounded-md border border-border bg-card px-4 py-3">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {t("statusLabel")}
          </p>
          <p className="font-heading text-lg uppercase tracking-wider">
            {t(`status.${row.status}`)}
          </p>
        </div>
        <div className="space-y-1 rounded-md border border-border bg-card px-4 py-3">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {t("playersLabel")}
          </p>
          <p className="font-heading text-lg">
            {t("playersValue", {
              players: totalPlayers,
              teams: sessionTeams.length,
            })}
          </p>
        </div>
      </section>

      {isHost ? (
        <HostControls code={upper} status={row.status} />
      ) : (
        <p className="rounded-md bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          {t("readOnlyNotice")}
        </p>
      )}

      <Link
        href={`/host/${upper}/present`}
        className="block rounded-md border border-border bg-card px-4 py-3 text-center font-heading text-lg uppercase tracking-wider transition-colors hover:bg-muted/30"
      >
        {t("openPresentation")}
      </Link>

      {introRound && (
        <section
          data-testid="host-round-intro"
          className="space-y-4 rounded-md border border-border bg-card px-4 py-5"
        >
          <RoundIntro
            number={introRound.number}
            total={introRound.total}
            title={introRound.title}
            rules={introRound.rules}
            variant="phone"
          />
          <p className="text-center text-sm text-muted-foreground">
            {tRules("hostHint")}
          </p>
        </section>
      )}

      {row.status === "between_rounds" && (
        <section className="space-y-3 rounded-md border border-amber-400/40 bg-amber-400/5 px-4 py-5">
          <div className="space-y-1 text-center">
            <p className="text-xs uppercase tracking-widest text-amber-300">
              {t("betweenRoundsEyebrow")}
            </p>
            <p className="font-heading text-xl uppercase tracking-wider">
              {t("betweenRoundsTitle")}
            </p>
            <p className="text-sm text-muted-foreground">
              {t("betweenRoundsHint")}
            </p>
          </div>
        </section>
      )}

      {isHost && row.status === "between_rounds" && sessionTeams.length > 0 && (
        <ScoreAdjustPanel
          code={upper}
          teams={sessionTeams.map((tm) => ({
            id: tm.id,
            name: tm.name,
            color: tm.color,
            avatarEmoji: tm.avatarEmoji,
            totalScore: tm.totalScore,
          }))}
        />
      )}

      {/* On the rules slide the current question is the one already played. */}
      {currentQuestion &&
        row.status !== "between_rounds" &&
        row.status !== "round_intro" && (
        <section className="space-y-4 rounded-md border border-border bg-card px-4 py-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase tracking-widest text-muted-foreground">
            <span>{t("currentQuestionTitle")}</span>
            <span>
              {t("answersValue", {
                answers: answerCountRow?.value ?? 0,
                teams: sessionTeams.length,
              })}
            </span>
          </div>
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              {t(`questionTypes.${currentQuestion.questionType}`)}
            </p>
            <h2 className="font-heading text-2xl font-black uppercase tracking-wider">
              {currentQuestion.questionText}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t("questionMeta", {
                points: getMaxPoints(
                  currentQuestion.questionType,
                  currentQuestion.pointsBase,
                  currentQuestion.correctAnswer
                ),
                seconds: currentQuestion.timeLimitSeconds,
              })}
            </p>
            <TimerCountdown
              key={questionEndsAtMs ?? "no-question-timer"}
              active={row.status === "active"}
              endedLabel={t("timerEnded")}
              endsAtMs={questionEndsAtMs}
              label={t("timerRemaining")}
              serverNowMs={row.serverNowMs}
            />
            {isHost && row.status === "active" && (
              <AutoRevealOnTimeout
                key={`${currentQuestion.id}-${questionEndsAtMs ?? "no-timer"}`}
                code={upper}
                endsAtMs={questionEndsAtMs}
                questionId={currentQuestion.id}
                serverNowMs={row.serverNowMs}
              />
            )}
          </div>

          {currentOptions.length > 0 && (
            <ol className="grid gap-2 text-sm">
              {currentOptions.map((option, index) => (
                <li
                  key={`${currentQuestion.id}-${option}`}
                  className="rounded-md border border-border px-3 py-2"
                >
                  {index + 1}. {option}
                </li>
              ))}
            </ol>
          )}

          {row.status === "reveal" && correctAnswerLabel && (
            <p className="rounded-md bg-foreground/10 px-3 py-2 text-sm">
              {t("correctAnswer", { answer: correctAnswerLabel })}
            </p>
          )}
        </section>
      )}

      {overrideOpen && (
        <section className="space-y-3 rounded-md border border-border bg-card px-4 py-5">
          <div className="space-y-1">
            <h2 className="font-heading text-lg uppercase tracking-wider">
              {t("overrideTitle")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t("overrideHint")}
            </p>
          </div>
          <AnswerOverridePanel code={upper} rows={overrideRows} />
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-heading text-xl uppercase tracking-wider">
          {t("teamsTitle")}
        </h2>
        {sessionTeams.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            {t("teamsEmpty")}
          </p>
        ) : (
          <ul className="space-y-2">
            {sessionTeams.map((team) => {
              const members = membersByTeam[team.id] ?? [];
              return (
                <li
                  key={team.id}
                  className="rounded-md border border-border bg-card px-4 py-3"
                  style={{ borderLeftColor: team.color, borderLeftWidth: 4 }}
                >
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className="flex size-10 items-center justify-center rounded-full text-xl"
                      style={{ backgroundColor: team.color + "33" }}
                    >
                      {team.avatarEmoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate font-medium">
                        {team.name}
                        {cutoffApplied && team.isActive && (
                          <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] uppercase tracking-widest text-amber-300">
                            {t("activeBadge")}
                          </span>
                        )}
                        {cutoffApplied && !team.isActive && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-widest text-muted-foreground">
                            {t("eliminatedBadge")}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t("teamMemberCount", { count: members.length })} -{" "}
                        {t("teamScore", { score: team.totalScore })}
                      </p>
                    </div>
                  </div>
                  {members.length > 0 && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {members
                        .map(
                          (m) =>
                            m.displayName ??
                            m.anonymousName ??
                            t("memberFallback")
                        )
                        .join(" · ")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <LiveHost code={upper} />
      </div>
    </QuizTheme>
  );
}
