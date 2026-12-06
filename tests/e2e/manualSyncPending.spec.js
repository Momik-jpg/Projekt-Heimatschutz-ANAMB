import { expect, test } from "@playwright/test";

test("Manuelle Synchronisation startet nur einmal und ist nach einem Fehler wieder möglich", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  const firstResponse = Promise.withResolvers();
  const received = Promise.withResolvers();
  let requests = 0;
  await page.route("**/api/sync", async (route) => {
    const attempt = ++requests;
    received.resolve();
    if (attempt === 1) {
      await firstResponse.promise;
      return route.fulfill({ status: 503, json: { error: "Fiktiver Synchronisationsfehler" } });
    }
    return route.fulfill({ json: {} });
  });

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const sync = page.locator("#syncBtn");
  await expect(sync).toBeVisible();
  await sync.focus();
  await page.keyboard.press("Enter");
  await received.promise;
  try {
    await expect(sync).toBeDisabled({ timeout: 1500 });
    await page.keyboard.press("Enter");
    await sync.evaluate((button) => button.click());
  } finally {
    firstResponse.resolve();
  }
  await expect(sync).toBeEnabled();
  await expect(sync).toBeFocused();
  expect(requests).toBe(1);

  await page.keyboard.press("Enter");
  await expect.poll(() => requests).toBe(2);
  await expect(sync).toBeEnabled();
});
