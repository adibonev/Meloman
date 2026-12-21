"use server";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@meloman/db";
import {
  answers,
  gameSessions,
  questions,
  rounds,
  teams,
} from "@meloman/db/schema";
import { auth } from "@/auth";
import { broadcast, PUSHER_EVENTS, quizChannel } from "@/lib/pusher-server";
import { wagerPoints } from "@/lib/live-quiz/wager";
import { playableQuestionOrder } from "@/lib/live-quiz/question-order";
import { questionAfter } from "@/lib/live-quiz/round-intro";
import {
  isPausable,
  openingStatus,
  statusAfterClip,
  type OpeningStatus,
  type SessionStatus,
} from "@/lib/live-quiz/question-phase";
import {
  isReviewableQuestion,
  roundBreakNextStep,
  roundBreakPhaseOf,
  roundEndStep,
  type RoundBreakPhase,
} from "@/lib/live-quiz/answer-review";
import { publishPendingReviews } from "@/lib/live-quiz/answer-review-service";
import { stepBackTarget } from "@/lib/live-quiz/step-back";

type HostActionErrorKey =
  | "unauthorized"
  | "forbidden"
  | "notFound"
  | "invalidState"
  | "noQuestions"
  | "noCurrentQuestion"
  | "answerNotFound"
  | "wrongQuestionType"
  | "generic";

type HostActionResult = { errorKey: HostActionErrorKey } | { ok: true };

type HostSessionRow = {
  id: string;
  hostId: string;
  status: SessionStatus;
  quizId: string;
  currentQuestionId: string | null;
  questionStartedAt: Date | null;
  questionEndsAt: Date | null;
  pausedAt: Date | null;
  pausedFromStatus: SessionStatus | null;
  roundBreakPhase: RoundBreakPhase | null;
};

async function loadHostSession(code: string): Promise<
  | { errorKey: HostActionErrorKey }
  | { session: HostSessionRow; upperCode: string }
> {
  const session = await auth();
  if (!session?.user?.id) {
    return { errorKey: "unauthorized" };
  }

  const upperCode = code.toUpperCase();
  const [row] = await db
    .select({
      id: gameSessions.id,
      hostId: gameSessions.hostId,
      status: gameSessions.status,
      quizId: gameSessions.quizId,
      currentQuestionId: gameSessions.currentQuestionId,
      questionStartedAt: gameSessions.questionStartedAt,
      questionEndsAt: gameSessions.questionEndsAt,
      pausedAt: gameSessions.pausedAt,
      pausedFromStatus: gameSessions.pausedFromStatus,
      roundBreakPhase: gameSessions.roundBreakPhase,
    })
    .from(gameSessions)
    .where(eq(gameSessions.joinCode, upperCode))
    .limit(1);

  if (!row) {
    return { errorKey: "notFound" };
  }
  if (row.hostId !== session.user.id) {
    return { errorKey: "forbidden" };
  }

  return {
    session: {
      id: row.id,
      hostId: row.hostId,
      status: row.status,
      quizId: row.quizId,
      currentQuestionId: row.currentQuestionId ?? null,
      questionStartedAt: row.questionStartedAt ?? null,
      questionEndsAt: row.questionEndsAt ?? null,
      pausedAt: row.pausedAt ?? null,
      pausedFromStatus: row.pausedFromStatus ?? null,
      roundBreakPhase: row.roundBreakPhase ?? null,
    },
    upperCode,
  };
}

// Per-round cutoff: takes the currently-active teams (is_active=true),
// keeps the top N by total_score, marks the rest as is_active=false.
// Returns the number of teams eliminated. No-op if topN is null or
// covers the whole field. Idempotent on its own — calling it twice with
// the same N would have no effect because the bottom teams are already
// inactive after the first call.
async function applyRoundCutoff(
  sessionId: string,
  topN: number | null
): Promise<number> {
  if (topN === null || topN <= 0) return 0;

  const active = await db
    .select({ id: teams.id })
    .from(teams)
    .where(and(eq(teams.sessionId, sessionId), eq(teams.isActive, true)))
    .orderBy(desc(teams.totalScore), asc(teams.joinedAt));

  if (active.length <= topN) return 0;

  const eliminatedIds = active.slice(topN).map((t) => t.id);
  if (eliminatedIds.length === 0) return 0;

  await db
    .update(teams)
    .set({ isActive: false })
    .where(inArray(teams.id, eliminatedIds));

  return eliminatedIds.length;
}

