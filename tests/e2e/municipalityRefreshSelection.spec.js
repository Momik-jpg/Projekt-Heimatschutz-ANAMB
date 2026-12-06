import { expect, test } from "@playwright/test";

test("Der Gemeindefilter bleibt nach dem Sync sichtbar und lässt sich zurücksetzen", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-23T12:00:00Z"));
  const first = {
    id: "FIKTIV-VORHER",
    municipality: "Fiktivtal",
    description: "Fiktives Baugesuch vor der Aktualisierung",
    publicationDate: "2026-06-20",
    workflowStatus: "new",
    isRead: true
  };
  const second = {
    ...first,
    id: "FIKTIV-NACHHER",
    municipality: "Beispielberg",
    description: "Fiktives Baugesuch nach der Aktualisierung"
  };
  let synced = false;
  await page.route("**/api/applications", (route) =>
    route.fulfill({ json: { items: [synced ? second : first] } }));
  await page.route("**/api/sync", (route) => {
    synced = true;
    return route.fulfill({ json: {} });
  });

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const select = page.locator("#fltMun");
  await expect(page.getByRole("button", { name: /Fall FIKTIV-VORHER.*öffnen/ })).toBeVisible();
  await select.selectOption("Fiktivtal");
  await page.locator("#syncBtn").click();

  const reset = page.getByRole("button", { name: "Filter zurücksetzen", exact: true }).and(page.locator("[data-reset-empty]"));
  await expect(reset).toBeVisible();
  await expect(select).toHaveValue("Fiktivtal", { timeout: 1500 });
  await expect(select.locator("option:checked")).toHaveText("Fiktivtal (keine Fälle geladen)");
  await expect(page.getByRole("button", { name: /Fall FIKTIV-NACHHER.*öffnen/ })).toHaveCount(0);

  await reset.click();
  await expect(select).toHaveValue("");
  await expect(select.locator('option[value="Fiktivtal"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Fall FIKTIV-NACHHER.*öffnen/ })).toBeVisible();
});
