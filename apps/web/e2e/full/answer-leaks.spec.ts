import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { ADMIN_STATE, PLAYER_STATE } from "../auth-paths";
import {
  createQuizWithRound,
  openQuestionForm,
  publishQuiz,
  uniqueTitle,
} from "./_helpers";

// Nothing a player can read may give the answer away before the reveal:
// not the phone page's HTML (it carries the RSC data), not the mobile
// play API, not the leaderboard (a total that jumps when a team answers
// tells it was right). After the reveal the same checks must find the
// answer, so they are known to look in the right place.
test.describe("answer leaks", () => {
  test("player data holds no answer, result or points until the reveal", async ({
    browser,
  }) => {
    test.setTimeout(150_000);

    const hostCtx = await browser.newContext({ storageState: ADMIN_STATE });
    const capCtx = await browser.newContext({ storageState: PLAYER_STATE });
    const host = await hostCtx.newPage();
    const captain = await capCtx.newPage();
    // A word that appears nowhere else on the page.
    const answer = `Zanzibarq${Date.now() % 100000}`;

    try {
      const quizTitle = uniqueTitle("E2E Leaks");
      const roundUrl = await createQuizWithRound(host, quizTitle);
      await openQuestionForm(host, roundUrl, "Open text");
      await host.getByLabel("Question text").fill("Leak check: which word?");
      await host.getByLabel("Accepted answers").fill(answer);
      await host.getByRole("button", { name: "Create question" }).click();
      await expect(host).toHaveURL(/\/rounds\/[0-9a-f-]+$/);

      await publishQuiz(host, quizTitle);
      await host.goto("/en/admin/quizzes");
      await host.getByRole("link", { name: quizTitle }).click();
      await host.getByRole("button", { name: "Start live session" }).click();
      await expect(host).toHaveURL(/\/en\/host\/[A-Z0-9]+$/);
      const code = host.url().split("/host/")[1];

      await captain.goto(`/en/play/${code}`);
      await captain.getByPlaceholder("e.g. The Melomaniacs").fill("E2E Leak");
      await captain.getByRole("button", { name: "Create team" }).click();
      await expect(captain).toHaveURL(new RegExp(`/play/${code}/lobby`));

      // --- Round rules slide: the coming question isn't sent yet ---
      await host.getByRole("button", { name: "Start", exact: true }).click();
      await expect(captain.getByTestId("round-intro")).toBeVisible({
        timeout: 20_000,
      });
      await captain.reload();
      await expect(captain.getByTestId("round-intro")).toBeVisible({
        timeout: 15_000,
      });
      expect(await captain.content()).not.toContain("Leak check");
      expect(
        JSON.stringify(await playState(capCtx.request, code))
      ).not.toContain("Leak check");

      await host.getByRole("button", { name: "Start the round" }).click();
      // Question first, answers on the second press.
      await host.getByRole("button", { name: "Show answers" }).click();
      await expect(captain.getByText("Leak check: which word?")).toBeVisible({
        timeout: 20_000,
      });

      // --- Question open: nothing gives the answer away ---
      // Live updates arrive through router.refresh(), outside the HTML; a
      // reload puts the page's whole server data into the HTML to check.
      await captain.reload();
      await expect(captain.getByText("Leak check: which word?")).toBeVisible({
        timeout: 15_000,
      });
      expect(await captain.content()).not.toContain(answer);
      let play = await playState(capCtx.request, code);
      expect(JSON.stringify(play)).not.toContain(answer);
      expect(play.question.correctAnswerLabel).toBeNull();

      // The captain answers right; still nothing about it may show.
      await captain.locator("#text-answer").fill(answer);
      await captain.getByRole("button", { name: "Submit answer" }).click();
      await expect(captain.getByText("Answer locked in")).toBeVisible({
        timeout: 15_000,
      });
      await captain.reload();
      await expect(captain.getByText("Answer locked in")).toBeVisible({
        timeout: 15_000,
      });

      expect(await captain.content()).not.toContain(answer);
      play = await playState(capCtx.request, code);
      expect(JSON.stringify(play)).not.toContain(answer);
      expect(play.question.correctAnswerLabel).toBeNull();
      expect(play.teamResult).toBeNull();
      expect(play.teams.map((t) => t.totalScore)).toEqual([0]);
      expect(await teamTotals(capCtx.request, code)).toEqual([0]);
      expect(await pageText(captain)).not.toMatch(/Correct!|\+\d+ pts?/i);

      // --- Reveal: now the same reads show it ---
      await host.getByRole("button", { name: "Reveal answer" }).click();
      await expect(captain.getByText("✓ Correct!")).toBeVisible({
        timeout: 20_000,
      });
      play = await playState(capCtx.request, code);
      expect(play.question.correctAnswerLabel).toBe(answer);
      expect(play.teamResult?.isCorrect).toBe(true);
      expect(play.teams[0].totalScore).toBeGreaterThan(0);
      await captain.reload();
      await expect(captain.getByText("✓ Correct!")).toBeVisible({
        timeout: 15_000,
      });
      expect(await captain.content()).toContain(answer);
    } finally {
      await hostCtx.close();
      await capCtx.close();
    }
  });
});

type PlayState = {
  question: { correctAnswerLabel: string | null };
  teamResult: { isCorrect: boolean } | null;
  teams: { totalScore: number }[];
};

async function playState(
  request: APIRequestContext,
  code: string
): Promise<PlayState> {
  const res = await request.get(`/api/sessions/${code}/play`);
  expect(res.ok()).toBe(true);
  return (await res.json()) as PlayState;
}

async function teamTotals(
  request: APIRequestContext,
  code: string
): Promise<number[]> {
  const res = await request.get(`/api/sessions/${code}/teams`);
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { teams: { totalScore: number }[] };
  return body.teams.map((t) => t.totalScore);
}

function pageText(page: Page): Promise<string> {
  return page.locator("body").innerText();
}
