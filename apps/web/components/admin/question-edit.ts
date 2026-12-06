import type { QuestionMediaValue } from "@/components/admin/media-field";

/**
 * Question types that open in their form for editing: the ones the
 * "Кино и музика" quiz uses. Image-reveal and lyric fill-in questions
 * are still deleted and made again.
 */
export const EDITABLE_QUESTION_TYPES = [
  "open_text",
  "audio",
  "multiple_choice",
  "decade",
  "emoji",
  "block",
] as const;

export type EditableQuestionType = (typeof EDITABLE_QUESTION_TYPES)[number];

export function isEditableQuestionType(
  type: string
): type is EditableQuestionType {
  return (EDITABLE_QUESTION_TYPES as readonly string[]).includes(type);
}

/** Media a saved question already has, with a signed URL to preview it. */
export type SavedMedia = {
  value: QuestionMediaValue;
  previewUrl: string | null;
} | null;

/**
 * Opens a question form on a saved question: the form starts from
 * `values` and saves over `questionId` instead of adding a question.
 */
export type QuestionEdit<Values> = {
  questionId: string;
  values: Values;
  media?: SavedMedia;
};

/** Marks a form's data as an edit of a saved question. */
export function appendQuestionId(
  formData: FormData,
  edit: { questionId: string } | undefined
) {
  if (edit) formData.set("questionId", edit.questionId);
}
