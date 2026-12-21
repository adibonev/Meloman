// Shared live-quiz player service. The web Server Actions
// (app/[locale]/play/[code]/actions.ts) and the mobile-facing REST routes
// (app/api/sessions/[code]/...) both call these — one implementation, no
// duplicated grading / anti-cheat / scoring logic (CLAUDE.md §4).
//
// These functions take an explicit userId (the caller resolves auth: cookie
// session on web, bearer token on mobile), never touch FormData, and never
// redirect — they return typed results so each caller can respond in its
// own way (redirect vs JSON).
import {
  and,
  asc,
  eq,
  exists,
  inArray,
  isNull,
  notExists,
  sql,
} from "drizzle-orm";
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
import { gradeAnswer } from "@/lib/live-quiz/grading";
import { reviewOpen } from "@/lib/live-quiz/answer-review";
import { loadBlockReveal } from "@/lib/live-quiz/block-results";
import type { BlockSummary } from "@/lib/live-quiz/block-reveal";
import {
  DEFAULT_MAX_WAGER,
  wagerCap,
  wagerPoints,
  wagerSchema,
} from "@/lib/live-quiz/wager";
import { getOverlay } from "@/lib/question-content";
import {
  planTeamSwitch,
  type TeamSwitchErrorKey,
} from "@/lib/live-quiz/team-switch";
import { getDownloadUrl } from "@/lib/r2";
import { blurredImagePath } from "@/lib/live-quiz/blurred-image";
import { IMAGE_BLUR_DEFAULT_PX } from "@/lib/schemas/question";
import { broadcast, PUSHER_EVENTS, quizChannel } from "@/lib/pusher-server";
import { isAnswerWindowOpen } from "@/lib/live-quiz/answer-window";
import {
  areAnswersVisible,
  isQuestionTextVisible,
} from "@/lib/live-quiz/question-phase";
import {
  TEAM_COLORS,
  TEAM_EMOJIS,
  type CreateTeamInput,
  type JoinTeamInput,
  type SubmitAnswerInput,
} from "@/lib/schemas/play";

export type TeamMutationErrorKey =
  | "sessionNotFound"
  | "sessionNotJoinable"
  | "teamNotFound"
  | "teamFull"
  | "deviceAlreadyInSession";

export type SubmitAnswerErrorKey =
  | "sessionNotFound"
  | "sessionNotJoinable"
  | "teamNotFound"
  | "notCaptain"
  | "eliminated"
  | "questionClosed"
  | "questionChanged"
  | "alreadySubmitted"
  | "unsupportedQuestionType"
  | "invalidWager";

export type TeamMutationResult =
  | { errorKey: TeamMutationErrorKey }
  | { ok: true; teamId: string; code: string };

export type SubmitAnswerResult =
  | { errorKey: SubmitAnswerErrorKey }
  | { ok: true };

async function loadJoinableSession(code: string): Promise<
  | { error: "sessionNotFound" | "sessionNotJoinable" }
  | {
      session: { id: string; status: string; maxTeamSize: number | null };
      upperCode: string;
    }
> {
  const upperCode = code.toUpperCase();
  const [session] = await db
    .select({
      id: gameSessions.id,
      status: gameSessions.status,
      maxTeamSize: quizzes.maxTeamSize,
    })
    .from(gameSessions)
    .innerJoin(quizzes, eq(quizzes.id, gameSessions.quizId))
    .where(eq(gameSessions.joinCode, upperCode))
    .limit(1);
  if (!session) return { error: "sessionNotFound" as const };
  if (session.status !== "lobby") {
    return { error: "sessionNotJoinable" as const };
  }
  return { session, upperCode };
}

async function pickFreshTeamCosmetics(sessionId: string) {
  // Avoid colour/emoji collisions within a session so the host's TV view
  // can tell teams apart at a glance. If we run out (>8 teams), reuse —
  // the bar quiz will rarely have that many.
  const used = await db
    .select({ color: teams.color, avatarEmoji: teams.avatarEmoji })
    .from(teams)
    .where(eq(teams.sessionId, sessionId));
  const usedColors = new Set(used.map((u) => u.color));
  const usedEmojis = new Set(used.map((u) => u.avatarEmoji));
  const color = TEAM_COLORS.find((c) => !usedColors.has(c)) ?? TEAM_COLORS[0];
  const emoji =
    TEAM_EMOJIS.find((e) => !usedEmojis.has(e)) ?? TEAM_EMOJIS[0];
  return { color, emoji };
}