async function loadOrderedQuestions(quizId: string) {
  const rows = await db
    .select({
      id: questions.id,
      questionType: questions.questionType,
      isWager: questions.isWager,
      adminReview: questions.adminReview,
      orderIndex: questions.orderIndex,
      parentQuestionId: questions.parentQuestionId,
      subIndex: questions.subIndex,
      timeLimitSeconds: questions.timeLimitSeconds,
      mediaUrl: questions.mediaUrl,
      mediaType: questions.mediaType,
      roundId: questions.roundId,
      roundOrderIndex: rounds.orderIndex,
      roundType: rounds.roundType,
      advancementTopN: rounds.advancementTopN,
      questionFirst: rounds.questionFirst,
    })
    .from(questions)
    .innerJoin(rounds, eq(rounds.id, questions.roundId))
    .where(eq(rounds.quizId, quizId))
    .orderBy(asc(rounds.orderIndex), asc(questions.orderIndex));
  // Each question opens in `listening` when the TV plays an audio clip for
  // it (its own or its block's), else in `reading`, or straight in `active`
  // when its round skips the question-first step.
  const byId = new Map(rows.map((row) => [row.id, row]));
  const withOpening = rows.map((row) => ({
    ...row,
    opening: openingStatus(
      row,
      row.parentQuestionId ? (byId.get(row.parentQuestionId) ?? null) : null,
      row.questionFirst
    ),
  }));
  // Block questions are skipped; their sub-questions play in their place.
  return playableQuestionOrder(withOpening);
}

// The answer timer of a question whose answers open now.
function answerWindow(timeLimitSeconds: number, nowMs: number) {
  return {
    startedAt: new Date(nowMs),
    endsAt: new Date(nowMs + Math.max(1, timeLimitSeconds) * 1000),
  };
}

// Puts a question on screen in its opening phase. Usually that is only the
// question (or first its audio clip), with no answers and no timer yet: the
// timer starts in openAnswersAction, on the host's next press. In a round
// without the question-first step it opens in `active`, so the timer
// starts now.
async function openQuestion(
  sessionId: string,
  upperCode: string,
  question: { id: string; opening: OpeningStatus; timeLimitSeconds: number }
) {
  const nowMs = Date.now();
  const window =
    question.opening === "active"
      ? answerWindow(question.timeLimitSeconds, nowMs)
      : null;

  await db
    .update(gameSessions)
    .set({
      status: question.opening,
      currentQuestionId: question.id,
      questionStartedAt: window?.startedAt ?? null,
      questionEndsAt: window?.endsAt ?? null,
    })
    .where(eq(gameSessions.id, sessionId));

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.questionStarted, {
    questionId: question.id,
    phase: question.opening,
    ...(window
      ? {
          startedAt: window.startedAt.valueOf(),
          endsAt: window.endsAt.valueOf(),
        }
      : {}),
    serverNow: nowMs,
  });
}

// Lobby → rules slide of round 1 (status round_intro). The first question
// starts with startRoundAction, so nothing about it is sent yet and
// current_question_id stays null (see lib/live-quiz/round-intro.ts).
export async function startQuizAction(code: string): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  if (session.status !== "lobby") {
    return { errorKey: "invalidState" };
  }

  const ordered = await loadOrderedQuestions(session.quizId);
  if (ordered.length === 0) {
    return { errorKey: "noQuestions" };
  }

  const startedAt = new Date();
  await db
    .update(gameSessions)
    .set({
      status: "round_intro",
      currentQuestionId: null,
      questionStartedAt: null,
      questionEndsAt: null,
      startedAt,
    })
    .where(eq(gameSessions.id, session.id));

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.scoresUpdated, {
    reason: "round-intro",
  });

  return { ok: true };
}

// Rules slide → the round's first question, in its opening phase.
export async function startRoundAction(code: string): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  if (session.status !== "round_intro") {
    return { errorKey: "invalidState" };
  }

  const ordered = await loadOrderedQuestions(session.quizId);
  if (ordered.length === 0) {
    return { errorKey: "noQuestions" };
  }

  const next = questionAfter(ordered, session.currentQuestionId);
  if (!next) {
    // Nothing left to play (questions deleted mid-quiz): end the quiz
    // rather than leave the room on a slide with no way forward.
    const finishedAt = new Date();
    await db
      .update(gameSessions)
      .set({ status: "finished", finishedAt })
      .where(eq(gameSessions.id, session.id));

    await broadcast(quizChannel(upperCode), PUSHER_EVENTS.sessionFinished, {
      serverNow: finishedAt.valueOf(),
    });

    return { ok: true };
  }

  // Only the question (or first its clip); the answers and the timer come
  // with openAnswersAction.
  await openQuestion(session.id, upperCode, next);

  return { ok: true };
}

