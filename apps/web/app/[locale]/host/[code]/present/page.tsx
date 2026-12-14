import { notFound } from "next/navigation";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@meloman/db";
import {
  answers,
  gameSessions,
  questions,
  quizSponsors,
  quizzes,
  rounds,
  sponsors,
  teamMembers,
  teams,
  users,
} from "@meloman/db/schema";
import { auth } from "@/auth";
import { Link } from "@/i18n/navigation";
import { TvTimer } from "@/components/live/tv-timer";
import { RoundBreakSlide } from "@/components/live/round-break-slide";
import { roundBreakPhaseOf } from "@/lib/live-quiz/answer-review";
import { publicRanking } from "@/lib/live-quiz/round-ranking";
import { loadIsLastRoundNext } from "@/lib/live-quiz/round-info";
import { BlurredImage } from "@/components/live/blurred-image";
import { DecadeYearDisplay } from "@/components/live/decade-year-display";
import { DecadeResults } from "@/components/live/decade-results";
import { decadeResultRows } from "@/lib/live-quiz/decade-results";
import { EmojiDisplay } from "@/components/live/emoji-display";
import { MediaPreloader } from "@/components/live/media-preloader";
import {
  PreloadedImage,
  QuestionMedia,
} from "@/components/live/question-media";
import { SoundUnlock } from "@/components/live/sound-unlock";
import { JoinQr } from "@/components/live/join-qr";
import type { LeaderboardTeam } from "@/components/live/leaderboard-overlay";
import { LyricBlankDisplay } from "@/components/live/lyric-blank-display";
import { Podium } from "@/components/live/podium";
import { RevealBanner } from "@/components/live/reveal-banner";
import { getDownloadUrl } from "@/lib/r2";
import { getRequestOrigin } from "@/lib/origin";
import { getTypedJoinAddress } from "@/lib/join-address";
import { resolveQuestionContent } from "@/lib/question-content";
import { loadQuestionExtras } from "@/lib/live-quiz/question-extras";
import { loadBlockReveal } from "@/lib/live-quiz/block-results";
import { questionResultsVisible } from "@/lib/live-quiz/block-reveal";
import { BlockSummary } from "@/components/live/block-summary";
import {
  areAnswersVisible,
  isClipPlayable,
  isQuestionOnScreen,
  isQuestionTextVisible,
} from "@/lib/live-quiz/question-phase";
import { RoundIntro } from "@/components/live/round-intro";
import { loadRoundInfo } from "@/lib/live-quiz/round-info";
import { AutoRevealOnTimeout } from "../auto-reveal-on-timeout";
import { showQuestionAction } from "../actions";
import { LiveHost } from "../live-host";
import { PresentationShell } from "./presentation-shell";

function getStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function getNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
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

const MULTIPLE_CHOICE_BADGES = ["A", "B", "C", "D"];