export async function createTeam(
  userId: string,
  code: string,
  input: CreateTeamInput
): Promise<TeamMutationResult> {
  const loaded = await loadJoinableSession(code);
  if ("error" in loaded) return { errorKey: loaded.error };

  // Anti-cheat: this device cannot already be a member of any team in this
  // session. The DB enforces UNIQUE(team_id, device_fp), but only per team —
  // we do the cross-team check here.
  const existingTeamIds = await db
    .select({ id: teams.id })
    .from(teams)
    .where(eq(teams.sessionId, loaded.session.id));
  if (existingTeamIds.length > 0) {
    const [clash] = await db
      .select({ id: teamMembers.id })
      .from(teamMembers)
      .where(
        and(
          inArray(
            teamMembers.teamId,
            existingTeamIds.map((t) => t.id)
          ),
          eq(teamMembers.deviceFingerprint, input.deviceFingerprint)
        )
      )
      .limit(1);
    if (clash) {
      return { errorKey: "deviceAlreadyInSession" };
    }
  }

  const cosmetics = await pickFreshTeamCosmetics(loaded.session.id);

  const [team] = await db
    .insert(teams)
    .values({
      sessionId: loaded.session.id,
      name: input.name,
      captainUserId: userId,
      color: cosmetics.color,
      avatarEmoji: cosmetics.emoji,
    })
    .returning({ id: teams.id });

  await db.insert(teamMembers).values({
    teamId: team.id,
    userId,
    deviceFingerprint: input.deviceFingerprint,
  });

  // Notify the host page so its team list refreshes without a manual reload.
  await broadcast(quizChannel(loaded.upperCode), PUSHER_EVENTS.scoresUpdated, {
    reason: "team-created",
  });

  return { ok: true, teamId: team.id, code: loaded.upperCode };
}

export async function joinTeam(
  userId: string,
  code: string,
  input: JoinTeamInput
): Promise<TeamMutationResult> {
  const loaded = await loadJoinableSession(code);
  if ("error" in loaded) return { errorKey: loaded.error };

  // Verify the chosen team actually belongs to this session.
  const [team] = await db
    .select({ id: teams.id })
    .from(teams)
    .where(
      and(
        eq(teams.id, input.teamId),
        eq(teams.sessionId, loaded.session.id)
      )
    )
    .limit(1);
  if (!team) return { errorKey: "teamNotFound" };

  // Cross-team device check (same as createTeam).
  const sessionTeamIds = await db
    .select({ id: teams.id })
    .from(teams)
    .where(eq(teams.sessionId, loaded.session.id));
  const [clash] = await db
    .select({ id: teamMembers.id })
    .from(teamMembers)
    .where(
      and(
        inArray(
          teamMembers.teamId,
          sessionTeamIds.map((t) => t.id)
        ),
        eq(teamMembers.deviceFingerprint, input.deviceFingerprint)
      )
    )
    .limit(1);
  if (clash) {
    return { errorKey: "deviceAlreadyInSession" };
  }

  // Capacity guard: enforce per-quiz max team size if configured. Only
  // applies to joining an existing team — createTeam implicitly seats one
  // member, which is always within bounds.
  if (loaded.session.maxTeamSize !== null) {
    const [{ value: memberCount }] = await db
      .select({ value: sql<number>`count(*)::int` })
      .from(teamMembers)
      .where(eq(teamMembers.teamId, input.teamId));
    if (memberCount >= loaded.session.maxTeamSize) {
      return { errorKey: "teamFull" };
    }
  }

  await db.insert(teamMembers).values({
    teamId: team.id,
    userId,
    deviceFingerprint: input.deviceFingerprint,
  });

  await broadcast(quizChannel(loaded.upperCode), PUSHER_EVENTS.scoresUpdated, {
    reason: "member-joined",
  });

  return { ok: true, teamId: team.id, code: loaded.upperCode };
}

export type CaptainTransferErrorKey =
  | "sessionNotFound"
  | "sessionNotJoinable"
  | "teamNotFound"
  | "notCaptain"
  | "targetNotMember";

export type CaptainTransferResult =
  | { errorKey: CaptainTransferErrorKey }
  | { ok: true };

