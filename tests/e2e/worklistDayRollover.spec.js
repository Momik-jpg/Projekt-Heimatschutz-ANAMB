import { expect, test } from "@playwright/test";

test.use({ timezoneId: "America/Los_Angeles" });

async function installRolloverCases(page, origin) {
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin ? route.fallback() : route.abort());
  const shared = {
    municipality: "Aarau",
    projectType: "Umbau",
    workflowStatus: "new",
    isRead: true,
    deadlineProvenance: "explicit",
    reconciliationStatus: "municipality-only"
  };
  const items = [
    { ...shared, id: "BG-QA-SOURCE-OLD", address: "Fiktiver Weg 7, Aarau",
      description: "Fiktive Werkstatt mit laufender Auflage", publicationDate: "2026-12-05", deadlineDate: "2027-01-15" },
    { ...shared, id: "BG-QA-SOURCE-RECENT", address: "Fiktiver Weg 17, Aarau",
      description: "Fiktiver neuerer Kontrollfall", publicationDate: "2027-01-08", deadlineDate: "2027-01-31" }
  ];
  // This spec tests browser time and UI state, not the persistence or source import.
  // Both cases belong to this test; no previously seeded database is required.
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items } }));
  for (const item of items) {
    await page.route(`**/api/applications/${item.id}`, (route) => route.fulfill({ json: item }));
    await page.route(`**/api/applications/${item.id}/comments`, (route) => route.fulfill({ json: { items: [] } }));
  }
}

test("Die offene Arbeitsliste wechselt am Zürcher Tageswechsel, ohne den Entwurf zu ersetzen", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await installRolloverCases(page, origin);
  await page.clock.install({ time: new Date("2027-01-15T22:55:00.000Z") });
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();

  const old = page.locator('#tbody tr[data-id="BG-QA-SOURCE-OLD"]');
  const recent = page.locator('#tbody tr[data-id="BG-QA-SOURCE-RECENT"]');
  const search = page.locator("#fltSearch");
  await expect(recent).toBeVisible();
  await search.fill("Fiktiver Weg");
  await expect(old).toBeVisible();
  await old.getByRole("button", { name: /Fall BG-QA-SOURCE-OLD/ }).click();
  await expect(page.locator("#fAddr")).toContainText("Fiktiver Weg 7, Aarau");
  const draft = page.getByRole("textbox", { name: "Interne Notiz" });
  await draft.fill("Synthetische, noch nicht gespeicherte Notiz");
  await expect(draft).toBeFocused();
  const due = page.locator("#fDue");
  const before = await due.innerText();
  const changes = [];
  page.on("request", (request) => {
    if (request.url().startsWith(`${origin}/api/`)) changes.push(request.method());
  });
  await page.clock.runFor(31_000);
  await expect(old).toBeVisible();
  await expect(due).toHaveText(before);

  // CET: 23:00 UTC rolls over to tomorrow in Zurich. No filter or network action.
  await page.clock.setSystemTime(new Date("2027-01-15T23:00:01.000Z"));
  await page.clock.runFor(31_000);
  await expect(old).toHaveCount(0);
  await expect(recent).toBeVisible();
  await expect(due).not.toHaveText(before);
  await expect(draft).toHaveValue("Synthetische, noch nicht gespeicherte Notiz");
  await expect(draft).toBeFocused();
  await expect(search).toHaveValue("Fiktiver Weg");
  expect(changes).toEqual([]);
});

test("Beim Zurückkehren in die Arbeitsliste erscheint sofort der Zürcher Tagesstand", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await installRolloverCases(page, origin);
  await page.clock.install({ time: new Date("2027-01-15T22:55:00.000Z") });
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const old = page.locator('#tbody tr[data-id="BG-QA-SOURCE-OLD"]');
  await expect(page.locator('#tbody tr[data-id="BG-QA-SOURCE-RECENT"]')).toBeVisible();
  await page.locator("#fltSearch").fill("Fiktiver Weg");
  await expect(old).toBeVisible();

  // The browser may throttle intervals while a tab is in the background.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.setSystemTime(new Date("2027-01-15T23:02:00.000Z"));
  await page.clock.runFor(31_000);
  await expect(old).toHaveCount(1);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(old).toHaveCount(0);
});