// Clip finished on the TV (or the host skipped it): listening → reading,
// the question text appears; or listening → active (question, answers and
// timer together) when the round skips the question-first step.
// `questionId` guards against a late "ended" from the previous question's
// clip. Calling it again once the question has moved on to that status is a
// harmless no-op, so a replay of the clip later never hides or re-shows
// anything.
export async function showQuestionAction(
  code: string,
  questionId?: string
): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  if (!session.currentQuestionId) {
    return { errorKey: "noCurrentQuestion" };
  }
  if (questionId && questionId !== session.currentQuestionId) {
    return { errorKey: "invalidState" };
  }
  // Past the clip only `reading` / `active` can be where it went (a no-op);
  // a revealed question never goes back.
  if (
    session.status !== "listening" &&
    session.status !== "reading" &&
    session.status !== "active"
  ) {
    return { errorKey: "invalidState" };
  }

  const [question] = await db
    .select({
      timeLimitSeconds: questions.timeLimitSeconds,
      questionFirst: rounds.questionFirst,
    })
    .from(questions)
    .innerJoin(rounds, eq(rounds.id, questions.roundId))
    .where(eq(questions.id, session.currentQuestionId))
    .limit(1);
  if (!question) {
    return { errorKey: "noCurrentQuestion" };
  }

  const next = statusAfterClip(question.questionFirst);
  if (session.status === next) return { ok: true };
  if (session.status !== "listening") {
    return { errorKey: "invalidState" };
  }

  const nowMs = Date.now();
  const window =
    next === "active" ? answerWindow(question.timeLimitSeconds, nowMs) : null;

  // Conditional on the status so two callers (clip end + the host's
  // press) can't both move it on.
  const moved = await db
    .update(gameSessions)
    .set(
      window
        ? {
            status: next,
            questionStartedAt: window.startedAt,
            questionEndsAt: window.endsAt,
          }
        : { status: next }
    )
    .where(
      and(
        eq(gameSessions.id, session.id),
        eq(gameSessions.status, "listening")
      )
    )
    .returning({ id: gameSessions.id });
  if (moved.length === 0) return { ok: true };

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.questionStarted, {
    questionId: session.currentQuestionId,
    phase: next,
    ...(window
      ? {
          startedAt: window.startedAt.valueOf(),
          endsAt: window.endsAt.valueOf(),
        }
      : {}),
    serverNow: nowMs,
  });

  return { ok: true };
}

// The host's second press: reading → active. The options / answer field
// appear and the answer timer starts now, so the time spent reading the
// question is not taken from the answer time.
export async function openAnswersAction(
  code: string
): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  if (session.status !== "reading") {
    return { errorKey: "invalidState" };
  }
  if (!session.currentQuestionId) {
    return { errorKey: "noCurrentQuestion" };
  }

  const [question] = await db
    .select({ timeLimitSeconds: questions.timeLimitSeconds })
    .from(questions)
    .where(eq(questions.id, session.currentQuestionId))
    .limit(1);
  if (!question) {
    return { errorKey: "noCurrentQuestion" };
  }

  const nowMs = Date.now();
  const { startedAt, endsAt } = answerWindow(question.timeLimitSeconds, nowMs);

  const moved = await db
    .update(gameSessions)
    .set({
      status: "active",
      questionStartedAt: startedAt,
      questionEndsAt: endsAt,
    })
    .where(
      and(eq(gameSessions.id, session.id), eq(gameSessions.status, "reading"))
    )
    .returning({ id: gameSessions.id });
  if (moved.length === 0) {
    return { errorKey: "invalidState" };
  }

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.questionStarted, {
    questionId: session.currentQuestionId,
    phase: "active",
    startedAt: startedAt.valueOf(),
    endsAt: endsAt.valueOf(),
    serverNow: nowMs,
  });

  return { ok: true };
}

export async function revealAnswerAction(
  code: string
): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  if (session.status !== "active") {
    return { errorKey: "invalidState" };
  }
  if (!session.currentQuestionId) {
    return { errorKey: "noCurrentQuestion" };
  }

  await db
    .update(gameSessions)
    .set({ status: "reveal" })
    .where(eq(gameSessions.id, session.id));

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.questionRevealed, {
    questionId: session.currentQuestionId,
    serverNow: Date.now(),
  });

  return { ok: true };
}