/**
 * Hand the captain role to another teammate. Lobby only
 * (loadJoinableSession enforces status === "lobby" → sessionNotJoinable
 * otherwise): changing the captain mid-question would race the
 * captain-only submit guard (§4.3). Only the *current* captain can pass
 * the role, and only to an existing member of the same team.
 */
export async function transferCaptain(
  userId: string,
  code: string,
  input: { teamId: string; targetUserId: string }
): Promise<CaptainTransferResult> {
  const loaded = await loadJoinableSession(code);
  if ("error" in loaded) return { errorKey: loaded.error };

  const [team] = await db
    .select({ id: teams.id, captainUserId: teams.captainUserId })
    .from(teams)
    .where(
      and(
        eq(teams.id, input.teamId),
        eq(teams.sessionId, loaded.session.id)
      )
    )
    .limit(1);
  if (!team) return { errorKey: "teamNotFound" };

  // Only the sitting captain may pass the role.
  if (team.captainUserId !== userId) {
    return { errorKey: "notCaptain" };
  }

  // Target must already be on this team.
  const [member] = await db
    .select({ id: teamMembers.id })
    .from(teamMembers)
    .where(
      and(
        eq(teamMembers.teamId, team.id),
        eq(teamMembers.userId, input.targetUserId)
      )
    )
    .limit(1);
  if (!member) return { errorKey: "targetNotMember" };

  await db
    .update(teams)
    .set({ captainUserId: input.targetUserId })
    .where(eq(teams.id, team.id));

  await broadcast(quizChannel(loaded.upperCode), PUSHER_EVENTS.scoresUpdated, {
    reason: "captain-changed",
  });

  return { ok: true };
}

export type SwitchTeamErrorKey = "sessionNotFound" | TeamSwitchErrorKey;

export type SwitchTeamResult =
  | { errorKey: SwitchTeamErrorKey }
  | { ok: true; teamId: string };

/**
 * Move the player to another team of the same session (the "joined the
 * wrong team" fix). Lobby only: once the first question starts, team
 * rosters are frozen because answers and points belong to teams. The
 * membership row moves (device fingerprint and join time kept), a
 * captain hands the role to the oldest teammate left, and a team left
 * empty is deleted so it doesn't linger on the TV.
 */
export async function switchTeam(
  userId: string,
  code: string,
  input: { teamId: string }
): Promise<SwitchTeamResult> {
  const upperCode = code.toUpperCase();
  const [session] = await db
    .select({
      id: gameSessions.id,
      status: gameSessions.status,
      maxTeamSize: quizzes.maxTeamSize,
    })
    .from(gameSessions)
    .innerJoin(quizzes, eq(quizzes.id, gameSessions.quizId))
    .where(eq(gameSessions.joinCode, upperCode))
    .limit(1);
  if (!session) return { errorKey: "sessionNotFound" };
  if (session.status !== "lobby") return { errorKey: "sessionNotJoinable" };

  const sessionTeams = await db
    .select({ id: teams.id, captainUserId: teams.captainUserId })
    .from(teams)
    .where(eq(teams.sessionId, session.id));
  const memberRows =
    sessionTeams.length === 0
      ? []
      : await db
          .select({ teamId: teamMembers.teamId, userId: teamMembers.userId })
          .from(teamMembers)
          .where(
            inArray(
              teamMembers.teamId,
              sessionTeams.map((t) => t.id)
            )
          )
          .orderBy(asc(teamMembers.joinedAt));

  const myTeamId = memberRows.find((m) => m.userId === userId)?.teamId;
  const currentTeam = sessionTeams.find((t) => t.id === myTeamId);
  const targetTeam = sessionTeams.find((t) => t.id === input.teamId);
  const membersOf = (teamId: string) =>
    memberRows.filter((m) => m.teamId === teamId).map((m) => m.userId);

  const decision = planTeamSwitch({
    status: session.status,
    maxTeamSize: session.maxTeamSize,
    userId,
    currentTeam: currentTeam
      ? { ...currentTeam, memberUserIds: membersOf(currentTeam.id) }
      : null,
    targetTeam: targetTeam
      ? { ...targetTeam, memberCount: membersOf(targetTeam.id).length }
      : null,
  });
  if ("errorKey" in decision) return decision;
  const { plan } = decision;

  // Every write re-checks "still in the lobby" inside one transaction, so
  // a host pressing Start at the same moment can't leave a half-moved
  // roster: either all of it happens before the start, or none of it.
  const stillInLobby = exists(
    db
      .select({ one: sql`1` })
      .from(gameSessions)
      .where(
        and(eq(gameSessions.id, session.id), eq(gameSessions.status, "lobby"))
      )
  );
  const isMemberOf = (teamId: string, memberUserId: string) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(teamMembers)
        .where(
          and(
            eq(teamMembers.teamId, teamId),
            eq(teamMembers.userId, memberUserId)
          )
        )
    );

  const move = db
    .update(teamMembers)
    .set({ teamId: plan.toTeamId })
    .where(
      and(
        eq(teamMembers.userId, userId),
        eq(teamMembers.teamId, plan.fromTeamId),
        stillInLobby
      )
    )
    .returning({ id: teamMembers.id });

  const followUps = [];
  if (plan.nextFromCaptainUserId) {
    followUps.push(
      db
        .update(teams)
        .set({ captainUserId: plan.nextFromCaptainUserId })
        .where(
          and(
            eq(teams.id, plan.fromTeamId),
            eq(teams.captainUserId, userId),
            isMemberOf(plan.fromTeamId, plan.nextFromCaptainUserId),
            stillInLobby
          )
        )
    );
  }
  if (plan.deleteFromTeam) {
    followUps.push(
      db
        .delete(teams)
        .where(
          and(
            eq(teams.id, plan.fromTeamId),
            notExists(
              db
                .select({ one: sql`1` })
                .from(teamMembers)
                .where(eq(teamMembers.teamId, plan.fromTeamId))
            ),
            stillInLobby
          )
        )
    );
  }
  if (plan.becomeTargetCaptain) {
    followUps.push(
      db
        .update(teams)
        .set({ captainUserId: userId })
        .where(
          and(
            eq(teams.id, plan.toTeamId),
            isNull(teams.captainUserId),
            isMemberOf(plan.toTeamId, userId)
          )
        )
    );
  }

  const [moved] = await db.batch([move, ...followUps]);
  if (moved.length === 0) {
    // The host started the game (or the roster changed) between our read
    // and the write; nothing was changed.
    return { errorKey: "sessionNotJoinable" };
  }

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.scoresUpdated, {
    reason: "member-switched",
  });

  return { ok: true, teamId: plan.toTeamId };
}

