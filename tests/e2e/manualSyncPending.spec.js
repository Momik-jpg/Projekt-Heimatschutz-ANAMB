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

for (const origin of ["Liste", "Verwaltung"]) {
  test(`Import über ${origin}: Nach Lesefehler wird nur die Liste erneut geladen`, async ({ page }) => {
    await page.route(/^https:\/\//, (route) => route.abort());
    await page.clock.setFixedTime(new Date("2026-06-23T12:00:00Z"));
    const initial = {
      id: "FIKTIV-ANZEIGE",
      municipality: "Fiktivtal",
      description: "Fiktives Baugesuch",
      publicationDate: "2026-06-20",
      workflowStatus: "new",
      isRead: true,
    };
    let writes = 0;
    let afterImportReads = 0;
    await page.route("**/api/sync", (route) => {
      writes++;
      return route.fulfill({ json: { message: "Fiktiver Import abgeschlossen." } });
    });
    await page.route("**/api/applications", (route) => {
      if (writes === 0) return route.fulfill({ json: { items: [initial] } });
      afterImportReads++;
      return afterImportReads === 1
        ? route.fulfill({ status: 503, json: { error: "Fiktiver Lesefehler" } })
        : route.fulfill({ json: { items: [] } });
    });

    await page.goto("/");
    await page.locator("#loginUsername").fill("master");
    await page.locator("#loginPassword").fill("E2ETestMaster123!");
    await page.locator("#loginButton").click();
    await expect(page.getByRole("button", { name: /Fall FIKTIV-ANZEIGE.*öffnen/ })).toBeVisible();
    if (origin === "Verwaltung") {
      await page.locator('button[data-view="admin"]').click();
      await page.locator('button[data-pane="import"]').click();
    }
    const button = page.locator(origin === "Verwaltung" ? "#runImport" : "#syncBtn");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#toast")).toContainText("Abgleich abgeschlossen");
    await expect(page.locator("#toast")).toContainText("konnte nicht neu geladen werden");
    await expect(button).toHaveAccessibleName("Liste erneut laden");
    await expect(button).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(page.locator("#toast")).toContainText("Liste aktualisiert.");
    await expect(button).toBeEnabled();
    await expect(button).toBeFocused();
    expect(writes).toBe(1);
    expect(afterImportReads).toBe(2);
  });
}
