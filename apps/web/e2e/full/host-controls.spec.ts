import { expect, test } from "@playwright/test";
import { ADMIN_STATE, PLAYER_STATE } from "../auth-paths";
import {
  addMcQuestion,
  createQuizWithRound,
  createTwoRoundQuiz,
  openQuestionForm,
  publishQuiz,
  startFirstRound,
  uniqueTitle,
} from "./_helpers";

// Host-side controls that aren't exercised by the single-question live
// loop: pause/resume (server-authoritative timer freeze, §4.4) and the
// round break: the intermission with answer review of ticked open
// questions, then the ranking without points.
test.describe("host controls", () => {
  test("host can pause and resume a running session", async ({ page }) => {
    const title = uniqueTitle("E2E Pause");
    const roundUrl = await createQuizWithRound(page, title);
    await addMcQuestion(page, roundUrl, "Pausable question?");
    await publishQuiz(page, title);

    await page.goto("/en/admin/quizzes");
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("button", { name: "Start live session" }).click();
    await expect(page).toHaveURL(/\/en\/host\/[A-Z0-9]+$/);

    // lobby → round rules slide → active
    await startFirstRound(page);
    await expect(
      page.getByRole("button", { name: "Reveal answer" })
    ).toBeVisible();

    // active → paused
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(
      page.getByRole("button", { name: "Resume" })
    ).toBeVisible();

    // paused → active (timer shifted server-side; Reveal is back)
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(
      page.getByRole("button", { name: "Reveal answer" })
    ).toBeVisible();
  });

  test("host can step back from a timer started by mistake", async ({
    page,
  }) => {
    const title = uniqueTitle("E2E Step back");
    const roundUrl = await createQuizWithRound(page, title);
    await addMcQuestion(page, roundUrl, "Started too soon?");
    await publishQuiz(page, title);

    await page.goto("/en/admin/quizzes");
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("button", { name: "Start live session" }).click();
    await expect(page).toHaveURL(/\/en\/host\/[A-Z0-9]+$/);

    // lobby → round rules slide → question → answers + timer
    await startFirstRound(page);
    await expect(
      page.getByRole("button", { name: "Reveal answer" })
    ).toBeVisible();

    // Timer started by mistake: back to the question, no timer.
    await page.getByRole("button", { name: "← Back" }).click();
    await expect(
      page.getByRole("button", { name: "Show answers" })
    ).toBeVisible();

    // The round's first question: back to its rules slide.
    await page.getByRole("button", { name: "← Back" }).click();
    await expect(
      page.getByRole("button", { name: "Start the round" })
    ).toBeVisible();

    // And forward again as normal.
    await page.getByRole("button", { name: "Start the round" }).click();
    await page.getByRole("button", { name: "Show answers" }).click();
    await expect(
      page.getByRole("button", { name: "Reveal answer" })
    ).toBeVisible();
  });

  test("round with a ticked open question: break, review, ranking", async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    const hostCtx = await browser.newContext({ storageState: ADMIN_STATE });
    const playerCtx = await browser.newContext({
      storageState: PLAYER_STATE,
    });
    const host = await hostCtx.newPage();
    const player = await playerCtx.newPage();

    try {
      // Round 1: an MC question, then an open question ticked for admin
      // review. Round 2: one MC question.
      const quizTitle = uniqueTitle("F E2E Review");
      const quizUrl = await createTwoRoundQuiz(
        host,
        quizTitle,
        "R1 question?",
        "R2 question?"
      );
      await host.getByRole("link", { name: "Round 1" }).click();
      await expect(host).toHaveURL(/\/rounds\/[0-9a-f-]+$/);
      await openQuestionForm(host, host.url(), "Open text");
      await host.getByLabel("Question text").fill("Name the band?");
      await host.getByLabel("Accepted answers").fill("Queen");
      await host.getByLabel("Admin review after the round").check();
      await host.getByRole("button", { name: "Create question" }).click();
      await expect(host.getByText("review after round")).toBeVisible();
      await host.goto(quizUrl);
      await publishQuiz(host, quizTitle);

      await host.goto("/en/admin/quizzes");
      await host.getByRole("link", { name: quizTitle }).click();
      await host.getByRole("button", { name: "Start live session" }).click();
      await expect(host).toHaveURL(/\/en\/host\/[A-Z0-9]+$/);
      const code = host.url().split("/host/")[1];

      await player.goto(`/en/play/${code}`);
      await player.getByPlaceholder("e.g. The Melomaniacs").fill("F Team");
      await player.getByRole("button", { name: "Create team" }).click();
      await expect(player).toHaveURL(new RegExp(`/play/${code}/lobby`));

      // Q1 (MC): nobody answers.
      await startFirstRound(host);
      await host.getByRole("button", { name: "Reveal answer" }).click();
      await host.getByRole("button", { name: "Next question" }).click();
      // Q2 opens on the reading phase.
      await host.getByRole("button", { name: "Show answers" }).click();

      // Q2 (open): a typo the grader rejects.
      await expect(player.getByText("Name the band?")).toBeVisible({
        timeout: 20_000,
      });
      await player.locator("#text-answer").fill("Qween");
      await player.getByRole("button", { name: "Submit answer" }).click();
      await expect(player.getByText("Answer locked in")).toBeVisible({
        timeout: 15_000,
      });
      await host.getByRole("button", { name: "Reveal answer" }).click();
      await host.getByRole("button", { name: "Next question" }).click();

      // The round has a ticked question → the break.
      await expect(player.getByTestId("round-break-intermission")).toBeVisible({
        timeout: 15_000,
      });
      await host.getByRole("link", { name: "Review answers" }).click();
      await expect(host).toHaveURL(new RegExp(`/host/${code}/review`));
      // Only the ticked open question is listed, with the typo at 0.
      await expect(host.getByText("Name the band?")).toBeVisible();
      await expect(host.getByText("R1 question?")).toHaveCount(0);
      await expect(host.getByText("Qween")).toBeVisible();

      await host.getByRole("button", { name: "1", exact: true }).click();
      await expect(host.getByText("0 → 1 pts")).toBeVisible({
        timeout: 15_000,
      });

      // Players still see only the break.
      await player.reload();
      await expect(player.getByTestId("round-break-intermission")).toBeVisible();

      // End the break → standings. Round 2 is the last, so they carry points.
      await host.goto(`/en/host/${code}`);
      await host.getByRole("button", { name: "End break" }).click();
      const ranking = player.getByTestId("round-break-ranking");
      await expect(ranking).toBeVisible({ timeout: 15_000 });
      await expect(ranking.getByText("F Team")).toBeVisible();
      await expect(ranking.getByText("1.", { exact: true })).toBeVisible();
      await expect(ranking.getByText("1 point", { exact: true })).toBeVisible();

      // The review page is read-only now.
      await host.goto(`/en/host/${code}/review`);
      await expect(
        host.getByRole("button", { name: "0", exact: true })
      ).toHaveCount(0);
    } finally {
      await hostCtx.close();
      await playerCtx.close();
    }
  });
});