// "← Назад": undo the host's last press on a question that is not yet
// revealed (see step-back.ts for where it goes). Answers sent while the
// timer ran by mistake are deleted and their points taken back, so the
// teams can answer again when the question reopens.
export async function stepBackAction(code: string): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;
  const currentQuestionId = session.currentQuestionId;
  if (!currentQuestionId) {
    return { errorKey: "noCurrentQuestion" };
  }

  const ordered = await loadOrderedQuestions(session.quizId);
  const target = stepBackTarget({
    status: session.status,
    currentQuestionId,
    ordered,
  });
  if (!target) {
    return { errorKey: "invalidState" };
  }

  const cleared = { questionStartedAt: null, questionEndsAt: null };
  const values =
    target.kind === "reading"
      ? { status: "reading" as const, ...cleared }
      : target.kind === "previousReveal"
        ? {
            status: "reveal" as const,
            currentQuestionId: target.questionId,
            ...cleared,
          }
        : {
            status: "round_intro" as const,
            currentQuestionId: target.afterQuestionId,
            ...cleared,
          };

  // Conditional on the status and the question: a timer that ran out (the
  // auto-reveal) or a second press in the meantime wins, nothing is undone
  // twice.
  const moved = await db
    .update(gameSessions)
    .set(values)
    .where(
      and(
        eq(gameSessions.id, session.id),
        eq(gameSessions.status, session.status),
        eq(gameSessions.currentQuestionId, currentQuestionId)
      )
    )
    .returning({ id: gameSessions.id });
  if (moved.length === 0) {
    return { errorKey: "invalidState" };
  }

  // Answers exist only once the timer ran.
  if (session.status === "active") {
    const removed = await db
      .delete(answers)
      .where(
        and(
          eq(answers.questionId, currentQuestionId),
          inArray(
            answers.teamId,
            db
              .select({ id: teams.id })
              .from(teams)
              .where(eq(teams.sessionId, session.id))
          )
        )
      )
      .returning({
        teamId: answers.teamId,
        pointsAwarded: answers.pointsAwarded,
      });
    for (const answer of removed) {
      if (answer.pointsAwarded === 0) continue;
      await db
        .update(teams)
        .set({
          totalScore: sql`GREATEST(0, ${teams.totalScore} - ${answer.pointsAwarded})`,
        })
        .where(eq(teams.id, answer.teamId));
    }
  }

  const serverNow = Date.now();
  if (target.kind === "reading") {
    await broadcast(quizChannel(upperCode), PUSHER_EVENTS.questionStarted, {
      questionId: currentQuestionId,
      phase: "reading",
      serverNow,
    });
  } else if (target.kind === "previousReveal") {
    await broadcast(quizChannel(upperCode), PUSHER_EVENTS.questionRevealed, {
      questionId: target.questionId,
      serverNow,
    });
  } else {
    await broadcast(quizChannel(upperCode), PUSHER_EVENTS.scoresUpdated, {
      reason: "round-intro",
    });
  }

  return { ok: true };
}

export async function nextQuestionAction(
  code: string
): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  if (session.status !== "reveal") {
    return { errorKey: "invalidState" };
  }
  if (!session.currentQuestionId) {
    return { errorKey: "noCurrentQuestion" };
  }

  const ordered = await loadOrderedQuestions(session.quizId);
  if (ordered.length === 0) {
    return { errorKey: "noQuestions" };
  }

  const index = ordered.findIndex(
    (question) => question.id === session.currentQuestionId
  );
  if (index === -1) {
    return { errorKey: "noCurrentQuestion" };
  }

  // End of a round (the last one included). A round with questions the
  // admin ticked for review opens the intermission slide, where the host
  // reviews them; otherwise the ranking (without points) comes at once,
  // or the podium after the last round. continueFromBetweenRoundsAction
  // takes it from there.
  const current = ordered[index];
  const next = ordered[index + 1];
  if (!next || next.roundId !== current.roundId) {
    const step = roundEndStep({
      roundHasReviewable: ordered.some(
        (q) => q.roundId === current.roundId && isReviewableQuestion(q)
      ),
      hasNextQuestion: Boolean(next),
    });

    if (step === "finish") {
      const finishedAt = new Date();
      await db
        .update(gameSessions)
        .set({ status: "finished", finishedAt })
        .where(eq(gameSessions.id, session.id));

      await broadcast(quizChannel(upperCode), PUSHER_EVENTS.sessionFinished, {
        serverNow: finishedAt.valueOf(),
      });

      return { ok: true };
    }

    await db
      .update(gameSessions)
      .set({ status: "between_rounds", roundBreakPhase: step })
      .where(eq(gameSessions.id, session.id));

    await broadcast(quizChannel(upperCode), PUSHER_EVENTS.scoresUpdated, {
      reason: "between-rounds",
    });

    return { ok: true };
  }

  await openQuestion(session.id, upperCode, next);

  return { ok: true };
}

