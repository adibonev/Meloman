import type { SubmitAnswerInput } from "@/lib/schemas/play";

export type SubmittedAnswer =
  | number
  | string
  | string[]
  | { decade: number; year?: number };

export type GradeResult = {
  submittedAnswer: SubmittedAnswer;
  isCorrect: boolean;
  pointsAwarded: number;
};

export type QuestionForGrading = {
  id: string;
  questionType:
    | "multiple_choice"
    | "open_text"
    | "audio"
    | "image_reveal"
    | "lyric_blank"
    | "decade"
    | "emoji";
  correctAnswer: unknown;
  acceptableAnswers: unknown;
  pointsBase: number;
};

export function normalizeAnswer(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    // "Simon & Garfunkel" and "Simon and Garfunkel" are the same answer.
    // Done before the punctuation strip, which would erase the "&".
    .replace(/&/g, " and ")
    .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const LEADING_ARTICLE = /^(the|a|an) /;

/**
 * Comparison key for free-text answers (open text, audio, image reveal).
 * On top of normalizeAnswer it drops a leading English article ("The
 * Beatles" = "Beatles") and all spaces ("ACDC" = "AC/DC" = "AC DC").
 * Kept separate from normalizeAnswer because lyric blanks compare single
 * words, where "a" or "the" can be the whole expected answer.
 */
export function textAnswerKey(value: string): string {
  return normalizeAnswer(value).replace(LEADING_ARTICLE, "").replace(/ /g, "");
}

/**
 * Accepted answers of at least this many characters (spaces excluded)
 * tolerate one typo; shorter ones must match exactly. A typo budget on
 * short answers turns wrong answers into right ones ("Qeen"/"Queen" is
 * fine, but "Cher"/"Char" or "Abba"/"Aqua" are not).
 */
export const TYPO_TOLERANCE_MIN_LENGTH = 9;

export function allowedTypos(acceptedKey: string): number {
  return acceptedKey.length >= TYPO_TOLERANCE_MIN_LENGTH ? 1 : 0;
}

/**
 * Optimal string alignment distance: Levenshtein (insert, delete, replace)
 * plus swapping two adjacent letters as a single edit. A player typing
 * "garfunkle" for "garfunkel" made one slip, not two.
 */
export function typoDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) =>
      i === 0 ? j : j === 0 ? i : 0
    )
  );

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost
      );
      const swapped =
        i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      if (swapped) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }

  return d[a.length][b.length];
}

export function isCloseTextAnswer(
  submitted: string,
  accepted: string[]
): boolean {
  const submittedKey = textAnswerKey(submitted);
  if (!submittedKey) return false;

  return accepted.some((candidate) => {
    const acceptedKey = textAnswerKey(candidate);
    if (!acceptedKey) return false;
    if (submittedKey === acceptedKey) return true;
    const typos = allowedTypos(acceptedKey);
    return (
      typos > 0 && typoDistance(submittedKey, acceptedKey) <= typos
    );
  });
}

function getStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function getAcceptedTextAnswers(question: QuestionForGrading): string[] {
  const accepted = new Set<string>();
  if (typeof question.correctAnswer === "string") {
    accepted.add(question.correctAnswer);
  }
  for (const answer of getStringArray(question.acceptableAnswers)) {
    accepted.add(answer);
  }
  return [...accepted];
}

function decadeFromYear(year: number): number {
  return Math.floor(year / 10) * 10;
}

export function gradeAnswer(
  question: QuestionForGrading,
  submitted: SubmitAnswerInput
): GradeResult | null {
  if (question.questionType !== submitted.questionType) {
    return null;
  }

  if (submitted.questionType === "multiple_choice") {
    if (typeof question.correctAnswer !== "number") return null;
    const isCorrect = question.correctAnswer === submitted.optionIndex;
    return {
      submittedAnswer: submitted.optionIndex,
      isCorrect,
      pointsAwarded: isCorrect ? question.pointsBase : 0,
    };
  }

  if (
    submitted.questionType === "open_text" ||
    submitted.questionType === "audio" ||
    submitted.questionType === "image_reveal" ||
    // Emoji questions only differ in how the prompt is shown.
    submitted.questionType === "emoji"
  ) {
    const isCorrect = isCloseTextAnswer(
      submitted.textAnswer,
      getAcceptedTextAnswers(question)
    );
    return {
      submittedAnswer: submitted.textAnswer,
      isCorrect,
      pointsAwarded: isCorrect ? question.pointsBase : 0,
    };
  }

  if (submitted.questionType === "lyric_blank") {
    const correctAnswers = getStringArray(question.correctAnswer);
    if (correctAnswers.length === 0) return null;

    // Lyric blanks compare per-word and MUST be strict (CLAUDE.md §3.1
    // Type 5: "case-insensitive"). Fuzzy matching here would award a
    // point for "run" against "gun" (Levenshtein 1) which is a real
    // bug we hit in testing. We still normalize for diacritics +
    // whitespace so e.g. "Куин" matches "куин".
    const correctCount = submitted.lyricAnswers.reduce(
      (count, answer, index) => {
        const expected = correctAnswers[index];
        if (!expected) return count;
        const normalizedSubmitted = normalizeAnswer(answer);
        if (!normalizedSubmitted) return count;
        const normalizedExpected = normalizeAnswer(expected);
        return normalizedSubmitted === normalizedExpected ? count + 1 : count;
      },
      0
    );

    return {
      submittedAnswer: submitted.lyricAnswers,
      isCorrect:
        correctCount === correctAnswers.length &&
        submitted.lyricAnswers.length === correctAnswers.length,
      pointsAwarded: correctCount * question.pointsBase,
    };
  }

  if (submitted.questionType === "decade") {
    if (typeof question.correctAnswer !== "number") return null;
    const correctDecade = decadeFromYear(question.correctAnswer);
    const yearCorrect = submitted.year === question.correctAnswer;
    const decadeCorrect = yearCorrect || submitted.decade === correctDecade;
    return {
      submittedAnswer: {
        decade: submitted.decade,
        year: submitted.year,
      },
      isCorrect: yearCorrect,
      pointsAwarded:
        (decadeCorrect ? question.pointsBase : 0) +
        (yearCorrect ? question.pointsBase * 2 : 0),
    };
  }

  return null;
}
