import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@meloman/db";
import {
  answers,
  gameSessions,
  questions,
  quizzes,
  rounds,
  teamMembers,
  teams,
  users,
} from "@meloman/db/schema";
import { auth } from "@/auth";
import { Link, redirect } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { getDownloadUrl } from "@/lib/r2";
import { QuizTheme } from "@/components/quiz-theme";
import { resolveQuestionContent } from "@/lib/question-content";
import { loadQuestionExtras } from "@/lib/live-quiz/question-extras";
import { loadBlockReveal } from "@/lib/live-quiz/block-results";
import { questionResultsVisible } from "@/lib/live-quiz/block-reveal";
import { roundBreakPhaseOf } from "@/lib/live-quiz/answer-review";
import { publicRanking } from "@/lib/live-quiz/round-ranking";
import { loadIsLastRoundNext } from "@/lib/live-quiz/round-info";
import { blurredImagePath } from "@/lib/live-quiz/blurred-image";
import { IMAGE_BLUR_DEFAULT_PX } from "@/lib/schemas/question";
import { CaptainControls } from "./captain-controls";
import { LiveLobby } from "./live-lobby";
import { TeamSwitcher } from "./team-switcher";
import { liveStamp } from "@/lib/live-quiz/live-stamp";
import { DEFAULT_MAX_WAGER } from "@/lib/live-quiz/wager";
import { loadRoundInfo } from "@/lib/live-quiz/round-info";
import { RoundRulesButton } from "@/components/live/round-rules-button";
import { QuestionPanel } from "./question-panel";
import {
  areAnswersVisible,
  isQuestionTextVisible,
} from "@/lib/live-quiz/question-phase";
import { RoundIntroPanel } from "./round-intro-panel";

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

function getBlankCount(questionType: string, correctAnswer: unknown): number {
  if (questionType !== "lyric_blank") return 0;
  return Math.max(1, getStringArray(correctAnswer).length);
}

function getMaxPoints(
  questionType: string,
  pointsBase: number,
  correctAnswer: unknown
): number {
  if (questionType === "lyric_blank") {
    return getBlankCount(questionType, correctAnswer) * pointsBase;
  }
  if (questionType === "decade") return pointsBase * 3;
  return pointsBase;
}