export async function continueFromBetweenRoundsAction(
  code: string
): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  if (session.status !== "between_rounds") {
    return { errorKey: "invalidState" };
  }
  if (!session.currentQuestionId) {
    return { errorKey: "noCurrentQuestion" };
  }

  const ordered = await loadOrderedQuestions(session.quizId);
  if (ordered.length === 0) {
    return { errorKey: "noQuestions" };
  }

  const index = ordered.findIndex(
    (question) => question.id === session.currentQuestionId
  );
  if (index === -1) {
    return { errorKey: "noCurrentQuestion" };
  }

  const current = ordered[index];
  const next = ordered[index + 1];
  const phase = roundBreakPhaseOf(session) ?? "ranking";
  const step = roundBreakNextStep({ phase, hasNextQuestion: Boolean(next) });

  // Leaving the intermission makes the points changed during it visible.
  // Published after the state change: review writes require the
  // intermission, so none can land after this and stay hidden.
  const publishReviews = () =>
    phase === "intermission"
      ? publishPendingReviews(session.id)
      : Promise.resolve();

  if (step === "ranking") {
    await db
      .update(gameSessions)
      .set({ roundBreakPhase: "ranking" })
      .where(eq(gameSessions.id, session.id));
    await publishReviews();

    await broadcast(quizChannel(upperCode), PUSHER_EVENTS.scoresUpdated, {
      reason: "round-ranking",
    });

    return { ok: true };
  }

  if (step === "finish" || !next) {
    // After the last round's intermission: the podium with final points.
    const finishedAt = new Date();
    await db
      .update(gameSessions)
      .set({ status: "finished", finishedAt, roundBreakPhase: null })
      .where(eq(gameSessions.id, session.id));
    await publishReviews();

    await broadcast(quizChannel(upperCode), PUSHER_EVENTS.sessionFinished, {
      serverNow: finishedAt.valueOf(),
    });

    return { ok: true };
  }

  // Apply the cutoff for the round we just finished. The cutoff config
  // lives on the previous round (current.advancementTopN means "after
  // this round, top N continue").
  await applyRoundCutoff(session.id, current.advancementTopN);

  // Then the next round's rules slide; startRoundAction starts its first
  // question. current_question_id stays on the last played question.
  await db
    .update(gameSessions)
    .set({
      status: "round_intro",
      roundBreakPhase: null,
      questionStartedAt: null,
      questionEndsAt: null,
    })
    .where(eq(gameSessions.id, session.id));

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.scoresUpdated, {
    reason: "round-intro",
  });

  return { ok: true };
}

export async function pauseSessionAction(
  code: string
): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  // Pause is only valid while a question is on screen (listening, reading,
  // active, reveal). Lobby has no timer to freeze; paused→paused is a
  // no-op; finished sessions stay finished.
  if (!isPausable(session.status)) {
    return { errorKey: "invalidState" };
  }

  const pausedAt = new Date();

  await db
    .update(gameSessions)
    .set({
      status: "paused",
      pausedAt,
      pausedFromStatus: session.status,
    })
    .where(eq(gameSessions.id, session.id));

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.sessionPaused, {
    pausedAt: pausedAt.valueOf(),
    serverNow: pausedAt.valueOf(),
  });

  return { ok: true };
}