// Fullscreen host presentation. Reuses the same Pusher refresh wiring as the
// host lobby, but renders for a TV: huge typography, no chrome, audio plays
// from R2 signed URLs, image reveal flips blur on/off based on session
// status, leaderboard overlay opens via L (or the corner button).
export default async function HostPresentPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("HostPresent");

  const session = await auth();
  if (!session?.user?.id) notFound();

  const upper = code.toUpperCase();
  const origin = await getRequestOrigin();
  const joinUrl = `${origin}/play/${upper}`;
  const typedJoinAddress = getTypedJoinAddress(origin);

  const [row] = await db
    .select({
      sessionId: gameSessions.id,
      quizId: gameSessions.quizId,
      hostId: gameSessions.hostId,
      status: gameSessions.status,
      pausedFromStatus: gameSessions.pausedFromStatus,
      roundBreakPhase: gameSessions.roundBreakPhase,
      quizTitle: quizzes.title,
      quizTheme: quizzes.theme,
      currentQuestionId: gameSessions.currentQuestionId,
      questionEndsAt: gameSessions.questionEndsAt,
      // Legacy single-sponsor fallback. New assignments live in
      // quiz_sponsors so a quiz can show multiple sponsors.
      sponsorName: sponsors.name,
      sponsorLogoUrl: sponsors.logoUrl,
      sponsorLogoR2Key: sponsors.logoR2Key,
      serverNowMs:
        sql<number>`(extract(epoch from now()) * 1000)::double precision`.mapWith(
          Number
        ),
    })
    .from(gameSessions)
    .innerJoin(quizzes, eq(quizzes.id, gameSessions.quizId))
    .leftJoin(sponsors, eq(sponsors.id, quizzes.sponsorId))
    .where(eq(gameSessions.joinCode, upper))
    .limit(1);

  if (!row) notFound();

  const isHost = row.hostId === session.user.id;
  const roundBreakPhase = roundBreakPhaseOf(row);
  const rankingShowsPoints =
    roundBreakPhase === "ranking" &&
    (await loadIsLastRoundNext(row.quizId, row.currentQuestionId));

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
    .where(eq(teams.sessionId, row.sessionId))
    .orderBy(asc(teams.joinedAt));

  // Member roster — only loaded for the lobby state, where the host TV
  // shows joining teams in real time. After the quiz starts, the
  // presentation focuses on the question and the leaderboard overlay
  // covers the per-team detail.
  const lobbyMembers =
    row.status === "lobby" && sessionTeams.length > 0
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

  const lobbyMembersByTeam = lobbyMembers.reduce<
    Record<string, typeof lobbyMembers>
  >((acc, m) => {
    if (!acc[m.teamId]) acc[m.teamId] = [];
    acc[m.teamId].push(m);
    return acc;
  }, {});

  // Mid-block the TV must not give the parts away: no answers, no
  // right/wrong, and the leaderboard stays at the totals from before the
  // block. The last part's reveal shows the whole block at once.
  const blockReveal = await loadBlockReveal({
    sessionId: row.sessionId,
    status: row.status,
    pausedFromStatus: row.pausedFromStatus,
    currentQuestionId: row.currentQuestionId,
    locale,
  });
  const hideResults = blockReveal.mode === "hidden";
  // Correct answers leave the server only once revealed, so a phone or
  // laptop opening this page can't read them while the question runs.
  const showReveal = questionResultsVisible({
    status: row.status,
    mode: blockReveal.mode,
  });

  const leaderboardTeams: LeaderboardTeam[] = blockReveal.maskScores(
    sessionTeams
  ).map((team) => ({
    id: team.id,
    name: team.name,
    color: team.color,
    avatarEmoji: team.avatarEmoji,
    totalScore: team.totalScore,
  }));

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
          mediaUrl: questions.mediaUrl,
          mediaAttribution: questions.mediaAttribution,
          mediaBlurPx: questions.mediaBlurPx,
          translations: questions.translations,
          isWager: questions.isWager,
          maxWager: questions.maxWager,
          roundType: rounds.roundType,
          roundTitle: rounds.title,
          guestVideoUrl: rounds.guestVideoUrl,
        })
        .from(questions)
        .leftJoin(rounds, eq(rounds.id, questions.roundId))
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

  const baseOptions = getStringArray(currentQuestion?.options);
  // Per-question EN overlay for the active locale; base content is the
  // fallback. Also feeds the correct-answer label so a translated MC
  // option still maps to the right index.
  const resolvedQuestion = currentQuestion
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
  const currentOptions = resolvedQuestion?.options ?? baseOptions;
  const questionText =
    resolvedQuestion?.questionText ?? currentQuestion?.questionText ?? "";
  const correctAnswerLabel =
    currentQuestion && showReveal
      ? getCorrectAnswerLabel(
          currentQuestion.questionType,
          currentQuestion.correctAnswer,
          currentOptions
        )
      : null;
  const correctIndex =
    showReveal &&
    currentQuestion?.questionType === "multiple_choice" &&
    typeof currentQuestion.correctAnswer === "number"
      ? currentQuestion.correctAnswer
      : null;
  const questionEndsAtMs = row.questionEndsAt?.valueOf() ?? null;
  // Read first, answer second: the question text waits for its audio clip
  // (`listening`), the options and the timer wait for the host's press
  // (`reading`).
  const textVisible = isQuestionTextVisible(row.status);
  const answersVisible = areAnswersVisible(row.status);

  // Betting question at reveal: every team's stake and what it won or lost.
  const wagerResults =
    currentQuestion?.isWager && showReveal
      ? await db
          .select({
            teamId: teams.id,
            name: teams.name,
            color: teams.color,
            avatarEmoji: teams.avatarEmoji,
            wager: answers.wager,
            pointsAwarded: answers.pointsAwarded,
          })
          .from(answers)
          .innerJoin(teams, eq(teams.id, answers.teamId))
          .where(
            and(
              eq(answers.questionId, currentQuestion.id),
              eq(teams.sessionId, row.sessionId)
            )
          )
          .orderBy(asc(teams.joinedAt))
      : [];

  // Decade question at reveal: every team's guess and its decade/year
  // split, so a right decade with a wrong year shows where its point came
  // from (a betting question shows its stakes instead).
  const decadeCorrectYear =
    currentQuestion?.questionType === "decade" &&
    !currentQuestion.isWager &&
    showReveal
      ? getNumber(currentQuestion.correctAnswer)
      : null;
  const decadeResults =
    currentQuestion && decadeCorrectYear !== null
      ? decadeResultRows(
          decadeCorrectYear,
          await db
            .select({
              teamId: teams.id,
              name: teams.name,
              color: teams.color,
              avatarEmoji: teams.avatarEmoji,
              submittedAnswer: answers.submittedAnswer,
              pointsAwarded: answers.pointsAwarded,
            })
            .from(answers)
            .innerJoin(teams, eq(teams.id, answers.teamId))
            .where(
              and(
                eq(answers.questionId, currentQuestion.id),
                eq(teams.sessionId, row.sessionId)
              )
            )
            .orderBy(asc(teams.joinedAt))
        )
      : [];

  const assignedSponsorRows = await db
    .select({
      id: sponsors.id,
      name: sponsors.name,
      logoUrl: sponsors.logoUrl,
      logoR2Key: sponsors.logoR2Key,
    })
    .from(quizSponsors)
    .innerJoin(sponsors, eq(sponsors.id, quizSponsors.sponsorId))
    .where(eq(quizSponsors.quizId, row.quizId))
    .orderBy(asc(sponsors.name));

  const sponsorRows =
    assignedSponsorRows.length > 0
      ? assignedSponsorRows
      : row.sponsorName
        ? [
            {
              id: row.sponsorLogoR2Key ?? row.sponsorName,
              name: row.sponsorName,
              logoUrl: row.sponsorLogoUrl,
              logoR2Key: row.sponsorLogoR2Key,
            },
          ]
        : [];

  // Sponsor logos: R2 uploads need a fresh signed URL. Failure is
  // non-fatal — each badge falls back to the sponsor name.
  const presentationSponsors = await Promise.all(
    sponsorRows.map(async (sponsor) => {
      let signedLogoUrl: string | null = null;
      if (sponsor.logoR2Key) {
        try {
          signedLogoUrl = await getDownloadUrl(sponsor.logoR2Key);
        } catch (err) {
          console.error("R2 sponsor logo signed URL failed:", err);
        }
      }
      return {
        id: sponsor.id,
        name: sponsor.name,
        logoUrl: signedLogoUrl ?? sponsor.logoUrl ?? null,
      };
    })
  );

  // Media, option images, block context and the next question's media.
  // Signed URLs are made fresh on every render (5-min expiry); the players
  // pick their source once per question, so a re-render doesn't restart them.
  const extras = await loadQuestionExtras(row.quizId, row.currentQuestionId);
  // Round rules slide (status round_intro): the coming round.
  const introRound =
    row.status === "round_intro"
      ? await loadRoundInfo({
          quizId: row.quizId,
          status: row.status,
          currentQuestionId: row.currentQuestionId,
        })
      : null;

  let signedImageUrl: string | null = null;
  if (currentQuestion?.mediaUrl) {
    if (currentQuestion.questionType === "image_reveal") {
      try {
        signedImageUrl = await getDownloadUrl(currentQuestion.mediaUrl);
      } catch (err) {
        console.error("R2 image signed URL failed:", err);
      }
    }
  }

  // Guest-host final round (CLAUDE.md §3.1): one MP4 per final round the
  // host plays fullscreen before each question. The round (not the
  // question) carries the clip, so this is independent of mediaUrl.
  let signedGuestVideoUrl: string | null = null;
  if (
    currentQuestion?.roundType === "final" &&
    currentQuestion.guestVideoUrl
  ) {
    try {
      signedGuestVideoUrl = await getDownloadUrl(
        currentQuestion.guestVideoUrl
      );
    } catch (err) {
      console.error("R2 guest video signed URL failed:", err);
    }
  }

  return (
    <PresentationShell
      code={upper}
      isHost={isHost}
      status={row.status}
      teams={leaderboardTeams}
      sponsors={presentationSponsors}
      guestVideoUrl={signedGuestVideoUrl}
      quizTheme={row.quizTheme}
    >
      <header className="flex items-center justify-between border-b border-border px-8 py-4">
        <div className="space-y-0.5">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {t("eyebrow")}
          </p>
          <h1 className="font-heading text-2xl uppercase tracking-wider">
            {row.quizTitle}
          </h1>
        </div>
        <div className="flex items-center gap-6">
          <div className="text-right">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              {t("statusLabel")}
            </p>
            <p className="font-heading text-lg uppercase tracking-wider">
              {t(`status.${row.status}`)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              {t("joinCodeLabel")}
            </p>
            <p className="font-heading text-3xl font-black tracking-wider">
              {upper}
            </p>
          </div>
          <Link
            href={`/host/${upper}`}
            className="rounded-md border border-border px-3 py-1 text-xs uppercase tracking-widest text-muted-foreground hover:bg-muted/30"
          >
            {t("backToLobby")}
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center gap-10 px-8 py-12 text-center">
        {row.status === "lobby" && (
          <div className="flex w-full max-w-4xl flex-col items-center gap-6">
            <p className="text-sm uppercase tracking-widest text-muted-foreground">
              {t("lobbyEyebrow")}
            </p>
            <div className="flex flex-col items-center gap-8 md:flex-row md:gap-12">
              <p className="font-heading text-7xl font-black tracking-wider md:text-8xl">
                {upper}
              </p>
              <div className="flex flex-col items-center gap-3">
                <JoinQr url={joinUrl} size={224} />
                <p className="text-sm uppercase tracking-widest text-muted-foreground">
                  {t("scanToJoin")}
                </p>
                {/* For phones that can't scan: the address to type and the */}
                {/* code to enter there, readable from the back of the room. */}
                <div className="mt-3 flex flex-col items-center gap-1">
                  <p className="text-sm uppercase tracking-widest text-muted-foreground">
                    {t("typeToJoin")}
                  </p>
                  <p
                    data-testid="typed-join-address"
                    className="break-all font-mono text-3xl font-bold md:text-4xl"
                  >
                    {typedJoinAddress}
                  </p>
                  <p className="text-sm uppercase tracking-widest text-muted-foreground">
                    {t("typeToJoinCode")}
                  </p>
                  <p className="font-heading text-5xl font-black tracking-[0.2em]">
                    {upper}
                  </p>
                </div>
              </div>
            </div>
            <p className="text-lg text-muted-foreground">{t("lobbyHint")}</p>
            <p className="font-heading text-3xl uppercase tracking-wider">
              {t("playersValue", {
                players: lobbyMembers.length,
                teams: sessionTeams.length,
              })}
            </p>

            {sessionTeams.length > 0 && (
              <ul className="grid w-full gap-3 text-left md:grid-cols-2">
                {sessionTeams.map((team) => {
                  const members = lobbyMembersByTeam[team.id] ?? [];
                  const captain = members.find(
                    (m) => m.userId === team.captainUserId
                  );
                  const others = members.filter(
                    (m) => m.userId !== team.captainUserId
                  );
                  return (
                    <li
                      key={team.id}
                      className="rounded-md border border-border bg-card px-5 py-4"
                      style={{
                        borderLeftColor: team.color,
                        borderLeftWidth: 6,
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <span aria-hidden className="text-3xl">
                          {team.avatarEmoji}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-heading text-xl uppercase tracking-wider">
                            {team.name}
                          </p>
                          {captain && (
                            <p className="truncate text-sm text-muted-foreground">
                              <span className="mr-2 rounded-full bg-foreground/10 px-2 py-0.5 text-[10px] uppercase tracking-widest">
                                {t("captainBadge")}
                              </span>
                              {captain.displayName ??
                                captain.anonymousName ??
                                t("memberFallback")}
                            </p>
                          )}
                        </div>
                      </div>
                      {others.length > 0 && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {others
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
          </div>
        )}

        {row.status === "finished" && <Podium teams={leaderboardTeams} />}

        {introRound && (
          <RoundIntro
            number={introRound.number}
            total={introRound.total}
            title={introRound.title}
            rules={introRound.rules}
            variant="tv"
          />
        )}

        {roundBreakPhase && (
          <RoundBreakSlide
            phase={roundBreakPhase}
            ranking={
              roundBreakPhase === "ranking"
                ? publicRanking(
                    blockReveal.maskScores(sessionTeams),
                    rankingShowsPoints
                  )
                : []
            }
            roundTitle={currentQuestion?.roundTitle ?? null}
          />
        )}

        {row.status === "paused" && (
          <div className="flex flex-col items-center gap-6 text-center">
            <span aria-hidden className="text-8xl leading-none">
              ⏸
            </span>
            <p className="font-heading text-7xl font-black uppercase tracking-widest md:text-8xl">
              {t("pausedBadge")}
            </p>
            <p className="text-lg uppercase tracking-widest text-muted-foreground">
              {t("pausedHint")}
            </p>
          </div>
        )}

        {row.status === "reveal" && blockReveal.summary && (
          <BlockSummary
            summary={blockReveal.summary}
            blockText={extras.blockText}
            variant="tv"
          />
        )}

        {currentQuestion &&
          !(row.status === "reveal" && blockReveal.summary) &&
          isQuestionOnScreen(row.status) && (
            <div className="flex w-full max-w-5xl flex-col items-center gap-8">
              <div className="flex w-full items-center justify-between text-xs uppercase tracking-widest text-muted-foreground">
                <span>
                  {t(`questionTypes.${currentQuestion.questionType}`)}
                  {extras.progress &&
                    ` · ${t("subQuestion", extras.progress)}`}
                  {currentQuestion.isWager &&
                    ` · ${t("wagerBadge", { max: currentQuestion.maxWager ?? 0 })}`}
                </span>
                <span>
                  {t("answersValue", {
                    answers: answerCountRow?.value ?? 0,
                    teams: leaderboardTeams.length,
                  })}
                </span>
              </div>

              {extras.blockText && (
                <p className="font-heading text-2xl uppercase tracking-wider text-muted-foreground">
                  {extras.blockText}
                </p>
              )}

              {!textVisible ? null : currentQuestion.questionType === "emoji" ? (
                <EmojiDisplay
                  emoji={questionText}
                  className="text-8xl md:text-9xl"
                />
              ) : currentQuestion.questionType === "lyric_blank" ? (
                <LyricBlankDisplay
                  answerOrderLabel={t("lyricBlankAnswerOrder")}
                  blankCountLabel={t("lyricBlankCount", {
                    count: getStringArray(currentQuestion.correctAnswer).length,
                  })}
                  reveal={showReveal}
                  correctWords={
                    showReveal
                      ? getStringArray(currentQuestion.correctAnswer)
                      : []
                  }
                  perBlankPointsLabel={t("lyricBlankPointsEach", {
                    points: currentQuestion.pointsBase,
                  })}
                  text={questionText}
                />
              ) : currentQuestion.questionType === "decade" && answersVisible ? (
                <DecadeYearDisplay
                  correctYear={
                    showReveal ? getNumber(currentQuestion.correctAnswer) : null
                  }
                  decadeLabel={t("decadeCardLabel")}
                  decadePointsLabel={t("decadePoints", {
                    points: currentQuestion.pointsBase,
                  })}
                  exactYearLabel={t("exactYearCardLabel")}
                  exactYearPointsLabel={t("exactYearPoints", {
                    points: currentQuestion.pointsBase * 2,
                  })}
                  promptLabel={t("decadePrompt")}
                  questionText={questionText}
                  reveal={showReveal}
                />
              ) : (
                <h2 className="font-heading text-5xl font-black uppercase tracking-wider md:text-6xl">
                  {questionText}
                </h2>
              )}

              <p className="text-sm uppercase tracking-widest text-muted-foreground">
                {t("questionMeta", {
                  points: getMaxPoints(
                    currentQuestion.questionType,
                    currentQuestion.pointsBase,
                    currentQuestion.correctAnswer
                  ),
                  seconds: currentQuestion.timeLimitSeconds,
                })}
              </p>

              {answersVisible && (
                <TvTimer
                  key={questionEndsAtMs ?? "no-question-timer"}
                  active={row.status === "active"}
                  endedLabel={t("timerEnded")}
                  endsAtMs={questionEndsAtMs}
                  label={t("timerRemaining")}
                  serverNowMs={row.serverNowMs}
                />
              )}

              {extras.media && (
                <QuestionMedia
                  key={currentQuestion.id}
                  kind={extras.media.kind}
                  mediaKey={extras.media.key}
                  signedUrl={extras.media.signedUrl}
                  questionId={currentQuestion.id}
                  playable={isClipPlayable(row.status)}
                  active={row.status === "active"}
                  onClipEnded={
                    isHost && row.status === "listening"
                      ? showQuestionAction.bind(null, upper, currentQuestion.id)
                      : undefined
                  }
                  reveal={showReveal}
                  blurPx={extras.media.blurPx}
                  endsAtMs={questionEndsAtMs}
                  serverNowMs={row.serverNowMs}
                  alt={questionText}
                  listeningLabel={t("audioListening")}
                  unmuteLabel={t("unlockSound")}
                  controls={{
                    replay: t("mediaReplay"),
                    play: t("mediaPlay"),
                    pause: t("mediaPause"),
                  }}
                />
              )}

              {textVisible &&
                currentQuestion.questionType === "image_reveal" &&
                signedImageUrl && (
                  <BlurredImage
                    alt={questionText}
                    attribution={
                      showReveal
                        ? (currentQuestion.mediaAttribution ?? null)
                        : null
                    }
                    blurPx={currentQuestion.mediaBlurPx ?? null}
                    reveal={showReveal}
                    signedUrl={signedImageUrl}
                  />
                )}

              {answersVisible &&
                currentOptions.length > 0 &&
                currentQuestion.questionType === "multiple_choice" && (
                  <ol
                    className={`grid w-full gap-3 md:grid-cols-2 ${
                      extras.optionImages.length > 0 ? "max-w-5xl" : "max-w-3xl"
                    }`}
                  >
                    {currentOptions.map((option, index) => {
                      const image = extras.optionImages[index] ?? null;
                      const isCorrect =
                        showReveal && correctIndex === index;
                      const isWrong =
                        showReveal && correctIndex !== index;
                      return (
                        <li
                          key={`${currentQuestion.id}-${option}`}
                          className="flex flex-col gap-3 overflow-hidden rounded-md border border-border bg-card text-left transition-opacity"
                          style={{
                            opacity: isWrong ? 0.3 : 1,
                            borderColor: isCorrect ? "#fff" : undefined,
                          }}
                        >
                          {image && (
                            <PreloadedImage
                              key={`${currentQuestion.id}-${index}`}
                              mediaKey={image.key}
                              signedUrl={image.signedUrl}
                              alt={option}
                              className="aspect-video w-full object-cover"
                            />
                          )}
                          <div
                            className={`flex items-center gap-3 px-5 ${
                              image ? "pb-4" : "py-4"
                            }`}
                          >
                            <span className="font-heading text-2xl font-black tabular-nums">
                              {MULTIPLE_CHOICE_BADGES[index] ?? index + 1}
                            </span>
                            <span className="font-heading text-xl uppercase tracking-wider">
                              {option}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}

              {row.status === "reveal" && hideResults && (
                <RevealBanner text={t("blockAnswersLocked")} />
              )}

              {showReveal &&
                correctAnswerLabel &&
                currentQuestion.questionType !== "lyric_blank" &&
                currentQuestion.questionType !== "decade" && (
                  <RevealBanner
                    text={t("correctAnswer", { answer: correctAnswerLabel })}
                  />
                )}

              {wagerResults.length > 0 && (
                <ul className="grid w-full max-w-3xl gap-2 md:grid-cols-2">
                  {wagerResults.map((result) => (
                    <li
                      key={result.teamId}
                      className="flex items-center gap-3 rounded-md border border-border bg-card px-4 py-3 text-left"
                      style={{ borderLeftColor: result.color, borderLeftWidth: 6 }}
                    >
                      <span aria-hidden className="text-2xl">
                        {result.avatarEmoji}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-heading text-lg uppercase tracking-wider">
                        {result.name}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {t("wagerStake", { wager: result.wager ?? 0 })}
                      </span>
                      <span
                        className={`font-heading text-2xl font-black tabular-nums ${
                          result.pointsAwarded > 0
                            ? "text-emerald-300"
                            : result.pointsAwarded < 0
                              ? "text-destructive"
                              : "text-muted-foreground"
                        }`}
                      >
                        {result.pointsAwarded > 0
                          ? `+${result.pointsAwarded}`
                          : result.pointsAwarded < 0
                            ? `−${-result.pointsAwarded}`
                            : "0"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <DecadeResults
                rows={decadeResults}
                decadeLabel={t("decadeCardLabel")}
                yearLabel={t("exactYearCardLabel")}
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
          )}
      </main>

      <MediaPreloader items={extras.preload} />
      <SoundUnlock
        label={t("unlockSound")}
        hint={t("unlockSoundHint")}
      />
      <LiveHost code={upper} />
    </PresentationShell>
  );
}