export default async function PlayLobbyPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("PlayLobby");
  const tg = await getTranslations("GuestCta");

  const upperCode = code.toUpperCase();

  const [session, userSession] = await Promise.all([
    db
      .select({
        id: gameSessions.id,
        status: gameSessions.status,
        pausedFromStatus: gameSessions.pausedFromStatus,
        roundBreakPhase: gameSessions.roundBreakPhase,
        quizTitle: quizzes.title,
        quizTheme: quizzes.theme,
        maxTeamSize: quizzes.maxTeamSize,
        quizId: gameSessions.quizId,
        currentQuestionId: gameSessions.currentQuestionId,
        questionEndsAt: gameSessions.questionEndsAt,
        serverNowMs:
          sql<number>`(extract(epoch from now()) * 1000)::double precision`.mapWith(
            Number
          ),
      })
      .from(gameSessions)
      .innerJoin(quizzes, eq(quizzes.id, gameSessions.quizId))
      .where(eq(gameSessions.joinCode, upperCode))
      .limit(1),
    auth(),
  ]);

  const row = session[0];
  if (!row) redirect({ href: `/play/${upperCode}`, locale });
  if (!userSession?.user?.id) {
    redirect({ href: `/play/${upperCode}`, locale });
  }
  // narrowing: after the redirect above, both are defined
  const sessionRow = row!;
  const userId = userSession!.user.id!;
  // Anonymous players get a throwaway anon-*@meloman.local user (see
  // joinAsAnonymousAction). After the quiz we nudge them to a real
  // account — without removing the guest-friendly entry.
  const isGuest = (userSession!.user.email ?? "").endsWith("@meloman.local");

  // Find which team in this session the player belongs to.
  const sessionTeams = await db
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
    .where(eq(teams.sessionId, sessionRow.id))
    // Join order: tied teams keep the same order as on the TV ranking.
    .orderBy(asc(teams.joinedAt));

  if (sessionTeams.length === 0) {
    redirect({ href: `/play/${upperCode}`, locale });
  }

  const [myMembership] = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(
      and(
        eq(teamMembers.userId, userId),
        inArray(
          teamMembers.teamId,
          sessionTeams.map((tm) => tm.id)
        )
      )
    )
    .limit(1);

  if (!myMembership) {
    redirect({ href: `/play/${upperCode}`, locale });
  }
  const myTeamId = myMembership!.teamId;

  const myTeam = sessionTeams.find((tm) => tm.id === myTeamId)!;
  const isCaptain = myTeam.captainUserId === userId;

  const members = await db
    .select({
      id: teamMembers.id,
      userId: teamMembers.userId,
      anonymousName: teamMembers.anonymousName,
      displayName: users.displayName,
    })
    .from(teamMembers)
    .leftJoin(users, eq(users.id, teamMembers.userId))
    .where(eq(teamMembers.teamId, myTeamId))
    .orderBy(asc(teamMembers.joinedAt));

  // Other teams the player can move to — lobby only, so the query is
  // skipped once the game is running.
  const otherTeams =
    sessionRow.status === "lobby"
      ? await (async () => {
          const counts = await db
            .select({
              teamId: teamMembers.teamId,
              count: sql<number>`count(*)::int`,
            })
            .from(teamMembers)
            .where(
              inArray(
                teamMembers.teamId,
                sessionTeams.map((tm) => tm.id)
              )
            )
            .groupBy(teamMembers.teamId);
          const countOf = new Map(counts.map((c) => [c.teamId, c.count]));
          return sessionTeams
            .filter((tm) => tm.id !== myTeamId)
            .map((tm) => ({
              id: tm.id,
              name: tm.name,
              color: tm.color,
              avatarEmoji: tm.avatarEmoji,
              memberCount: countOf.get(tm.id) ?? 0,
            }));
        })()
      : [];

  const [currentQuestion] = sessionRow.currentQuestionId
    ? await db
        .select({
          id: questions.id,
          questionType: questions.questionType,
          questionText: questions.questionText,
          options: questions.options,
          correctAnswer: questions.correctAnswer,
          pointsBase: questions.pointsBase,
          timeLimitSeconds: questions.timeLimitSeconds,
          mediaUrl: questions.mediaUrl,
          mediaAttribution: questions.mediaAttribution,
          mediaBlurPx: questions.mediaBlurPx,
          translations: questions.translations,
          isWager: questions.isWager,
          maxWager: questions.maxWager,
          roundType: rounds.roundType,
        })
        .from(questions)
        .innerJoin(rounds, eq(rounds.id, questions.roundId))
        .where(eq(questions.id, sessionRow.currentQuestionId))
        .limit(1)
    : [];

  const [existingAnswer] =
    sessionRow.currentQuestionId !== null
      ? await db
          .select({
            id: answers.id,
            isCorrect: answers.isCorrect,
            pointsAwarded: answers.pointsAwarded,
            submittedAnswer: answers.submittedAnswer,
            wager: answers.wager,
          })
          .from(answers)
          .where(
            and(
              eq(answers.teamId, myTeamId),
              eq(answers.questionId, sessionRow.currentQuestionId)
            )
          )
          .limit(1)
      : [];

  const baseOptions = getStringArray(currentQuestion?.options);
  // Apply the per-question EN overlay for the active locale; base
  // (primary-language) content is the fallback.
  const resolved = currentQuestion
    ? resolveQuestionContent(
        {
          questionText: currentQuestion.questionText,
          options: baseOptions,
          acceptableAnswers: [],
        },
        currentQuestion.translations,
        locale
      )
    : null;
  const options = resolved?.options ?? baseOptions;

  // Block context, question picture and option images. Only pictures go
  // to phones: audio and video play on the venue screen alone (CLAUDE.md
  // §4.9, so the room can't Shazam a clip from a phone).
  const extras = currentQuestion
    ? await loadQuestionExtras(sessionRow.quizId, currentQuestion.id)
    : null;
  const ownPicture =
    extras?.media?.kind === "image"
      ? {
          key: extras.media.key,
          signedUrl: extras.media.signedUrl,
          blurPx: extras.media.blurPx,
        }
      : null;

  // Mid-block nothing about the parts reaches the phone (not even in the
  // page data): no correct answer, no right/wrong, no block points in the
  // leaderboard. The last part's reveal brings the block summary instead.
  const blockReveal = await loadBlockReveal({
    sessionId: sessionRow.id,
    status: sessionRow.status,
    pausedFromStatus: sessionRow.pausedFromStatus,
    currentQuestionId: sessionRow.currentQuestionId,
    locale,
  });
  // The correct answer and the team's own result reach the phone only at
  // the reveal: during the question the page data must not give them away.
  const resultsVisible = questionResultsVisible({
    status: sessionRow.status,
    mode: blockReveal.mode,
  });

  // A picture that is blurred until the reveal reaches the phone blurred
  // on the server, so neither its URL nor devtools show it sharp. The
  // sharp one comes at the reveal. Image-reveal photos are the same
  // picture the TV shows; audio never goes to phones (CLAUDE.md §4.9).
  let signedImageUrl: string | null = null;
  if (
    currentQuestion?.questionType === "image_reveal" &&
    currentQuestion.mediaUrl
  ) {
    if (!resultsVisible) {
      signedImageUrl = blurredImagePath(
        currentQuestion.id,
        currentQuestion.mediaUrl,
        currentQuestion.mediaBlurPx ?? IMAGE_BLUR_DEFAULT_PX
      );
    } else {
      try {
        signedImageUrl = await getDownloadUrl(currentQuestion.mediaUrl);
      } catch (err) {
        console.error("R2 image signed URL failed (player):", err);
      }
    }
  }
  const questionImage =
    ownPicture && ownPicture.blurPx && !resultsVisible && currentQuestion
      ? {
          key: `blurred:${ownPicture.key}`,
          signedUrl: blurredImagePath(
            currentQuestion.id,
            ownPicture.key,
            ownPicture.blurPx
          ),
          blurPx: null,
        }
      : ownPicture;

  // Player is eliminated iff a per-round cutoff has flipped them to
  // is_active=false. They still see the quiz, just can't submit.
  const isEliminated = !myTeam.isActive;
  // Cutoff has been applied at least once when at least one team is
  // inactive. Used to surface badges only after the first elimination
  // event, not in the default "everyone alive" state.
  const cutoffApplied = sessionTeams.some((tm) => !tm.isActive);
  // Team totals players may see (the wager cap uses the team's own).
  const playerLeaderboard = blockReveal.maskScores(sessionTeams).map((tm) => ({
    id: tm.id,
    name: tm.name,
    color: tm.color,
    avatarEmoji: tm.avatarEmoji,
    totalScore: tm.totalScore,
    isActive: tm.isActive,
  }));
  // Between rounds: the intermission cover, then places. Points are added
  // only before the last round (the wager); otherwise they never reach the
  // phone.
  const roundBreakPhase = roundBreakPhaseOf(sessionRow);
  const rankingShowsPoints =
    roundBreakPhase === "ranking" &&
    (await loadIsLastRoundNext(
      sessionRow.quizId,
      sessionRow.currentQuestionId
    ));
  const roundBreak = roundBreakPhase
    ? {
        phase: roundBreakPhase,
        ranking:
          roundBreakPhase === "ranking"
            ? publicRanking(
                blockReveal.maskScores(sessionTeams),
                rankingShowsPoints
              )
            : [],
      }
    : null;

  // Read first, answer second: the question text and the options reach the
  // phone (even in the page data) only once they are on the TV — the text
  // after the clip (`listening`), the options at the host's second press.
  const textVisible = isQuestionTextVisible(sessionRow.status);
  const answersVisible = areAnswersVisible(sessionRow.status);

  // A block is never the current question (the engine skips it), but the
  // type allows it, so narrow it out here.
  const questionForPanel =
    currentQuestion && currentQuestion.questionType !== "block"
    ? {
        id: currentQuestion.id,
        questionType: currentQuestion.questionType,
        questionText: textVisible
          ? (resolved?.questionText ?? currentQuestion.questionText)
          : "",
        options: answersVisible ? options : [],
        maxPoints: getMaxPoints(
          currentQuestion.questionType,
          currentQuestion.pointsBase,
          currentQuestion.correctAnswer
        ),
        timeLimitSeconds: currentQuestion.timeLimitSeconds,
        correctAnswerLabel: resultsVisible
          ? getCorrectAnswerLabel(
              currentQuestion.questionType,
              currentQuestion.correctAnswer,
              options
            )
          : null,
        blankCount: getBlankCount(
          currentQuestion.questionType,
          currentQuestion.correctAnswer
        ),
        signedImageUrl,
        // The blurred copy is blurred already.
        mediaBlurPx: resultsVisible ? (currentQuestion.mediaBlurPx ?? null) : 0,
        // The photo credit can name the answer ("Image from Wikipedia
        // (Freddie Mercury)…"), so it comes with the reveal too.
        mediaAttribution: resultsVisible
          ? (currentQuestion.mediaAttribution ?? null)
          : null,
        questionImage,
        optionImages: answersVisible ? (extras?.optionImages ?? []) : [],
        blockText: extras?.blockText ?? null,
        progress: extras?.progress ?? null,
        maxWager: currentQuestion.isWager
          ? (currentQuestion.maxWager ?? DEFAULT_MAX_WAGER)
          : null,
      }
    : null;
  const questionEndsAtMs = sessionRow.questionEndsAt?.valueOf() ?? null;
  // The coming round on the rules slide; the current one during play (for
  // the "Правила" button).
  const roundInfo = await loadRoundInfo({
    quizId: sessionRow.quizId,
    status: sessionRow.status,
    currentQuestionId: sessionRow.currentQuestionId,
  });

  return (
    <QuizTheme theme={sessionRow.quizTheme}>
      <div className="mx-auto max-w-lg space-y-6 px-4 py-10">
      <header className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary">
          {t("eyebrow", { code: upperCode })}
        </p>
        <h1 className="font-heading text-4xl font-black uppercase tracking-wider sm:text-5xl">
          {sessionRow.quizTitle}
        </h1>
      </header>

      <section
        className="space-y-3 rounded-lg border border-border bg-card px-6 py-8 text-center"
        style={{ borderTopColor: myTeam.color, borderTopWidth: 4 }}
      >
        <div className="text-6xl">{myTeam.avatarEmoji}</div>
        <p className="font-heading text-3xl font-black uppercase tracking-wider">
          {myTeam.name}
        </p>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary">
          {t("yourTeam")}
        </p>
      </section>

      {sessionRow.status === "lobby" && (
        <TeamSwitcher
          key={myTeam.id}
          code={upperCode}
          myTeamName={myTeam.name}
          otherTeams={otherTeams}
          maxTeamSize={sessionRow.maxTeamSize}
          isLastMember={members.length <= 1}
          isCaptain={isCaptain}
        />
      )}

      <CaptainControls
        code={upperCode}
        teamId={myTeam.id}
        currentUserId={userId}
        captainUserId={myTeam.captainUserId}
        canManage={isCaptain && sessionRow.status === "lobby"}
        members={members.map((m) => ({
          id: m.id,
          userId: m.userId,
          name: m.displayName ?? m.anonymousName ?? t("memberFallback"),
        }))}
      />

      {/* Rules slide: nothing about the coming question is on the page */}
      {/* (current_question_id is still the last played one). */}
      {sessionRow.status === "round_intro" ? (
        <RoundIntroPanel round={roundInfo} isEliminated={isEliminated} />
      ) : (
        <>
          {roundInfo?.rules && (
            <RoundRulesButton title={roundInfo.title} rules={roundInfo.rules} />
          )}
          <QuestionPanel
            key={questionForPanel?.id ?? sessionRow.status}
            code={upperCode}
            status={sessionRow.status}
            question={questionForPanel}
            isCaptain={isCaptain}
            hasSubmitted={existingAnswer !== undefined}
            teamResult={
              existingAnswer && resultsVisible
                ? {
                    isCorrect: existingAnswer.isCorrect,
                    pointsAwarded: existingAnswer.pointsAwarded,
                    submittedAnswer: existingAnswer.submittedAnswer,
                    wager: existingAnswer.wager,
                  }
                : null
            }
            isEliminated={isEliminated}
            cutoffApplied={cutoffApplied}
            // No totals in the page data between rounds: only places show.
            leaderboard={roundBreak ? [] : playerLeaderboard}
            roundBreak={roundBreak}
            myTeamId={myTeam.id}
            blockMode={blockReveal.mode}
            blockSummary={blockReveal.summary}
            timerEndsAtMs={questionEndsAtMs}
            serverNowMs={sessionRow.serverNowMs}
          />
        </>
      )}

      {sessionRow.status === "finished" && isGuest && (
        <section className="space-y-4 rounded-lg border border-border border-l-2 border-l-primary bg-card p-6 text-center">
          <p className="font-heading text-2xl font-black uppercase">
            {tg("title")}
          </p>
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li>{tg("benefitScore")}</li>
            <li>{tg("benefitLeaderboard")}</li>
            <li>{tg("benefitBadge")}</li>
          </ul>
          <Link
            href="/register"
            className={buttonVariants({ className: "h-11 px-6 text-sm" })}
          >
            {tg("cta")}
          </Link>
        </section>
      )}

      {/* Subscribes to the quiz channel and refreshes the page when the host
          broadcasts a roster change or session-status event. */}
      <LiveLobby
        code={upperCode}
        sessionStatus={sessionRow.status}
        stamp={liveStamp(sessionRow)}
      />
      </div>
    </QuizTheme>
  );
}