export async function resumeSessionAction(
  code: string
): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  if (session.status !== "paused") {
    return { errorKey: "invalidState" };
  }
  // Defensive: pausedFromStatus must be a pausable status. If it ever got
  // into an unexpected state (e.g. manual DB edit), bail rather than
  // silently corrupt the session.
  const target = session.pausedFromStatus;
  if (!isPausable(target)) {
    return { errorKey: "invalidState" };
  }

  const nowMs = Date.now();
  const pauseDurationMs = session.pausedAt
    ? Math.max(0, nowMs - session.pausedAt.valueOf())
    : 0;

  // Only `active` carries a live timer; for the others (listening, reading,
  // reveal) we just flip the status back.
  // Shifting both timestamps preserves the player's remaining time and keeps
  // time-to-answer math accurate (CLAUDE.md §4.4 server-authoritative timing).
  const shouldShiftTimer =
    target === "active" &&
    session.questionStartedAt !== null &&
    session.questionEndsAt !== null;
  const nextStartedAt = shouldShiftTimer
    ? new Date(session.questionStartedAt!.valueOf() + pauseDurationMs)
    : session.questionStartedAt;
  const nextEndsAt = shouldShiftTimer
    ? new Date(session.questionEndsAt!.valueOf() + pauseDurationMs)
    : session.questionEndsAt;

  await db
    .update(gameSessions)
    .set({
      status: target,
      pausedAt: null,
      pausedFromStatus: null,
      questionStartedAt: nextStartedAt,
      questionEndsAt: nextEndsAt,
    })
    .where(eq(gameSessions.id, session.id));

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.sessionResumed, {
    status: target,
    questionStartedAt: nextStartedAt?.valueOf() ?? null,
    questionEndsAt: nextEndsAt?.valueOf() ?? null,
    serverNow: nowMs,
  });

  return { ok: true };
}

// Question types where override makes sense. Multiple choice / decade are
// auto-graded against unambiguous values; lyric_blank scoring is per-blank
// and we don't yet expose per-blank override in the UI.
const OVERRIDABLE_QUESTION_TYPES = [
  "open_text",
  "audio",
  "image_reveal",
  "emoji",
] as const;
type OverridableType = (typeof OVERRIDABLE_QUESTION_TYPES)[number];

function isOverridable(value: string): value is OverridableType {
  return (OVERRIDABLE_QUESTION_TYPES as readonly string[]).includes(value);
}

export async function overrideAnswerAction(
  code: string,
  answerId: string,
  markCorrect: boolean
): Promise<HostActionResult> {
  const loaded = await loadHostSession(code);
  if ("errorKey" in loaded) return loaded;

  const { session, upperCode } = loaded;

  // Override is only meaningful while we're showing the answer. Earlier
  // states would let the host pre-decide; later states (finished) should
  // not move the leaderboard. Allow paused so a host who paused mid-reveal
  // can still adjudicate.
  if (
    session.status !== "reveal" &&
    !(session.status === "paused" && session.pausedFromStatus === "reveal")
  ) {
    return { errorKey: "invalidState" };
  }

  // Pull the answer joined to its team and question. The team must belong
  // to this session — otherwise a host could mutate scores in someone
  // else's quiz by guessing answer ids.
  const [row] = await db
    .select({
      answerId: answers.id,
      teamId: answers.teamId,
      teamSessionId: teams.sessionId,
      pointsAwarded: answers.pointsAwarded,
      isCorrect: answers.isCorrect,
      questionType: questions.questionType,
      pointsBase: questions.pointsBase,
      wager: answers.wager,
      teamTotal: teams.totalScore,
    })
    .from(answers)
    .innerJoin(teams, eq(teams.id, answers.teamId))
    .innerJoin(questions, eq(questions.id, answers.questionId))
    .where(and(eq(answers.id, answerId), eq(teams.sessionId, session.id)))
    .limit(1);

  if (!row) {
    return { errorKey: "answerNotFound" };
  }
  if (!isOverridable(row.questionType)) {
    return { errorKey: "wrongQuestionType" };
  }

  // A betting answer is re-scored from its stake; the team's score before
  // this answer is its total minus what the answer gave.
  const newPoints =
    row.wager !== null
      ? wagerPoints({
          wager: row.wager,
          isCorrect: markCorrect,
          scoreBefore: row.teamTotal - row.pointsAwarded,
        })
      : markCorrect
        ? row.pointsBase
        : 0;
  const delta = newPoints - row.pointsAwarded;

  // No-op short-circuit: nothing to update if the requested state matches
  // current state. Still set host_override flag so the audit trail shows
  // a human reviewed it.
  await db
    .update(answers)
    .set({
      isCorrect: markCorrect,
      pointsAwarded: newPoints,
      hostOverride: true,
    })
    .where(eq(answers.id, row.answerId));

  if (delta !== 0) {
    await db
      .update(teams)
      .set({ totalScore: sql`GREATEST(0, ${teams.totalScore} + ${delta})` })
      .where(eq(teams.id, row.teamId));
  }

  await broadcast(quizChannel(upperCode), PUSHER_EVENTS.scoresUpdated, {
    reason: "host-override",
  });

  return { ok: true };
}