export async function submitTeamAnswer(
  userId: string,
  code: string,
  input: SubmitAnswerInput,
  // Captain's stake on a betting question; missing or "" means 0.
  rawWager: unknown = undefined,
  // The question the captain answered, as the phone showed it. A phone that
  // missed an update can still show an earlier question; without this
  // check its answer would be stored for the current one, unseen.
  answeredQuestionId: string | null = null
): Promise<SubmitAnswerResult> {
  // Taken on arrival, before any DB round-trip, so the deadline check
  // measures when the answer reached us.
  const nowMs = Date.now();
  const upperCode = code.toUpperCase();
  const [session] = await db
    .select({
      id: gameSessions.id,
      status: gameSessions.status,
      currentQuestionId: gameSessions.currentQuestionId,
      questionStartedAt: gameSessions.questionStartedAt,
      questionEndsAt: gameSessions.questionEndsAt,
    })
    .from(gameSessions)
    .where(eq(gameSessions.joinCode, upperCode))
    .limit(1);

  if (!session) {
    return { errorKey: "sessionNotFound" };
  }
  if (answeredQuestionId && answeredQuestionId !== session.currentQuestionId) {
    return { errorKey: "questionChanged" };
  }
  if (session.status !== "active" || !session.currentQuestionId) {
    return { errorKey: "sessionNotJoinable" };
  }
  if (!session.questionStartedAt || !session.questionEndsAt) {
    return { errorKey: "sessionNotJoinable" };
  }

  if (!isAnswerWindowOpen(session.questionEndsAt.valueOf(), nowMs)) {
    return { errorKey: "questionClosed" };
  }

  const [membership] = await db
    .select({
      teamId: teamMembers.teamId,
      captainUserId: teams.captainUserId,
      isActive: teams.isActive,
      totalScore: teams.totalScore,
    })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(
      and(eq(teams.sessionId, session.id), eq(teamMembers.userId, userId))
    )
    .limit(1);

  if (!membership) {
    return { errorKey: "teamNotFound" };
  }
  if (membership.captainUserId !== userId) {
    return { errorKey: "notCaptain" };
  }
  // Cutoff guard: a team eliminated by an earlier round's
  // advancement_top_n cutoff is locked out of submitting on subsequent
  // questions. UI also disables submit, but defense-in-depth on the
  // server prevents a curl-level bypass.
  if (!membership.isActive) {
    return { errorKey: "eliminated" };
  }

  const [question] = await db
    .select({
      id: questions.id,
      questionType: questions.questionType,
      correctAnswer: questions.correctAnswer,
      acceptableAnswers: questions.acceptableAnswers,
      translations: questions.translations,
      pointsBase: questions.pointsBase,
      isWager: questions.isWager,
      maxWager: questions.maxWager,
    })
    .from(questions)
    .where(eq(questions.id, session.currentQuestionId))
    .limit(1);

  // A block only groups sub-questions and is never answered itself.
  if (!question || question.questionType === "block") {
    return { errorKey: "unsupportedQuestionType" };
  }

  // Bilingual: a player on the EN locale may type the English answer,
  // so grade against base ∪ EN-overlay acceptable answers. Union only
  // widens acceptance — never rejects a previously-correct answer.
  const overlayAccept = getOverlay(question.translations, "en")
    ?.acceptableAnswers;
  // Re-read the narrowed type so the object below drops "block".
  const answerable = { ...question, questionType: question.questionType };
  const gradeQuestion = Array.isArray(overlayAccept)
    ? {
        ...answerable,
        acceptableAnswers: [
          ...getStringArray(question.acceptableAnswers),
          ...overlayAccept.filter((a): a is string => typeof a === "string"),
        ],
      }
    : answerable;

  const grade = gradeAnswer(gradeQuestion, input);
  if (!grade) {
    return { errorKey: "unsupportedQuestionType" };
  }

  // Betting question: the stake replaces the normal points. One answer per
  // team per question, so the team total read above is the score before.
  // The stake is capped by that total too (the phone offers the same cap).
  let wager: number | null = null;
  let pointsAwarded = grade.pointsAwarded;
  if (question.isWager) {
    const cap = wagerCap(
      question.maxWager ?? DEFAULT_MAX_WAGER,
      membership.totalScore
    );
    const parsedWager = wagerSchema(cap)
      .safeParse(rawWager === undefined || rawWager === null || rawWager === "" ? 0 : rawWager);
    if (!parsedWager.success) return { errorKey: "invalidWager" };
    wager = parsedWager.data;
    pointsAwarded = wagerPoints({
      wager,
      isCorrect: grade.isCorrect,
      scoreBefore: membership.totalScore,
    });
  }

  const timeToAnswerMs = Math.max(
    0,
    nowMs - session.questionStartedAt.valueOf()
  );

  const inserted = await db
    .insert(answers)
    .values({
      teamId: membership.teamId,
      questionId: question.id,
      submittedAnswer: grade.submittedAnswer,
      isCorrect: grade.isCorrect,
      timeToAnswerMs,
      pointsAwarded,
      wager,
    })
    .onConflictDoNothing()
    .returning({ id: answers.id });

  if (inserted.length === 0) {
    return { errorKey: "alreadySubmitted" };
  }

  // `!== 0`: a lost wager is negative points. GREATEST keeps the total at
  // 0 or above even if the score moved since it was read.
  if (pointsAwarded !== 0) {
    await db
      .update(teams)
      .set({
        totalScore: sql`GREATEST(0, ${teams.totalScore} + ${pointsAwarded})`,
      })
      .where(eq(teams.id, membership.teamId));
  }

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.scoresUpdated, {
    reason: "answer-submitted",
  });

  return { ok: true };
}

