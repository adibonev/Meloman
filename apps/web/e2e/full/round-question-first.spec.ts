import { expect, test } from "@playwright/test";
import {
  addMcQuestion,
  createQuizWithRound,
  publishQuiz,
  uniqueTitle,
} from "./_helpers";

// Each round picks how its questions open (rounds.question_first): the
// question alone first and the answers on the host's next press (the
// default), or question and answers together.
test.describe("round option: question first", () => {
  test("a round without the question-first step opens its questions with the answers and the timer", async ({
    page,
  }) => {
    const title = uniqueTitle("E2E No question first");
    const roundUrl = await createQuizWithRound(page, title);

    // New rounds default to question first; switch it off on the round.
    const option = page.getByLabel("Question first, then the answers");
    await expect(option).toBeChecked();
    await option.uncheck();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/quizzes\/[0-9a-f-]+$/);

    // Saved: the round's form shows it off.
    await page.goto(roundUrl);
    await expect(
      page.getByLabel("Question first, then the answers")
    ).not.toBeChecked();

    await addMcQuestion(page, roundUrl, "Straight to the answers?");
    await publishQuiz(page, title);

    await page.goto("/en/admin/quizzes");
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("button", { name: "Start live session" }).click();
    await expect(page).toHaveURL(/\/en\/host\/[A-Z0-9]+$/);

    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.getByRole("button", { name: "Start the round" }).click();

    // No "Show answers" step: the question is already answerable.
    await expect(
      page.getByRole("button", { name: "Reveal answer" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Show answers" })
    ).toHaveCount(0);

    // Pause / resume work in this mode too.
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(
      page.getByRole("button", { name: "Reveal answer" })
    ).toBeVisible();
  });
});
