"use server";

import { and, asc, eq, isNull, or } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { db } from "@meloman/db";
import { questions, rounds } from "@meloman/db/schema";
import { auth } from "@/auth";
import { redirect } from "@/i18n/navigation";
import {
  createRoundSchema,
  questionFirstFromForm,
} from "@/lib/schemas/round";
import { verifyUploadedMedia } from "@/lib/uploaded-media";

export async function updateRoundAction(
  quizId: string,
  roundId: string,
  formData: FormData
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { errorKey: "unauthorized" as const };
  }
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return { errorKey: "forbidden" as const };
  }

  const raw = {
    title: formData.get("title"),
    roundType: formData.get("roundType"),
    introSlideText: formData.get("introSlideText") ?? "",
    advancementTopN: formData.get("advancementTopN") ?? 0,
    questionFirst: questionFirstFromForm(formData.get("questionFirst")),
  };

  const parsed = createRoundSchema.safeParse(raw);
  if (!parsed.success) {
    return { errorKey: "invalidData" as const };
  }

  const [existing] = await db
    .select({ id: rounds.id })
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.quizId, quizId)))
    .limit(1);

  if (!existing) {
    return { errorKey: "notFound" as const };
  }

  // Schema enforces 0 as "no cutoff" but we store NULL in the DB so the
  // type stays "missing" rather than "explicit zero". Aligns with the
  // server logic in applyRoundCutoff which short-circuits on null.
  await db
    .update(rounds)
    .set({
      title: parsed.data.title,
      roundType: parsed.data.roundType,
      introSlideText: parsed.data.introSlideText ?? null,
      advancementTopN:
        parsed.data.advancementTopN > 0 ? parsed.data.advancementTopN : null,
      questionFirst: parsed.data.questionFirst,
    })
    .where(eq(rounds.id, roundId));

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}`, locale });
}

// Guest-host final round (CLAUDE.md §3.1). The video file is binary so
// it can't ride the createRoundSchema text parse — handled separately,
// mirroring the audio-question upload: validate, upload to R2, store the
// key (never a signed URL) on rounds.guest_video_url.
export async function uploadRoundGuestVideoAction(
  quizId: string,
  roundId: string,
  formData: FormData
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { errorKey: "unauthorized" as const };
  }
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return { errorKey: "forbidden" as const };
  }

  // The browser already uploaded the video to R2 and sends only its key.
  const key = formData.get("guestVideoKey");
  const mediaError = await verifyUploadedMedia("guestVideo", key);
  if (mediaError === "mediaTooLarge") {
    return { errorKey: "guestVideoTooLarge" as const };
  }
  if (mediaError || typeof key !== "string") {
    return { errorKey: "guestVideoMissing" as const };
  }

  const [existing] = await db
    .select({ id: rounds.id })
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.quizId, quizId)))
    .limit(1);

  if (!existing) {
    return { errorKey: "notFound" as const };
  }

  await db
    .update(rounds)
    .set({ guestVideoUrl: key })
    .where(eq(rounds.id, roundId));

  const locale = await getLocale();
  redirect({
    href: `/admin/quizzes/${quizId}/rounds/${roundId}`,
    locale,
  });
}

export async function removeRoundGuestVideoAction(
  quizId: string,
  roundId: string
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { errorKey: "unauthorized" as const };
  }
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return { errorKey: "forbidden" as const };
  }

  const [existing] = await db
    .select({ id: rounds.id })
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.quizId, quizId)))
    .limit(1);

  if (!existing) {
    return { errorKey: "notFound" as const };
  }

  // Detach the reference. The R2 object is left in place — same as the
  // rest of the admin (replaced audio isn't garbage-collected either);
  // a storage sweep is out of scope here.
  await db
    .update(rounds)
    .set({ guestVideoUrl: null })
    .where(eq(rounds.id, roundId));

  const locale = await getLocale();
  redirect({
    href: `/admin/quizzes/${quizId}/rounds/${roundId}`,
    locale,
  });
}

export async function deleteRoundAction(quizId: string, roundId: string) {
  const session = await auth();
  if (!session?.user?.id) {
    return { errorKey: "unauthorized" as const };
  }
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return { errorKey: "forbidden" as const };
  }

  const [existing] = await db
    .select({ id: rounds.id })
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.quizId, quizId)))
    .limit(1);

  if (!existing) {
    return { errorKey: "notFound" as const };
  }

  await db.delete(rounds).where(eq(rounds.id, roundId));

  const locale = await getLocale();
  redirect({ href: `/admin/quizzes/${quizId}`, locale });
}

// Per-question English overlay (bilingual quizzes). Base columns stay
// the canonical primary-language content; this writes only the optional
// `{ en: {...} }` overlay. Empty fields are dropped; an all-empty
// submit clears the overlay back to NULL.
export async function updateQuestionTranslationsAction(
  quizId: string,
  roundId: string,
  questionId: string,
  formData: FormData
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { errorKey: "unauthorized" as const };
  }
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return { errorKey: "forbidden" as const };
  }

  const [existing] = await db
    .select({ id: questions.id })
    .from(questions)
    .where(
      and(eq(questions.id, questionId), eq(questions.roundId, roundId))
    )
    .limit(1);
  if (!existing) {
    return { errorKey: "notFound" as const };
  }

  const text = String(formData.get("questionTextEn") ?? "").trim();
  const options = formData
    .getAll("optionEn")
    .map((v) => String(v).trim());
  const accepted = String(formData.get("acceptableAnswersEn") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const en: Record<string, unknown> = {};
  if (text) en.questionText = text;
  // Only store options if every slot is filled — a partial set would
  // mis-map the multiple-choice correct index at render time.
  if (options.length > 0 && options.every((o) => o.length > 0)) {
    en.options = options;
  }
  if (accepted.length > 0) en.acceptableAnswers = accepted;

  const translations = Object.keys(en).length > 0 ? { en } : null;

  await db
    .update(questions)
    .set({ translations })
    .where(eq(questions.id, questionId));

  const locale = await getLocale();
  redirect({
    href: `/admin/quizzes/${quizId}/rounds/${roundId}`,
    locale,
  });
}

export async function deleteQuestionAction(
  quizId: string,
  roundId: string,
  questionId: string
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { errorKey: "unauthorized" as const };
  }
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return { errorKey: "forbidden" as const };
  }

  const [existing] = await db
    .select({ id: questions.id })
    .from(questions)
    .where(
      and(eq(questions.id, questionId), eq(questions.roundId, roundId))
    )
    .limit(1);

  if (!existing) {
    return { errorKey: "notFound" as const };
  }

  await db.delete(questions).where(eq(questions.id, questionId));

  const locale = await getLocale();
  redirect({
    href: `/admin/quizzes/${quizId}/rounds/${roundId}`,
    locale,
  });
}

/** A question row and, if it is a block, its sub-questions. */
function withSubQuestions(questionId: string) {
  return or(
    eq(questions.id, questionId),
    eq(questions.parentQuestionId, questionId)
  );
}

export async function moveQuestionAction(
  quizId: string,
  roundId: string,
  questionId: string,
  direction: "up" | "down"
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { errorKey: "unauthorized" as const };
  }
  if (session.user.role !== "admin" && session.user.role !== "super_admin") {
    return { errorKey: "forbidden" as const };
  }

  const [moving] = await db
    .select({ parentQuestionId: questions.parentQuestionId })
    .from(questions)
    .where(and(eq(questions.id, questionId), eq(questions.roundId, roundId)))
    .limit(1);
  if (!moving) return { errorKey: "notFound" as const };

  if (moving.parentQuestionId) {
    // A sub-question moves among its block's siblings, by sub_index.
    const siblings = await db
      .select({ id: questions.id, subIndex: questions.subIndex })
      .from(questions)
      .where(eq(questions.parentQuestionId, moving.parentQuestionId))
      .orderBy(asc(questions.subIndex));
    const idx = siblings.findIndex((q) => q.id === questionId);
    const neighbor = siblings[direction === "up" ? idx - 1 : idx + 1];
    if (neighbor) {
      const current = siblings[idx];
      await db
        .update(questions)
        .set({ subIndex: current.subIndex })
        .where(eq(questions.id, neighbor.id));
      await db
        .update(questions)
        .set({ subIndex: neighbor.subIndex })
        .where(eq(questions.id, current.id));
    }
  } else {
    // Top-level rows only: sub-questions share their block's order index
    // and move with it.
    const all = await db
      .select({ id: questions.id, orderIndex: questions.orderIndex })
      .from(questions)
      .where(
        and(eq(questions.roundId, roundId), isNull(questions.parentQuestionId))
      )
      .orderBy(asc(questions.orderIndex));
    const idx = all.findIndex((q) => q.id === questionId);
    const neighbor = all[direction === "up" ? idx - 1 : idx + 1];
    if (neighbor) {
      const current = all[idx];
      // Same swap pattern as moveRoundAction: no UNIQUE(roundId, orderIndex)
      // constraint, so a brief overlap between the two updates is harmless.
      // Each update matches by id, so the first can't catch the second's rows.
      await db
        .update(questions)
        .set({ orderIndex: current.orderIndex })
        .where(withSubQuestions(neighbor.id));
      await db
        .update(questions)
        .set({ orderIndex: neighbor.orderIndex })
        .where(withSubQuestions(current.id));
    }
  }

  const locale = await getLocale();
  redirect({
    href: `/admin/quizzes/${quizId}/rounds/${roundId}`,
    locale,
  });
}