// --- Player state (read) — powers the mobile lobby/poll loop ---

function getStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function getCorrectAnswerLabel(
  questionType: string,
  correctAnswer: unknown,
  options: string[]
): string | null {
  if (questionType === "multiple_choice" && typeof correctAnswer === "number") {
    return options[correctAnswer] ?? null;
  }
  if (typeof correctAnswer === "string") return correctAnswer;
  if (typeof correctAnswer === "number") return String(correctAnswer);
  if (Array.isArray(correctAnswer)) {
    return correctAnswer
      .filter(
        (item): item is string | number =>
          typeof item === "string" || typeof item === "number"
      )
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

export type PlayStateResult =
  | { errorKey: "sessionNotFound" }
  | {
      ok: true;
      status: string;
      quizTheme: "modern" | "vintage" | "neon";
      serverNowMs: number;
      timerEndsAtMs: number | null;
      joinable: boolean;
      myTeam: {
        id: string;
        name: string;
        color: string;
        avatarEmoji: string;
        isCaptain: boolean;
      } | null;
      teams: {
        id: string;
        name: string;
        color: string;
        avatarEmoji: string;
        totalScore: number;
        isActive: boolean;
      }[];
      members: {
        id: string;
        name: string;
        isCaptain: boolean;
        isYou: boolean;
      }[];
      question: {
        id: string;
        questionType: string;
        questionText: string;
        options: string[];
        maxPoints: number;
        timeLimitSeconds: number;
        blankCount: number;
        signedImageUrl: string | null;
        mediaBlurPx: number | null;
        mediaAttribution: string | null;
        correctAnswerLabel: string | null;
      } | null;
      hasSubmitted: boolean;
      teamResult: {
        isCorrect: boolean;
        pointsAwarded: number;
        submittedAnswer: unknown;
      } | null;
      isEliminated: boolean;
      cutoffApplied: boolean;
      // Mid-block: the answer and the team's result are kept back until
      // the block's last part is revealed (see block-reveal.ts).
      blockResultsHidden: boolean;
      // After the block's last part: every correct answer and each team's
      // block points. Null otherwise, so nothing leaks mid-block.
      blockSummary: BlockSummary | null;
    };

/**
 * Everything a player phone needs in one read — used by the mobile poll
 * loop (no Pusher client in RN). Mirrors the web lobby page's shaping but
 * is hardened for an API surface: the correct answer and the team's
 * correctness/points are withheld until the host reveals (a player must
 * not be able to read them out of the JSON during `active`).
 */
export async function getPlayState(
  userId: string,
  code: string,
  // Base for links into this app (the blurred picture), e.g.
  // https://meloman.bg.
  origin: string
): Promise<PlayStateResult> {
  const upperCode = code.toUpperCase();

  const [sessionRow] = await db
    .select({
      id: gameSessions.id,
      status: gameSessions.status,
      pausedFromStatus: gameSessions.pausedFromStatus,
      roundBreakPhase: gameSessions.roundBreakPhase,
      currentQuestionId: gameSessions.currentQuestionId,
      questionEndsAt: gameSessions.questionEndsAt,
      quizTheme: quizzes.theme,
    })
    .from(gameSessions)
    .innerJoin(quizzes, eq(quizzes.id, gameSessions.quizId))
    .where(eq(gameSessions.joinCode, upperCode))
    .limit(1);

  if (!sessionRow) return { errorKey: "sessionNotFound" };

  const serverNowMs = Date.now();
  // The API has no locale; the summary is built in the base language.
  const blockReveal = await loadBlockReveal({
    sessionId: sessionRow.id,
    status: sessionRow.status,
    pausedFromStatus: sessionRow.pausedFromStatus,
    currentQuestionId: sessionRow.currentQuestionId,
    locale: "bg",
  });
  const blockResultsHidden = blockReveal.mode === "hidden";
  // During the round-break intermission the host may re-score answers,
  // so the last question's result is held back until it ends.
  const revealed =
    !blockResultsHidden &&
    (sessionRow.status === "reveal" ||
      (sessionRow.status === "between_rounds" && !reviewOpen(sessionRow)) ||
      sessionRow.status === "finished");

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
    .where(eq(teams.sessionId, sessionRow.id));

  const [myMembership] =
    sessionTeams.length > 0
      ? await db
          .select({ teamId: teamMembers.teamId })
          .from(teamMembers)
          .where(
            and(
              eq(teamMembers.userId, userId),
              inArray(
                teamMembers.teamId,
                sessionTeams.map((t) => t.id)
              )
            )
          )
          .limit(1)
      : [];

  const myTeam = myMembership
    ? (sessionTeams.find((t) => t.id === myMembership.teamId) ?? null)
    : null;

  const leaderboard = blockReveal
    .maskScores(sessionTeams)
    .map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      avatarEmoji: t.avatarEmoji,
      totalScore: t.totalScore,
      isActive: t.isActive,
    }))
    .sort((a, b) => b.totalScore - a.totalScore);

  let members: {
    id: string;
    name: string;
    isCaptain: boolean;
    isYou: boolean;
  }[] = [];
  if (myTeam) {
    const rows = await db
      .select({
        id: teamMembers.id,
        userId: teamMembers.userId,
        anonymousName: teamMembers.anonymousName,
        displayName: users.displayName,
      })
      .from(teamMembers)
      .leftJoin(users, eq(users.id, teamMembers.userId))
      .where(eq(teamMembers.teamId, myTeam.id))
      .orderBy(asc(teamMembers.joinedAt));
    members = rows.map((m) => ({
      id: m.id,
      name: m.displayName ?? m.anonymousName ?? "Player",
      isCaptain: m.userId === myTeam.captainUserId,
      isYou: m.userId === userId,
    }));
  }

  let question: Extract<
    PlayStateResult,
    { ok: true }
  >["question"] = null;
  let hasSubmitted = false;
  let teamResult: Extract<
    PlayStateResult,
    { ok: true }
  >["teamResult"] = null;

  if (sessionRow.currentQuestionId) {
    const [q] = await db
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
      })
      .from(questions)
      .where(eq(questions.id, sessionRow.currentQuestionId))
      .limit(1);

    if (q) {
      // Read first, answer second: no question text while its clip plays,
      // no options until the host opens the answers.
      const status = sessionRow.status;
      const textVisible = isQuestionTextVisible(status);
      const options = areAnswersVisible(status)
        ? getStringArray(q.options)
        : [];
      // Audio is never streamed to phones (CLAUDE.md §4.9 — plays on the
      // venue PA only). Image-reveal shows the TV's photo: blurred on the
      // server until the reveal (see blurred-image.ts), sharp after it.
      let signedImageUrl: string | null = null;
      if (q.questionType === "image_reveal" && q.mediaUrl) {
        if (!revealed) {
          signedImageUrl =
            origin +
            blurredImagePath(
              q.id,
              q.mediaUrl,
              q.mediaBlurPx ?? IMAGE_BLUR_DEFAULT_PX
            );
        } else {
          try {
            signedImageUrl = await getDownloadUrl(q.mediaUrl);
          } catch (err) {
            console.error("R2 image signed URL failed (play api):", err);
          }
        }
      }
      question = {
        id: q.id,
        questionType: q.questionType,
        questionText: textVisible ? q.questionText : "",
        options,
        maxPoints: getMaxPoints(
          q.questionType,
          q.pointsBase,
          q.correctAnswer
        ),
        timeLimitSeconds: q.timeLimitSeconds,
        blankCount: getBlankCount(q.questionType, q.correctAnswer),
        signedImageUrl,
        mediaBlurPx: q.mediaBlurPx ?? null,
        // The photo credit can name the answer ("Image from Wikipedia
        // (Freddie Mercury)…"), so it comes with the reveal too.
        mediaAttribution: revealed ? (q.mediaAttribution ?? null) : null,
        correctAnswerLabel: revealed
          ? getCorrectAnswerLabel(q.questionType, q.correctAnswer, options)
          : null,
      };

      if (myTeam) {
        const [existing] = await db
          .select({
            isCorrect: answers.isCorrect,
            pointsAwarded: answers.pointsAwarded,
            submittedAnswer: answers.submittedAnswer,
          })
          .from(answers)
          .where(
            and(
              eq(answers.teamId, myTeam.id),
              eq(answers.questionId, sessionRow.currentQuestionId)
            )
          )
          .limit(1);
        hasSubmitted = existing !== undefined;
        if (existing && revealed) {
          teamResult = {
            isCorrect: existing.isCorrect,
            pointsAwarded: existing.pointsAwarded,
            submittedAnswer: existing.submittedAnswer,
          };
        }
      }
    }
  }

  return {
    ok: true,
    status: sessionRow.status,
    quizTheme: sessionRow.quizTheme,
    serverNowMs,
    timerEndsAtMs: sessionRow.questionEndsAt?.valueOf() ?? null,
    joinable: sessionRow.status === "lobby",
    myTeam: myTeam
      ? {
          id: myTeam.id,
          name: myTeam.name,
          color: myTeam.color,
          avatarEmoji: myTeam.avatarEmoji,
          isCaptain: myTeam.captainUserId === userId,
        }
      : null,
    teams: leaderboard,
    members,
    question,
    hasSubmitted,
    teamResult,
    isEliminated: myTeam ? !myTeam.isActive : false,
    cutoffApplied: sessionTeams.some((t) => !t.isActive),
    blockResultsHidden,
    blockSummary: blockReveal.mode === "summary" ? blockReveal.summary : null,
  };
}
