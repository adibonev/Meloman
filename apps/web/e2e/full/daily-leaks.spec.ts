import { expect, test, type Page } from "@playwright/test";

// The Mystery Artist's name is the answer: nothing public may show it
// before its day's 22:00 (Sofia). A day in the future is the clear case:
// its name must be in no public page, API or the sitemap. A past day is
// the control: there the same reads must show the name.

function isoDate(year: number, offsetDays: number): string {
  const d = new Date(Date.UTC(year, 0, 1));
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

async function saveMystery(page: Page, date: string, name: string) {
  await page.getByLabel("Date").fill(date);
  await page.getByLabel("Type").selectOption({ label: "Mystery Artist" });
  await page
    .getByLabel("Payload (JSON)")
    .fill(
      JSON.stringify({
        name,
        blurredImageUrl: "https://x/y.jpg",
        hints: [`${name} hint`],
        story: `${name} story`,
      })
    );
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row").filter({ hasText: date })).toBeVisible();
}

test.describe("daily leaks", () => {
  test("a future Mystery Artist is nowhere public; a past one is", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const offset = Math.floor(Math.random() * 9000);
    const futureDate = isoDate(2091, offset);
    const pastDate = isoDate(2001, offset % 300);
    const futureName = `Futuresecret${offset}`;
    const pastName = `Pastsecret${offset}`;

    await page.goto("/en/admin/daily");
    await saveMystery(page, futureDate, futureName);
    await saveMystery(page, pastDate, pastName);

    // Public reads, signed out.
    const anon = await browser.newContext({ storageState: undefined });
    const pub = await anon.newPage();
    try {
      const archiveApi = await anon.request.get("/api/daily/archive");
      expect(await archiveApi.text()).not.toContain(futureName);
      expect(await (await anon.request.get("/api/daily/today")).text()).not.toContain(
        futureName
      );
      const sitemap = await (await anon.request.get("/sitemap.xml")).text();
      expect(sitemap).not.toContain(futureDate);
      expect(sitemap).toContain(pastDate);

      await pub.goto("/en/daily/archive");
      expect(await pub.content()).not.toContain(futureName);

      // Not found (the status can be 200 once the layout has streamed).
      await pub.goto(`/en/daily/${futureDate}`);
      expect(await pub.content()).not.toContain(futureName);

      // Control: a past day shows its answer.
      await pub.goto(`/en/daily/${pastDate}`);
      await expect(pub.getByRole("heading", { name: pastName })).toBeVisible();
    } finally {
      await anon.close();
      // Clean up both rows (plain server-action forms, no confirm).
      for (const date of [futureDate, pastDate]) {
        await page.goto("/en/admin/daily");
        const row = page.getByRole("row").filter({ hasText: date });
        await row.getByRole("button", { name: "Delete" }).click();
        await expect(
          page.getByRole("row").filter({ hasText: date })
        ).toHaveCount(0);
      }
    }
  });
});
